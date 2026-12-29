import { createStandardDice } from './standard-dice.js'

export function parseDiceExpression(expr) {
  if (typeof expr === 'number') return { type: 'constant', value: expr }
  const str = String(expr).trim()
  if (!str) return null
  const num = Number(str)
  if (!isNaN(num)) return { type: 'constant', value: num }

  const match = str.match(/^(\d+)d(\d+)(?:kh(\d+)|kl(\d+))?\s*([+-]\s*\d+)?$/)
  if (!match) return null

  return {
    type: 'dice',
    count: parseInt(match[1]),
    faces: parseInt(match[2]),
    keepHigh: match[3] ? parseInt(match[3]) : null,
    keepLow: match[4] ? parseInt(match[4]) : null,
    modifier: match[5] ? parseInt(match[5].replace(/\s/g, '')) : 0,
  }
}

const COMPARISONS = {
  '>=': (value, target) => value >= target,
  '<=': (value, target) => value <= target,
  '>': (value, target) => value > target,
  '<': (value, target) => value < target,
  '=': (value, target) => value === target,
}

// The chance that the expression's total meets the target, counted exactly
// over every roll. Keep-highest and keep-lowest are counted, not sampled.
export function calculateOdds(expr, target, comparison = '>=') {
  const matches = COMPARISONS[comparison]
  if (!matches) {
    throw new Error(`calculateOdds: unknown comparison "${comparison}" (use ${Object.keys(COMPARISONS).join(' ')})`)
  }
  const parsed = parseDiceExpression(expr)
  if (!parsed) return 0
  if (parsed.type === 'constant') return matches(parsed.value, target) ? 1 : 0

  const { count, faces } = parsed
  const keep = Math.min(parsed.keepHigh ?? parsed.keepLow ?? count, count)
  const dist = keptSumDistribution(count, faces, keep, parsed.keepLow == null)

  let favorable = 0
  let total = 0
  for (const [sum, ways] of dist) {
    total += ways
    if (matches(sum + parsed.modifier, target)) favorable += ways
  }
  return total ? favorable / total : 0
}

// How many ordered rolls of `count` dice give each kept sum, when the `keep`
// highest (or lowest) dice are summed. Face values are visited from the kept
// end, choosing how many dice show each value; the first `keep` dice placed
// are the kept ones. States are (dice placed, kept sum), weighted by the
// binomial count of which dice those were, so the work is polynomial rather
// than faces^count.
function keptSumDistribution(count, faces, keep, highest) {
  const choose = pascalRow(count)
  let states = Array.from({ length: count + 1 }, () => new Map())
  states[0].set(0, 1)

  for (let step = 0; step < faces; step++) {
    const face = highest ? faces - step : step + 1
    const next = Array.from({ length: count + 1 }, () => new Map())
    for (let placed = 0; placed <= count; placed++) {
      for (const [sum, ways] of states[placed]) {
        const keptSoFar = Math.min(placed, keep)
        for (let showing = 0; placed + showing <= count; showing++) {
          const keptNow = Math.min(showing, keep - keptSoFar)
          const key = sum + face * keptNow
          const weight = ways * choose(count - placed, showing)
          const bucket = next[placed + showing]
          bucket.set(key, (bucket.get(key) || 0) + weight)
        }
      }
    }
    states = next
  }
  return states[count]
}

function pascalRow(max) {
  const rows = [[1]]
  for (let n = 1; n <= max; n++) {
    const row = [1]
    for (let k = 1; k < n; k++) row.push(rows[n - 1][k - 1] + rows[n - 1][k])
    row.push(1)
    rows.push(row)
  }
  return (n, k) => rows[n][k]
}

export function rollDiceExpression(expr, rng) {
  const parsed = parseDiceExpression(expr)
  if (!parsed) return 0
  if (parsed.type === 'constant') return parsed.value

  const dice = createStandardDice({ count: parsed.count, faces: parsed.faces })
  const results = dice.roll(rng)

  let kept = results
  if (parsed.keepHigh) {
    kept = [...results].sort((a, b) => b - a).slice(0, parsed.keepHigh)
  } else if (parsed.keepLow) {
    kept = [...results].sort((a, b) => a - b).slice(0, parsed.keepLow)
  }

  return kept.reduce((sum, v) => sum + v, 0) + parsed.modifier
}
