import { winners } from '../lib/arena-result.mjs'

const names = ['yellow', 'green', 'red', 'blue']

describe('reading who won an arena game', () => {
  test('a seat, a seat name, partners and a draw', () => {
    expect(winners(2, names)).toEqual([2])
    expect(winners('green', names)).toEqual([1])
    expect(winners({ team: [0, 2] }, names)).toEqual([0, 2])
    expect(winners('draw', names)).toEqual([])
  })

  test('a seat that wins for a team wins for its partner too', () => {
    // Chaupar: yellow and red play together; red brings the last piece home.
    expect(winners(2, names, [[0, 2], [3, 1]]).sort()).toEqual([0, 2])
    expect(winners('blue', names, [[0, 2], [3, 1]]).sort()).toEqual([1, 3])
  })
})

describe('the teams a game plays', () => {
  test('from a plugin setting, or from a table shape that plays partnerships', async () => {
    await import('../../packages/play/test-helpers/setup-rules-reader.js')
    const { createGameForFamily } = await import('../../packages/play/src/play.js')
    const { teamsOf } = await import('../lib/arena-result.mjs')
    expect(teamsOf(createGameForFamily('chaupar', { variant: 'standard', rngSeed: 1 }))).toEqual([[0, 2], [3, 1]])
    expect(teamsOf(createGameForFamily('standard-52', { variant: 'whist', rngSeed: 1 }))).toEqual([[0, 2], [1, 3]])
    expect(teamsOf(createGameForFamily('standard-52', { variant: 'crazy-eights', rngSeed: 1 }))).toBeNull()
  })
})

describe('the seats the AI plays', () => {
  test('its own, and its partners where the game has sides', async () => {
    const { seatsOf } = await import('../lib/arena-result.mjs')
    expect(seatsOf(1, null)).toEqual([1])
    expect(seatsOf(3, [[0, 2], [3, 1]]).sort()).toEqual([1, 3])
  })
})
