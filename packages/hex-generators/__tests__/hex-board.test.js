import { createHash } from 'crypto'
import { shuffle, hexRing, ringedBoard } from '../src/hex-board.js'
import '../src/colony.js'
import '../src/endless.js'
import '../src/mongo.js'
import '../src/twilight.js'
import { getGameConfig } from '../src/game-registry.js'

// The seeded shuffle and the ringed board the map generators share; each
// generator once carried its own copy. A seed must keep laying the same map,
// so a map from each generator that uses them is pinned, each hash taken from
// the generators' own copies before they were shared.

describe('hex-board', () => {
  it('walks a ring from its top corner, six sides of `radius` cells', () => {
    expect(hexRing(0)).toEqual([{ q: 0, r: 0 }])
    expect(hexRing(1)).toEqual([
      { q: 0, r: -1 }, { q: 1, r: -1 }, { q: 1, r: 0 },
      { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 },
    ])
    expect(hexRing(3)).toHaveLength(18)
  })

  it('lays a board ring by ring, each cell marked with its ring', () => {
    const board = ringedBoard(2)
    expect(board).toHaveLength(19)
    expect(board[0]).toEqual({ q: 0, r: 0, ring: 0 })
    expect(board.filter(cell => cell.ring === 2)).toHaveLength(12)
  })

  it('shuffles in place from the rng it is given', () => {
    // Always the lowest index: each element swaps with the first.
    const arr = [1, 2, 3, 4]
    expect(shuffle(arr, { integer: () => 0 })).toBe(arr)
    expect(arr).toEqual([2, 3, 4, 1])
  })
})

const hash = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 12)
const map = (game, players, layout) => {
  const cfg = getGameConfig(game)
  return hash(cfg.generate(cfg.defaultSize ?? cfg.sizes?.[0]?.value ?? 3, players, 1, layout))
}

describe('a seed lays the same map', () => {
  it.each([
    ['colony', 4, 'standard', '8e0691e55f6d'],
    ['colony', 4, 'newWorld', 'bc5bc83a45cf'],
    ['twilight', 6, '6p', 'caaec23a4664'],
    ['endless', 4, undefined, '6c6d560b8a21'],
    ['mongo', 4, undefined, '81c2b20d4bb8'],
  ])('%s, %i players, %s', (game, players, layout, expected) => {
    expect(map(game, players, layout)).toBe(expected)
  })
})
