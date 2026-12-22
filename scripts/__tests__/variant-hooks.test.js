import { countHooksIn } from '../check-duplication.mjs'

// Check 16 counts the behaviour written for one variant, so that it can only
// shrink as shared rules replace it (engine#88).
describe('countHooksIn', () => {
  it('counts methods and function properties of a variant object', () => {
    const source = [
      'export const v = {',
      "  key: 'v',",
      '  winCondition(state, ctx) {',
      '    return null',
      '  },',
      '  moveFilter: (moves) => moves,',
      '  evaluate: function (state) { return 0 },',
      '  leap: cell => cell,',
      '}',
    ].join('\n')
    expect(countHooksIn(source)).toBe(4)
  })

  it('does not count control flow inside a module-level function', () => {
    const source = [
      'function helper(board) {',
      '  for (const cell of board) {',
      '  }',
      '  if (board.length) {',
      '  }',
      '  switch (board.length) {',
      '  }',
      '}',
    ].join('\n')
    expect(countHooksIn(source)).toBe(0)
  })
})
