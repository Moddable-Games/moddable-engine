import '../test-helpers/setup-rules-reader.js'
import { createAI } from '../src/sdk.js'

// A variant's page may choose its search (`search:` in its plugin block).
// The SDK read it only from a definition handed in by the caller, so the
// arena and every other SDK caller ran Renju with its family's MCTS, which
// plays random games out and on a 15x15 board almost never makes a row: the
// AI won Gomoku 5 games in 10 against a random mover. With minimax and the
// row rule's reading it wins 10.
test('the search a variant page declares is the one the AI uses', () => {
  expect(createAI('go', 'renju', { difficulty: 'easy' }).search).toBe('minimax')
  expect(createAI('go', 'gomoku', { difficulty: 'easy' }).search).toBe('minimax')
  expect(createAI('go', 'standard', { difficulty: 'easy' }).search).toBe('mcts')
})
