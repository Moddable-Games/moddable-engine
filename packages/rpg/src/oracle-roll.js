import { rollDiceExpression } from '../../component-dice/index.js'

// Oracle tables: a list of rows, each a result for a roll. Two kinds of data
// arrive here.
//
//   Rows that carry `min`/`max` (Ironsworn's d100 oracles), or plain strings
//   numbered from one: a number is picked from one to the highest, uniformly.
//   That is right for a flat d6, d20 or d100 list.
//
//   A table that names its own dice (`roll: "2d6"`) with rows that name the
//   rolls they answer (`roll: "6-8"`), as the rules hubs publish them
//   (engine#236). The dice are rolled and the row read off, so a 2d6 table
//   comes out on its bell curve rather than flat. Understood:
//
//     d20, 2d6, 2d8   any dice expression rollDiceExpression reads
//     d66             a d6 for tens and a d6 for units: 11 to 66
//     d6+d8           two dice in turn: the d6 picks a row, and where that row
//                     has sub-rows (`roll_d8` other than "-") the d8 picks one
//     d6+             a d6 plus a modifier the caller supplies (`modifier`)
//
//   and rows written as `n`, `a-b` (or an en dash) and `a+`. A total off the
//   ends of the table reads the nearest row.
//
// A row with no `result` (a row of columns, such as landmarks by terrain) is
// returned with its cells joined as `result`, or with one column's cell when
// the caller asks for it (`column: "forest"`).

// The tables a category names: a list under that key, or, in a hub's data
// file ({ tables: [...] }), the table with that id.
function tablesFor(data, categoryId) {
  if (!data) return []
  if (Array.isArray(data[categoryId])) return data[categoryId]
  if (Array.isArray(data.tables)) return data.tables.filter(t => t.id === categoryId)
  return []
}

// Every row of the tables as an entry to roll on: a plain string becomes
// `{ result }`, and a row with no range of its own is its place in the table.
// `label(table)` gives the fields that say which table a row came from.
export function tableEntries(tables, label) {
  return tables.flatMap(table =>
    (table.entries || []).map((e, i) => {
      const entry = typeof e === 'string' ? { result: e } : { ...e }
      if (entry.min == null) { entry.min = i + 1; entry.max = i + 1 }
      return Object.assign(entry, label(table))
    })
  )
}

// Which table a row or a roll came from.
function tableLabel(table) {
  return {
    ...(table.name ? { _tableName: table.name } : {}),
    ...(table.id ? { _tableId: table.id } : {}),
  }
}

export function getOracleEntries(data, categoryId) {
  return tableEntries(tablesFor(data, categoryId), tableLabel)
}

// A row's own roll as a range: "4" -> 4..4, "2-3" -> 2..3, "12+" -> 12..up.
// "-" or nothing is no roll.
export function rowRange(text) {
  const s = String(text ?? '').trim()
  let m = /^(\d+)$/.exec(s)
  if (m) return { min: +m[1], max: +m[1] }
  m = /^(\d+)\s*[-–]\s*(\d+)$/.exec(s)
  if (m) return { min: +m[1], max: +m[2] }
  m = /^(\d+)\s*\+$/.exec(s)
  if (m) return { min: +m[1], max: Infinity }
  return null
}

// The row whose range holds `total`, or the nearest at either end.
function rowFor(rows, key, total) {
  const ranged = rows.map(row => ({ row, range: rowRange(row[key]) })).filter(r => r.range)
  if (!ranged.length) return null
  const hit = ranged.find(r => total >= r.range.min && total <= r.range.max)
  if (hit) return hit.row
  const lowest = ranged.reduce((a, b) => (b.range.min < a.range.min ? b : a))
  const highest = ranged.reduce((a, b) => (b.range.max > a.range.max ? b : a))
  return total < lowest.range.min ? lowest.row : highest.row
}

const die = (faces, rng) => rollDiceExpression(`1d${faces}`, rng)

// A row as text: its result, the column asked for, or its cells joined.
export function rowText(row, column) {
  if (column) return row[column] ?? null
  if (row.result != null) return row.result
  return Object.entries(row)
    .filter(([key, value]) => !/^(roll|min|max)(_|$)/.test(key) && !key.startsWith('_') && value !== '' && value != null)
    .map(([, value]) => String(value))
    .join(' / ')
}

