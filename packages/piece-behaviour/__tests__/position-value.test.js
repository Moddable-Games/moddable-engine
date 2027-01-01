import { UNVALUED, createReachValue, createStandingValue, boardMeasures, createStandingFor } from '../src/position-value.js'

// A line of cells 0..9, as a board of one row.
const cells = [...Array(10).keys()]
const distance = (a, b) => Math.abs(a - b)
const touching = (a, b) => Math.abs(a - b) === 1

describe('what a piece is worth by its reach', () => {
  // A stepper reaches its neighbours; a rider every other cell; a piece that
  // lists each cell twice (as a bent slider reaches one cell by two paths)
  // reaches no more than the rider.
  const movesFrom = (cell, board, type) => {
    if (type === 'stepper') return cells.filter(c => touching(c, cell)).map(to => ({ to }))
    if (type === 'rider') return cells.filter(c => c !== cell).map(to => ({ to }))
    if (type === 'twice') return cells.filter(c => c !== cell).flatMap(to => [{ to }, { to }])
    if (type === 'broken') throw new Error('no moves')
    return []
  }
  const reach = createReachValue({ cells, boardLength: 10, movesFrom })

  test('a piece that reaches more is worth more', () => {
    expect(reach('rider')).toBeGreaterThan(reach('stepper'))
    expect(reach('stepper')).toBeGreaterThan(UNVALUED)
  })

  test('a cell reached by two paths counts once', () => {
    expect(reach('twice')).toBe(reach('rider'))
  })

  test('a piece whose moves cannot be listed, or that has none, keeps the unvalued worth', () => {
    expect(reach('broken')).toBe(UNVALUED)
    expect(reach('still')).toBe(UNVALUED)
  })

  test('each piece is measured standing alone, whatever was measured before it', () => {
    const seen = []
    const alone = createReachValue({
      cells,
      boardLength: 10,
      movesFrom: (cell, board, type) => {
        seen.push(board.filter(Boolean).length === 1 && board[cell]?.type === type)
        return []
      },
    })
    alone('first')
    alone('second')
    expect(seen.length).toBe(20)
    expect(seen.every(Boolean)).toBe(true)
  })

  test('no piece is worth more than the cap, however far it reaches', () => {
    const wide = [...Array(4000).keys()]
    const far = createReachValue({ cells: wide, boardLength: 4000, movesFrom: (cell) => wide.map(to => ({ to })) })
    expect(far('anything')).toBeLessThanOrEqual(3000)
  })
})

describe('what a position is worth by where the pieces stand', () => {
  const standing = createStandingValue({ teamOf: (seat) => [seat], distance, touching })
  const kings = [{ pos: 0, owner: 0, royal: true }, { pos: 9, owner: 1, royal: true }]

  test('a piece nearer the King it plays against scores more', () => {
    const near = standing([...kings, { pos: 7, owner: 0, royal: false }], 0)
    const far = standing([...kings, { pos: 4, owner: 0, royal: false }], 0)
    expect(near).toBeGreaterThan(far)
  })

  test('a piece touching its own King scores more than one a step further', () => {
    // From cell 1 to cell 2 is a step nearer the other King, and away from its own.
    const covering = standing([...kings, { pos: 1, owner: 0, royal: false }], 0)
    const away = standing([...kings, { pos: 2, owner: 0, royal: false }], 0)
    expect(covering).toBeGreaterThan(away)
  })

  test("another side's piece closing in on the seat's King counts against the seat", () => {
    const close = standing([...kings, { pos: 2, owner: 1, royal: false }], 0)
    const distant = standing([...kings, { pos: 6, owner: 1, royal: false }], 0)
    expect(close).toBeLessThan(distant)
  })

  test('a board without royals is worth nothing by standing', () => {
    expect(standing([{ pos: 3, owner: 0, royal: false }], 0)).toBe(0)
  })
})

describe('measuring a board that gives only its neighbours', () => {
  // A ring of twelve named cells, each touching the next.
  const names = [...Array(12).keys()].map(i => `c${i}`)
  const ring = { neighbours: (cell) => { const i = names.indexOf(cell); return [names[(i + 1) % 12], names[(i + 11) % 12]] } }

  test('distance is the steps between cells, either way round', () => {
    const { distance, touching } = boardMeasures(ring)
    expect(distance('c3', 'c0')).toBe(3)
    expect(distance('c10', 'c0')).toBe(2)
    expect(touching('c1', 'c0')).toBe(true)
    expect(touching('c2', 'c0')).toBe(false)
  })

  test('so the pull toward the other King applies there too', () => {
    const standing = createStandingFor(ring, (seat) => [seat])
    const kings = [{ pos: 'c0', owner: 0, royal: true }, { pos: 'c6', owner: 1, royal: true }]
    expect(standing([...kings, { pos: 'c5', owner: 0, royal: false }], 0))
      .toBeGreaterThan(standing([...kings, { pos: 'c2', owner: 0, royal: false }], 0))
  })

  test('a board with neither a distance nor neighbours measures nothing', () => {
    expect(boardMeasures({})).toBeNull()
    expect(createStandingFor({}, (seat) => [seat])).toBeNull()
  })
})
