/**
 * Every playable variant must be playable in an embed (engine#233).
 *
 * An embed (`?embed=1`) leaves the sidebars out. Twice something a move needs
 * lived only in a sidebar, and every game that needed it could not be played
 * embedded: the hand of a drop game (engine#211), then the buttons that roll,
 * bet, bid, pass and draw (engine#232: 76 variants in 19 families, half the
 * games on the engine's own family pages). Both were found by hand on a live
 * page; this is the test that would have found them.
 *
 * Each playable variant is played with random legal moves from a fixed seed.
 * On every turn, every legal move must be one an embedded player can make:
 *   - a click on the board or on a card, or
 *   - a drop, armed from the hand, when the hand is drawn in an embed, or
 *   - a button, when the action buttons are drawn in an embed.
 * What an embed draws comes from js/embed-layout.js, the list the play page
 * places its panels from, and which moves are buttons comes from the page's
 * own rules (availableActions for boards, js/card-actions.js for tables). So
 * the test cannot drift from the page.
 *
 * Every seat is checked, not only the one a human takes by default: a seat that
 * needs a control nobody can see is a dead end for whoever holds it.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import '../../packages/play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, getPlugin } from '../../packages/play/src/play.js'
import { availableActions } from '../../packages/play/src/interaction.js'
import { cardActions, oneClick } from '../card-actions.js'
import { EMBED_PANELS, embedActions } from '../embed-layout.js'

const SEED = 20261217
// Every legal move is checked, optional ones included, so a missing control
// usually shows on the first turn that offers it (Go's pass at ply 0). The cap
// is for the moves that only come late: Reversi's forced pass, a Mahjong claim
// on a discard, a draw from the dominoes boneyard.
const MAX_PLIES = 300

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
const playable = manifest.filter(entry => entry.playable).map(entry => [entry.family, entry.variant])

const drawn = (panel) => EMBED_PANELS.includes(panel)

// A board move is a click when it names a cell. A drop names only where it
// lands, and the piece is picked from the hand first.
function boardReach(move) {
  if (move.from !== undefined || move.coord !== undefined) return true
  if (move.to !== undefined) return !move.action || !move.type || drawn('hand')
  if (!move.action) return true
  return drawn('actions') && embedActions(availableActions([move])).includes(move.action)
}

// On a table a card with somewhere to go is moved by clicking it, and when every
// move is one card played the click is the move. Anything else is a button.
function tableReach(move, moves) {
  if (oneClick(moves)) return true
  if (move.to !== undefined && Array.isArray(move.cards)) return true
  return drawn('actions') && embedActions(cardActions([move])).length > 0
}

function nextIndex(state, n) {
  state.x = (Math.imul(state.x, 1103515245) + 12345) >>> 0
  return state.x % n
}

function unreachableTurns(family, variant) {
  const table = getPlugin(family)?.factory?.interaction === 'cards'
  const game = createGameForFamily(family, { variant, rngSeed: SEED })
  const rng = { x: SEED }
  const found = []
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    const moves = game.getLegalMoves() || []
    if (!moves.length || game.checkWin()) break
    const missed = moves.filter(move => !(table ? tableReach(move, moves) : boardReach(move)))
    if (missed.length) {
      const names = [...new Set(missed.map(m => m.action || 'move'))].join(', ')
      found.push(`ply ${ply} (${game.getState().currentPlayer}): ${names}`)
      if (found.length >= 3) break
    }
    game.applyMove(moves[nextIndex(rng, moves.length)])
  }
  return found
}

describe('the embed shows what a move needs (engine#233)', () => {
  it('draws the hand and the action buttons with the board', () => {
    expect(EMBED_PANELS).toEqual(expect.arrayContaining(['hand', 'actions']))
  })

  it('leaves out resign, which the host page asks for through the bridge', () => {
    expect(embedActions(['roll', 'resign', 'bet 5'])).toEqual(['roll', 'bet 5'])
  })
})

describe('every playable variant can be played in an embed (engine#233)', () => {
  it('reads the playable variants from the manifest', () => {
    expect(playable.length).toBeGreaterThan(0)
  })

  it.each(playable)('%s / %s', (family, variant) => {
    expect(unreachableTurns(family, variant)).toEqual([])
  })
})
