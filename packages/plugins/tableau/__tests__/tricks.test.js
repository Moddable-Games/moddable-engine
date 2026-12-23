import { trickWinner, playableCards } from '../src/tricks.js'

// Cards are 'suit-rank' with numeric ranks; 'x' is a card that never wins.
const suitOf = (id) => id.split('-')[0]
const strengthOf = (id) => Number(id.split('-')[1])
const trick = (...cards) => cards.map((card, seat) => ({ card, seat }))
const plain = { suitOf, strengthOf }
const hearts = { suitOf, strengthOf, isTrump: (id) => suitOf(id) === 'h' }

describe('trickWinner', () => {
  it('the highest card of the suit led wins; other suits never do', () => {
    expect(trickWinner(trick('s-5', 's-9', 'd-14', 's-7'), plain)).toBe(1)
    expect(trickWinner(trick('s-5', 'd-14', 'c-14'), plain)).toBe(0)
  })

  it('any trump beats the suit led, and the highest trump wins', () => {
    expect(trickWinner(trick('s-14', 'h-2', 's-13'), hearts)).toBe(1)
    expect(trickWinner(trick('s-14', 'h-2', 'h-3', 's-13'), hearts)).toBe(2)
    expect(trickWinner(trick('s-14', 'h-3', 'h-2'), hearts)).toBe(1)
  })

  it('a trump led is beaten only by a higher trump', () => {
    expect(trickWinner(trick('h-5', 's-14', 'h-4'), hearts)).toBe(0)
  })

  it('a skipped card neither wins nor sets the suit led', () => {
    const skip = (id) => id === 'x'
    expect(trickWinner(trick('x', 'd-3', 'd-9', 's-14'), { ...plain, skip })).toBe(2)
    expect(trickWinner(trick('x', 'x'), { ...plain, skip })).toBe(0)
  })

  it('a card that is a trump by itself is not beaten by a higher card of its suit', () => {
    const twoOfSpades = { suitOf, strengthOf, isTrump: (id) => id === 's-2' }
    expect(trickWinner(trick('s-2', 's-9'), twoOfSpades)).toBe(0)
    expect(trickWinner(trick('s-9', 's-2', 's-14'), twoOfSpades)).toBe(1)
  })

  it('a card is a trump only when isTrump says so for this trick', () => {
    // Off-suit hearts do not count while hearts are not trumps.
    expect(trickWinner(trick('s-2', 'h-14'), plain)).toBe(0)
  })
})

describe('playableCards', () => {
  const hand = ['s-3', 's-8', 'h-4', 'h-12', 'd-6', 'x']
  const read = { ...hearts, skip: (id) => id === 'x' }

  it('leads anything, and follows the suit led when it can', () => {
    expect(playableCards(hand, [], read)).toEqual(hand)
    expect(playableCards(hand, trick('s-10'), read)).toEqual(['s-3', 's-8', 'x'])
  })

  it('a trump led is followed with a trump, overtrumping when asked', () => {
    expect(playableCards(hand, trick('h-6'), read)).toEqual(['h-4', 'h-12', 'x'])
    expect(playableCards(hand, trick('h-6'), { ...read, mustOvertrump: true })).toEqual(['h-12', 'x'])
    expect(playableCards(hand, trick('h-13'), { ...read, mustOvertrump: true })).toEqual(['h-4', 'h-12', 'x'])
  })

  it('unable to follow, plays anything unless it must trump', () => {
    expect(playableCards(hand, trick('c-9'), read)).toEqual(hand)
    expect(playableCards(hand, trick('c-9'), { ...read, mustTrump: true })).toEqual(['h-4', 'h-12', 'x'])
    expect(playableCards(hand, trick('c-9', 'h-8'), { ...read, mustTrump: true, mustOvertrump: true })).toEqual(['h-12', 'x'])
  })

  it('a partner holding the trick frees the player from trumping', () => {
    const opts = { ...read, mustTrump: true, partnerWinning: () => true }
    expect(playableCards(hand, trick('c-9'), opts)).toEqual(hand)
  })

  it('a skipped card neither leads nor stops the hand playing anything', () => {
    expect(playableCards(hand, trick('x', 'd-2'), read)).toEqual(['d-6', 'x'])
    expect(playableCards(hand, trick('x'), read)).toEqual(hand)
    expect(playableCards(['c-2', 'x'], trick('s-4'), { ...read, mustTrump: true })).toEqual(['c-2', 'x'])
  })
})
