import { partnerships } from '../src/partnerships.js'

const ctx = (seats, partnerships, names = ['north', 'east', 'south', 'west']) =>
  ({ seats, names: names.slice(0, seats), config: partnerships ? { partnerships } : {} })

describe('partnerships', () => {
  it('reads teams by seat number or by player name', () => {
    expect(partnerships(ctx(4, [[0, 2], [1, 3]])).teams).toEqual([[0, 2], [1, 3]])
    const named = partnerships(ctx(4, [['north', 'south'], ['east', 'west']]))
    expect(named.teams).toEqual([[0, 2], [1, 3]])
    expect([0, 1, 2, 3].map(named.sideOf)).toEqual([0, 1, 0, 1])
    expect(named.sides).toBe(2)
  })

  it('drops partnerships naming a seat not at the table, leaving every player a side', () => {
    const p = partnerships(ctx(3, [[0, 2], [1, 3]]))
    expect(p.teams).toEqual([])
    expect(p.sides).toBe(3)
    expect([0, 1, 2].map(p.sideOf)).toEqual([0, 1, 2])
    // Three seats named, one of them absent and one present seat left out.
    expect(partnerships(ctx(3, [[0, 3], [1]])).teams).toEqual([])
  })

  it('drops partnerships leaving a seat out, so no side number is shared by a team and a player', () => {
    const p = partnerships(ctx(4, [[0, 2]]))
    expect(p.teams).toEqual([])
    expect(new Set([0, 1, 2, 3].map(p.sideOf)).size).toBe(4)
  })

  it('uses the shape\'s own default only when the frontmatter names none', () => {
    expect(partnerships(ctx(4), [[0, 2], [1, 3]]).teams).toEqual([[0, 2], [1, 3]])
    expect(partnerships(ctx(4, [[0, 1], [2, 3]]), [[0, 2], [1, 3]]).teams).toEqual([[0, 1], [2, 3]])
    expect(partnerships(ctx(4)).teams).toEqual([])
  })
})
