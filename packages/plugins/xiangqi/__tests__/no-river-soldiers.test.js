import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily } from '../../../play/src/play.js'

// engine#213. Minixiangqi: "Soldiers can move sideways from the start".
// Xiangqi-42: "Soldiers may move sideways from rank 1 (their starting rank)".
// Both declare no river, and the soldier only moved sideways once across one.
function soldierMoves(variant) {
  const game = createGameForFamily('xiangqi', { variant, rngSeed: 1 })
  const board = game.getState().slice.board
  return game.getLegalMoves().filter(m => board[m.from]?.type === 'soldier').length
}

describe('soldiers on a board with no river', () => {
  it('minixiangqi: five forward, and sideways wherever the next file is free', () => {
    expect(soldierMoves('minixiangqi')).toBe(9)
  })

  it('xiangqi-42 soldiers move sideways from the start', () => {
    expect(soldierMoves('xiangqi-42')).toBe(7)
  })

  it('standard xiangqi soldiers still only advance until they cross', () => {
    expect(soldierMoves('standard')).toBe(5)
  })
})
