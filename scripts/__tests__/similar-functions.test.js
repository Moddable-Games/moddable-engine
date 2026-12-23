import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findSimilarFunctions, shapeOf, similarity } from '../lib/similar-functions.mjs'

const WINNER = `function trickWinner(trick, trump, ctx) {
  const led = suitOf(ctx, trick[0].card)
  let best = trick[0]
  for (const play of trick.slice(1)) {
    const a = suitOf(ctx, play.card), b = suitOf(ctx, best.card)
    if (a === trump && b !== trump) best = play
    else if (a === b && rankOf(ctx, play.card) > rankOf(ctx, best.card)) best = play
  }
  return best.seat
}
`

// The same algorithm with every name changed.
const RENAMED = `export function winnerOf(cards, trumps, game) {
  const first = colourOf(game, cards[0].id)
  let top = cards[0]
  for (const c of cards.slice(1)) {
    const x = colourOf(game, c.id), y = colourOf(game, top.id)
    if (x === trumps && y !== trumps) top = c
    else if (x === y && powerOf(game, c.id) > powerOf(game, top.id)) top = c
  }
  return top.player
}
`

const DIFFERENT = `function scoreHand(hand, table) {
  let total = 0
  const seen = new Set()
  for (const card of hand) {
    if (seen.has(card)) continue
    seen.add(card)
    total += table[card] || 0
  }
  return { total, size: seen.size }
}
`

let root
function tree(files) {
  root = mkdtempSync(join(tmpdir(), 'similar-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = null })

describe('findSimilarFunctions', () => {
  it('finds a copy whose every name was changed, in another file', () => {
    const r = findSimilarFunctions(tree({ 'src/a.js': WINNER, 'src/b.js': RENAMED }), ['src'])
    expect(r.copies).toBe(1)
    expect(r.clusters[0].map(m => m.name).sort()).toEqual(['trickWinner', 'winnerOf'])
  })

  it('does not group a different algorithm', () => {
    const r = findSimilarFunctions(tree({ 'src/a.js': WINNER, 'src/b.js': DIFFERENT }), ['src'])
    expect(r.copies).toBe(0)
  })

  it('counts a cluster of three as two copies', () => {
    const third = RENAMED.replace('winnerOf', 'bestPlay')
    const r = findSimilarFunctions(tree({ 'src/a.js': WINNER, 'src/b.js': RENAMED, 'src/c.js': third }), ['src'])
    expect(r.clusters).toHaveLength(1)
    expect(r.copies).toBe(2)
  })

  it('leaves two functions in one file alone, and skips tests', () => {
    const r = findSimilarFunctions(tree({
      'src/a.js': WINNER + '\n' + RENAMED,
      'src/__tests__/b.test.js': WINNER,
    }), ['src'])
    expect(r.copies).toBe(0)
  })

  it('ignores comments when comparing', () => {
    const noisy = WINNER.replace('let best', '// the first card leads\n  let best')
    expect(similarity(shapeOf(WINNER).grams, shapeOf(noisy).grams)).toBe(1)
  })
})