// Roll one table by its own dice. Null when the table names no dice this
// reads, so a caller can fall back to the uniform pick. `dice` rolls other
// dice against the same rows, where the procedure says so: Mausritter's
// settlement size is "Roll 2d6 and use the lowest value" (`2d6kl1`) on a
// table headed d6.
export function rollTable(table, rng, opts = {}) {
  const hit = pickTableRow(table, rng, opts)
  if (!hit) return null
  const { row, roll, rolls } = hit
  return { ...row, roll, rolls, result: rowText(row, opts.column), ...tableLabel(table) }
}

// The row a table's own dice land on, as it stands in the table, with the
// roll that found it: { row, roll, rolls }. Null, with nothing drawn, when the
// table names no dice this reads or its rows carry no rolls to read off (a
// list of 36 strings headed "2d6 (group of 6 / item in group)"), so the
// caller's uniform pick sees the generator untouched.
export function pickTableRow(table, rng, opts = {}) {
  const spec = String(opts.dice ?? table?.roll ?? '').trim().toLowerCase().replace(/\s+/g, '')
  const rows = table?.entries || []
  if (!spec || !rows.length) return null
  if (!rows.some(r => r && typeof r === 'object' && rowRange(r.roll))) return null
  let row = null
  let roll = null
  const rolls = []

  let m
  if (spec === 'd66') {
    const tens = die(6, rng), units = die(6, rng)
    rolls.push(tens, units)
    roll = tens * 10 + units
    row = rowFor(rows, 'roll', roll)
  } else if ((m = /^(\d*)d(\d+)\+d(\d+)$/.exec(spec))) {
    // Two dice in turn: the first picks the row, the second a sub-row.
    const first = rollDiceExpression(`${m[1] || 1}d${m[2]}`, rng)
    rolls.push(first)
    roll = first
    const picked = rows.filter(r => { const g = rowRange(r.roll); return g && first >= g.min && first <= g.max })
    const subKey = `roll_d${m[3]}`
    const subRows = picked.filter(r => rowRange(r[subKey]))
    if (subRows.length) {
      const second = die(+m[3], rng)
      rolls.push(second)
      row = rowFor(subRows, subKey, second)
    } else {
      row = picked[0] || rowFor(rows, 'roll', first)
    }
  } else if ((m = /^(\d*)d(\d+)\+$/.exec(spec))) {
    // A die plus what the caller brings to it (settlement size, say).
    const rolled = rollDiceExpression(`${m[1] || 1}d${m[2]}`, rng)
    rolls.push(rolled)
    roll = rolled + Number(opts.modifier || 0)
    row = rowFor(rows, 'roll', roll)
  } else {
    const expr = /^d\d/.test(spec) ? `1${spec}` : spec
    if (!/^\d+d\d+/.test(expr)) return null
    roll = rollDiceExpression(expr, rng)
    rolls.push(roll)
    row = rowFor(rows, 'roll', roll)
  }
  return row ? { row, roll, rolls } : null
}

// One roll on a category. A category of one table that names its dice is
// rolled by them; anything else is the uniform pick over its rows.
export function rollOracle(data, categoryId, rng, opts = {}) {
  const tables = tablesFor(data, categoryId)
  if (tables.length === 1 && tables[0].roll) {
    const rolled = rollTable(tables[0], rng, opts)
    if (rolled) return rolled
  }
  const entries = getOracleEntries(data, categoryId)
  if (entries.length === 0) return null

  const maxRoll = Math.max(...entries.map(e => e.max))
  const roll = rng.nextInt(1, maxRoll)

  const result = entries.find(e => roll >= e.min && roll <= e.max) || entries[entries.length - 1]
  return { ...result, roll, result: rowText(result, opts.column) }
}

export function rollRecipe(recipe, data, rng, regionKey) {
  const results = {}

  for (const tableId of recipe.tables) {
    results[tableId] = rollOracle(data, tableId, rng)
  }

  if (recipe.region_table && regionKey) {
    const regionTableId = recipe.region_variants?.[regionKey] || recipe.region_table
    results[recipe.region_table] = rollOracle(data, regionTableId, rng)
  }

  return {
    recipe: recipe.name,
    description: recipe.description,
    results,
  }
}
