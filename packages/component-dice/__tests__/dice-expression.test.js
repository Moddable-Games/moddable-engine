import { parseDiceExpression, rollDiceExpression, calculateOdds } from '../src/dice-expression.js'
import { createRng } from '../../core/src/rng.js'

describe('parseDiceExpression', () => {
  test('parses constant number', () => {
    expect(parseDiceExpression(5)).toEqual({ type: 'constant', value: 5 })
    expect(parseDiceExpression('12')).toEqual({ type: 'constant', value: 12 })
  })

  test('parses basic dice', () => {
    expect(parseDiceExpression('3d6')).toEqual({
      type: 'dice', count: 3, faces: 6,
      keepHigh: null, keepLow: null, modifier: 0,
    })
  })

  test('parses keep highest', () => {
    expect(parseDiceExpression('4d6kh3')).toEqual({
      type: 'dice', count: 4, faces: 6,
      keepHigh: 3, keepLow: null, modifier: 0,
    })
  })

  test('parses keep lowest', () => {
    expect(parseDiceExpression('3d6kl1')).toEqual({
      type: 'dice', count: 3, faces: 6,
      keepHigh: null, keepLow: 1, modifier: 0,
    })
  })

  test('parses modifier', () => {
    expect(parseDiceExpression('2d6+6')).toEqual({
      type: 'dice', count: 2, faces: 6,
      keepHigh: null, keepLow: null, modifier: 6,
    })
    expect(parseDiceExpression('1d8-1')).toEqual({
      type: 'dice', count: 1, faces: 8,
      keepHigh: null, keepLow: null, modifier: -1,
    })
  })

  test('returns null for invalid expressions', () => {
    expect(parseDiceExpression('hello')).toBeNull()
    expect(parseDiceExpression('')).toBeNull()
  })
})

describe('rollDiceExpression', () => {
  test('returns constant value', () => {
    const rng = createRng(42)
    expect(rollDiceExpression(7, rng)).toBe(7)
    expect(rollDiceExpression('10', rng)).toBe(10)
  })

  test('rolls basic dice deterministically', () => {
    const rng1 = createRng(123)
    const rng2 = createRng(123)
    expect(rollDiceExpression('3d6', rng1)).toBe(rollDiceExpression('3d6', rng2))
  })

  test('3d6 result is in valid range', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed)
      const result = rollDiceExpression('3d6', rng)
      expect(result).toBeGreaterThanOrEqual(3)
      expect(result).toBeLessThanOrEqual(18)
    }
  })

  test('4d6kh3 result is in valid range', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed)
      const result = rollDiceExpression('4d6kh3', rng)
      expect(result).toBeGreaterThanOrEqual(3)
      expect(result).toBeLessThanOrEqual(18)
    }
  })

  test('3d6kl1 result is in valid range (1-6)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed)
      const result = rollDiceExpression('3d6kl1', rng)
      expect(result).toBeGreaterThanOrEqual(1)
      expect(result).toBeLessThanOrEqual(6)
    }
  })

  test('2d6+6 result is in valid range (8-18)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed)
      const result = rollDiceExpression('2d6+6', rng)
      expect(result).toBeGreaterThanOrEqual(8)
      expect(result).toBeLessThanOrEqual(18)
    }
  })

  test('2d20+10 result is in valid range (12-50)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed)
      const result = rollDiceExpression('2d20+10', rng)
      expect(result).toBeGreaterThanOrEqual(12)
      expect(result).toBeLessThanOrEqual(50)
    }
  })

  test('returns 0 for invalid expression', () => {
    const rng = createRng(42)
    expect(rollDiceExpression('nonsense', rng)).toBe(0)
  })
})

// Counts every ordered roll, the slow way, so the expected answers do not
// come from the code under test.
function bruteForceOdds(count, faces, keepHigh, keepLow, modifier, target, matches) {
  let favorable = 0
  let total = 0
  const rolls = new Array(count).fill(1)
  for (;;) {
    let kept = rolls
    if (keepHigh) kept = [...rolls].sort((a, b) => b - a).slice(0, keepHigh)
    else if (keepLow) kept = [...rolls].sort((a, b) => a - b).slice(0, keepLow)
    if (matches(kept.reduce((a, b) => a + b, 0) + modifier, target)) favorable++
    total++
    let i = 0
    while (i < count && rolls[i] === faces) rolls[i++] = 1
    if (i === count) break
    rolls[i]++
  }
  return favorable / total
}

describe('calculateOdds', () => {
  test('keep-highest and keep-lowest are exact, not sampled', () => {
    expect(calculateOdds('4d6kh3', 18)).toBeCloseTo(21 / 1296, 12)
    expect(calculateOdds('4d6kh3', 15)).toBeCloseTo(300 / 1296, 12)
    expect(calculateOdds('2d20kh1', 11)).toBeCloseTo(0.75, 12)
    expect(calculateOdds('2d20kl1', 11)).toBeCloseTo(0.25, 12)
    expect(calculateOdds('4d6kh3+2', 20)).toBeCloseTo(21 / 1296, 12)
  })

  test('every target agrees with counting each roll', () => {
    const cases = [
      [3, 6, null, null, 0], [4, 6, 3, null, 0], [3, 6, null, 2, 1],
      [4, 4, 2, null, -1], [5, 3, 3, null, 0], [2, 20, 1, null, 0],
      [3, 8, null, 1, 0], [4, 6, 6, null, 0],
    ]
    const comparisons = {
      '>=': (v, t) => v >= t, '<=': (v, t) => v <= t,
      '>': (v, t) => v > t, '<': (v, t) => v < t, '=': (v, t) => v === t,
    }
    for (const [count, faces, kh, kl, mod] of cases) {
      const expr = `${count}d${faces}${kh ? `kh${kh}` : ''}${kl ? `kl${kl}` : ''}${mod ? (mod > 0 ? `+${mod}` : mod) : ''}`
      for (let target = -1; target <= count * faces + 2; target++) {
        for (const [op, fn] of Object.entries(comparisons)) {
          const expected = bruteForceOdds(count, faces, kh, kl, mod, target, fn)
          expect([expr, op, target, calculateOdds(expr, target, op)])
            .toEqual([expr, op, target, expect.closeTo(expected, 12)])
        }
      }
    }
  })

  test('> and < are strict, not equality', () => {
    expect(calculateOdds('2d6', 7, '>')).toBeCloseTo(15 / 36, 12)
    expect(calculateOdds('2d6', 7, '<')).toBeCloseTo(15 / 36, 12)
    expect(calculateOdds('2d6', 7, '=')).toBeCloseTo(6 / 36, 12)
    expect(calculateOdds(5, 4, '>')).toBe(1)
    expect(calculateOdds(5, 5, '<')).toBe(0)
  })

  test('an unknown comparison is named, not treated as equality', () => {
    expect(() => calculateOdds('2d6', 7, '!=')).toThrow(/unknown comparison "!="/)
  })
})
