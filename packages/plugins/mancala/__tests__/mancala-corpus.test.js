import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily, setRulesReader, registerPluginFactory } from '../../../play/src/play.js'
import '../../../play/src/bootstrap-plugins.js'
import { createMancalaPlugin } from '../index.js'

registerPluginFactory('mancala', createMancalaPlugin)

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
setRulesReader(
  (family, slug) => readFileSync(slug === 'rulebook'
    ? join(RULES_ROOT, family, 'content', 'rulebook.md')
    : join(RULES_ROOT, family, 'content', 'variants', `${slug}.md`), 'utf8'),
  (family) => {
    try {
      return readdirSync(join(RULES_ROOT, family, 'content', 'variants'))
        .filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, ''))
    } catch { return [] }
  },
)

// Variants whose mechanics this plugin deliberately does not model. Declared by
// name rather than skipped silently, because a mancala variant played with the
// wrong capture rule looks like it works. Shrink-only: implementing one removes
// its entry, and nothing may be added without a decision.
const UNSUPPORTED = new Set([])

const CONFIGURED = readdirSync(join(RULES_ROOT, 'mancala', 'content', 'variants'))
  .filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, ''))
  .filter(slug => !UNSUPPORTED.has(slug))

describe('mancala corpus', () => {
  // An it.each over an empty list is a pass that proves nothing.
  it('finds the variants', () => {
    expect(CONFIGURED.length).toBeGreaterThanOrEqual(6)
  })

  // The invariant every sowing game shares: seeds are moved, never created or
  // destroyed. A capture that forgets where the seeds went, a sow that
  // miscounts, or a relay that loops all show up here as a changed total.
  it.each(CONFIGURED)('%s: conserves every seed through a full game', (slug) => {
    const game = createGameForFamily('mancala', { variant: slug, rngSeed: 7 })
    // Seeds live in three places, not two: on the board, held off it by a
    // storeless capture, and - in Bao alone - in the reserve a player has yet
    // to introduce during namua. Counting only the first two made Bao look as
    // though it was creating seeds every time it played one from hand.
    const count = () => {
      const s = game.getState().slice
      const sum = (list) => (list || []).reduce((a, b) => a + b, 0)
      return sum(s.board) + sum(s.held) + sum(s.reserve)
    }

    const opening = count()
    expect(opening).toBeGreaterThan(0)

    // A game played in rounds (congkak) ends only when one side cannot refill
    // a hole, or concedes: two evenly matched players can go on for ever, and
    // this fixed picker is two evenly matched players. What must not stall
    // there is the round, so the bound is on each round: three of them close
    // within it.
    const round = () => game.getState().slice.round || 1
    let plies = 0
    let sinceRound = 0
    for (; sinceRound < 600; plies++, sinceRound++) {
      const moves = game.getLegalMoves()
      if (!moves.length) break
      const before = round()
      game.applyMove(moves[plies % moves.length])
      expect(count()).toBe(opening)
      const outcome = game.checkWin()
      if (outcome !== null && outcome !== undefined) break
      if (round() !== before) sinceRound = 0
      if (round() > 3) break
    }

    // A game that never ends is as much a defect as one that loses seeds.
    expect(sinceRound).toBeLessThan(600)
  })

  it.each(CONFIGURED)('%s: offers a legal move from the declared start', (slug) => {
    const game = createGameForFamily('mancala', { variant: slug, rngSeed: 1 })
    expect(game.getLegalMoves().length).toBeGreaterThan(0)
  })
})
