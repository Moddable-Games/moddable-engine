import { dealAround } from '../index.js'

const cards = (n) => Array.from({ length: n }, (_, i) => 'c' + i)

describe('dealAround', () => {
  it('begins with the player after the dealer and goes round in seat order', () => {
    const { hands } = dealAround(cards(6), { players: 3, dealer: 1, passes: [1, 1] })
    expect(hands).toEqual([['c1', 'c4'], ['c2', 'c5'], ['c0', 'c3']])
  })

  it('deals packets and sets cards aside between passes, as Skat does', () => {
    const { hands, aside, rest } = dealAround(cards(32), { players: 3, dealer: 0, passes: [3, { aside: 2 }, 4, 3] })
    expect(hands.map(h => h.length)).toEqual([10, 10, 10])
    expect(hands[1].slice(0, 3)).toEqual(['c0', 'c1', 'c2'])
    expect(aside).toEqual([['c9', 'c10']])
    expect(rest).toEqual([])
  })

  it('repeats a packet until the cards run out and never deals past the end', () => {
    const { hands, aside } = dealAround(cards(54), { players: 4, dealer: 3, passes: [6, { aside: 6 }, { repeat: 6 }] })
    expect(hands.map(h => h.length)).toEqual([12, 12, 12, 12])
    expect(aside[0]).toHaveLength(6)
    const short = dealAround(cards(5), { players: 2, dealer: 1, passes: [2, 2] })
    expect(short.hands).toEqual([['c0', 'c1', 'c4'], ['c2', 'c3']])
  })

  it('leaves what was not dealt and does not change its input', () => {
    const deck = cards(10)
    const { rest } = dealAround(deck, { players: 2, passes: [3] })
    expect(rest).toEqual(['c6', 'c7', 'c8', 'c9'])
    expect(deck).toHaveLength(10)
  })
})
