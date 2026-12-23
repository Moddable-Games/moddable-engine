import { createRng } from '../../core/index.js'
import { rollTable } from '../../rpg/index.js'

// A hexcrawl filled from a game's own tables (engine#237). The recipe says
// which table answers which question; the tables are the game's data, read
// from the rules site, so nothing a game publishes is copied here.
//
//   recipe = {
//     size: 5,                        a square of size x size hexes
//     centre: 'settlement',           what the middle hex is
//     hexType: 'hex-type',            the hex's terrain
//     landmark: 'landmarks',          read in the column named by the terrain
//     detail: { table: 'landmark-details', settlement: /^Mouse settlement/ },
//     settlement: {
//       size: { table, dice },        dice: what the procedure rolls on it
//       governance: 'governance',     rolled plus the size
//       details: ['...'],             one roll on each
//       name: 'settlement-name-seeds',  a start (A or B) and an end (A or B)
//       tavern: { table, fromSize },  only at this size and up
//     },
//     hook: 'first-session',          the first session's adventure hook
//   }
//
// The same seed and tables give the same map, so a map can be shared by its
// seed and made again.

const COLUMNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A seed as given (a number, or the text in a link) as a number for the rng.
export function seedNumber(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0 || 1
  const text = String(seed ?? '1')
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0 || 1
}

// The column a terrain names: "Human town" -> human_town.
const columnOf = (text) => String(text).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')

// A square of offset rows as axial hexes, pointy side up, each with a
// map reference: column letter and row number (C3 is the middle of five).
export function squareOfHexes(size) {
  const out = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      out.push({ q: col - Math.floor((row - (row & 1)) / 2), r: row, id: `${COLUMNS[col]}${row + 1}`, col, row })
    }
  }
  return out
}

function table(tables, id) {
  const found = tables.find(t => t.id === id)
  if (!found) throw new Error(`hexcrawl: no table "${id}" in the data`)
  return found
}

function roll(tables, id, rng, opts) {
  const spec = typeof id === 'string' ? { table: id } : id
  return rollTable(table(tables, spec.table), rng, { ...opts, dice: spec.dice })
}

// The name seeds give a start and an end, each in two columns: "Roll d12
// twice. Choose a start and an end."
function settlementName(tables, id, rng) {
  const start = roll(tables, id, rng)
  const end = roll(tables, id, rng)
  const pick = (row, a, b) => row[rng.nextInt(0, 1) ? b : a]
  return `${pick(start, 'start_a', 'start_b')}${pick(end, 'end_a', 'end_b')}`
}

// A tavern: a roll for each column, "The <name A> <name B>" and its meal.
function tavern(tables, id, rng) {
  const a = roll(tables, id, rng), b = roll(tables, id, rng), meal = roll(tables, id, rng)
  return { name: `The ${a.name_a} ${b.name_b}`, meal: meal.specialty_meal }
}

function rollSettlement(recipe, tables, rng) {
  const s = recipe.settlement
  const size = roll(tables, s.size, rng)
  const governance = roll(tables, s.governance, rng, { modifier: size.roll })
  const details = s.details.map(id => ({ table: table(tables, id).name.replace(/^.*:\s*/, ''), text: roll(tables, id, rng).result }))
  const out = { size: size.result, sizeRank: size.roll, governance: governance.result, details, name: settlementName(tables, s.name, rng) }
  if (s.tavern && size.roll >= (s.tavern.fromSize || 1)) out.tavern = tavern(tables, s.tavern.table, rng)
  return out
}

function describeSettlement(settlement) {
  const parts = [`${settlement.name}, ${settlement.size}`, settlement.governance]
  for (const d of settlement.details) parts.push(`${d.table}: ${d.text}`)
  if (settlement.tavern) parts.push(`${settlement.tavern.name} (${settlement.tavern.meal})`)
  return parts.join('. ')
}

export function runHexcrawl(recipe, tables, seed) {
  const rng = createRng(seedNumber(seed))
  // A detail that puts a settlement on its hex, as a pattern (a manifest
  // gives it as text)
  const pattern = recipe.detail?.settlement
  const settlementDetail = typeof pattern === 'string' ? new RegExp(pattern) : pattern || null
  const size = recipe.size || 5
  const centre = (size * size - 1) / 2
  const hexes = squareOfHexes(size).map((cell, i) => {
    const hex = { q: cell.q, r: cell.r, id: cell.id }
    if (i === Math.floor(centre) && recipe.centre === 'settlement') {
      hex.settlement = rollSettlement(recipe, tables, rng)
      hex.type = 'settlement'
      hex.label = hex.settlement.name
      hex.tileName = `Settlement: ${describeSettlement(hex.settlement)}`
      return hex
    }
    const terrain = roll(tables, recipe.hexType, rng).result
    const landmark = roll(tables, recipe.landmark, rng, { column: columnOf(terrain) }).result
    const detail = roll(tables, recipe.detail.table, rng).result
    hex.type = columnOf(terrain)
    hex.terrain = terrain
    hex.landmark = landmark
    hex.label = landmark
    if (settlementDetail && settlementDetail.test(detail)) {
      hex.settlement = rollSettlement(recipe, tables, rng)
      hex.label = hex.settlement.name
      hex.tileName = `${terrain}: ${landmark}. Settlement: ${describeSettlement(hex.settlement)}`
    } else {
      hex.detail = detail
      hex.tileName = `${terrain}: ${landmark}. ${detail}`
    }
    return hex
  })
  const hook = recipe.hook ? roll(tables, recipe.hook, rng).result : null
  return { hexes, hook }
}

