import { rollDiceExpression } from '../../component-dice/index.js'
import { pickTableRow, rowText } from './oracle-roll.js'
import { rulesDataStore, readTableRef } from './table-store.js'

// Character generation, headless: the tables a game's `chargen` block names,
// the rolls on them, and the values each sheet section shows. The page that
// draws the sheet and the sidebar that edits it consume this; neither rolls
// or resolves anything of its own.
//
// A table reference in `chargen.tables` reads rows from one place:
//
//   inline: [...]             the rows themselves
//   category / shared /       a file, named as table-store.js describes, and
//   source + arrayKey         the path to the rows in it
//   sources: [...]            several files merged; each may filter `tables`
//                             by name, or wrap its rows as one table (`as`)
//   dependsOn + arrayKey      rows read off another table's result
//                             ("parent[*].field")
//
// and picks from them by `pickMethod`:
//
//   random (default)  one row
//   rollPerTable      one row from each named table, by that table's own dice
//   rollMultiple      `count` rows
//   assign, all       every row

// The rows one of several sources adds to a merged table.
function sourceRows(src, found) {
  if (src.as) {
    const entries = Array.isArray(found) ? found
      : (found && typeof found === 'object') ? Object.values(found)
      : [found]
    return [{ name: src.as, entries }]
  }
  if (Array.isArray(found)) return src.tables ? found.filter(t => src.tables.includes(t.name)) : found
  if (found && typeof found === 'object') return Object.values(found)
  return []
}

const namesFile = ref => ref.category || ref.shared || ref.source || ref.file

// Every table's rows, fetched once through the rules data store (a file the
// reference browser has read is not fetched again): { name: rows }. A table
// whose file is missing is left out, as is one read off another table
// (dependsOn), which has no rows until that table is rolled. `manifest` is
// the game's, for references that name a category.
export async function loadChargenTables(gameKey, tables = {}, opts = {}) {
  const { manifest = null, store = rulesDataStore(opts) } = opts
  const read = ref => readTableRef(store, gameKey, manifest, ref)
  const loaded = {}
  for (const [name, ref] of Object.entries(tables)) {
    if (ref.inline) {
      loaded[name] = Array.isArray(ref.inline) ? ref.inline : [ref.inline]
    } else if (ref.sources) {
      const rows = []
      for (const src of ref.sources) {
        const found = src.inline ? src.inline : await read(src)
        if (found != null) rows.push(...sourceRows(src, found))
      }
      loaded[name] = rows
    } else if (namesFile(ref)) {
      const found = await read(ref)
      if (found === null) continue
      loaded[name] = Array.isArray(found) ? found : [found]
    }
  }
  return loaded
}

// One row of a table: by the table's own dice where it names them and its
// rows say which rolls they answer, otherwise any row with equal chance.
export function rollChargenRow(table, rng) {
  const hit = pickTableRow(table, rng)
  return hit ? hit.row : rng.nextChoice(table.entries)
}

function pickRows(ref, rows, rng) {
  switch (ref.pickMethod) {
    case 'rollPerTable': {
      const names = ref.tables || rows.filter(t => t.name).map(t => t.name)
      const results = {}
      for (const name of names) {
        const table = rows.find(t => t.name === name)
        if (table && table.entries) results[name] = rollChargenRow(table, rng)
      }
      return results
    }
    case 'rollMultiple': {
      const picks = []
      for (let i = 0; i < (ref.count || 1); i++) picks.push(rng.nextChoice(rows))
      return picks
    }
    case 'assign':
    case 'all':
      return rows
    default:
      return rng.nextChoice(rows)
  }
}

// The rolls on every table, in the order the block lists them: { name: result }.
export function rollChargenTables(tables = {}, loaded = {}, rng) {
  const resolved = {}
  for (const [name, ref] of Object.entries(tables)) {
    if (ref.dependsOn && !resolved[ref.dependsOn]) continue
    if (loaded[name]) resolved[name] = pickRows(ref, loaded[name], rng)
  }
  // Tables read off another table's result
  for (const [name, ref] of Object.entries(tables)) {
    if (resolved[name] || !ref.dependsOn || !resolved[ref.dependsOn]) continue
    const parent = resolved[ref.dependsOn]
    const field = ref.arrayKey && ref.arrayKey.includes('[*]') ? ref.arrayKey.split('[*].')[1] : null
    if (field && parent && parent[field]) {
      const rows = Array.isArray(parent[field]) ? parent[field] : [parent[field]]
      resolved[name] = ref.pickMethod === 'all' ? rows : rng.nextChoice(rows)
    }
  }
  return resolved
}

// Every table's full rows, for the sidebar's dropdowns: a list, or for
// rollPerTable the entries of each named table.
export function chargenTableOptions(tables = {}, loaded = {}) {
  const options = {}
  for (const [name, ref] of Object.entries(tables)) {
    const rows = loaded[name]
    if (!Array.isArray(rows)) continue
    if (ref.pickMethod === 'rollPerTable') {
      options[name] = {}
      const names = ref.tables || rows.filter(t => t.name).map(t => t.name)
      for (const tName of names) {
        const table = rows.find(t => t.name === tName)
        if (table && table.entries) options[name][tName] = table.entries
      }
    } else if (['random', 'all', 'rollMultiple'].includes(ref.pickMethod)) {
      options[name] = rows.filter(row => row !== undefined)
    }
  }
  return options
}

// ─── Values a sheet section shows ──────────────────────────────────────────
// A section's values come from the tables rolled above, dice in the section
// itself, or what a player typed (mode 'interactive'). Stat formulas
// (STR_mod, STR*5, 10+DEX_mod, BAB+STR_mod) are worked out from the stats.

export function evaluateFormula(formula, statsMap) {
  if (!formula) return ''
  const str = String(formula).trim()

  // Pure constant: "+2", "30", "0"
  if (str.match(/^[+-]?\d+$/)) return str

  // Special lookup tables we can't compute
  if (str === 'strSizTable' || str.startsWith('class_')) return ''

  // STAT_mod pattern (D&D modifier = floor((stat-10)/2))
  const modMatch = str.match(/^(\w+)_mod$/)
  if (modMatch) {
    const val = statsMap[modMatch[1]]
    if (val === undefined || val === '') return ''
    const mod = Math.floor((val - 10) / 2)
    return mod >= 0 ? `+${mod}` : String(mod)
  }

  // STAT*N pattern (BRP: STR*5)
  const mulMatch = str.match(/^(\w+)\*(\d+)$/)
  if (mulMatch) {
    const val = statsMap[mulMatch[1]]
    if (val === undefined || val === '') return ''
    return String(val * parseInt(mulMatch[2]))
  }

  // N+STAT_mod pattern (10+DEX_mod)
  const addModMatch = str.match(/^(\d+)\+(\w+)_mod$/)
  if (addModMatch) {
    const base = parseInt(addModMatch[1])
    const val = statsMap[addModMatch[2]]
    if (val === undefined || val === '') return ''
    return String(base + Math.floor((val - 10) / 2))
  }

  // Compound: BAB+STR_mod, 10+BAB+STR_mod+DEX_mod
  const parts = str.split('+')
  let sum = 0
  let allResolved = true
  for (const part of parts) {
    const p = part.trim()
    if (p.match(/^\d+$/)) { sum += parseInt(p); continue }
    if (p.endsWith('_mod')) {
      const val = statsMap[p.replace('_mod', '')]
      if (val === undefined || val === '') { allResolved = false; break }
      sum += Math.floor((val - 10) / 2)
    } else if (statsMap[p] !== undefined && statsMap[p] !== '') {
      sum += statsMap[p]
    } else {
      allResolved = false; break
    }
  }
  return allResolved ? String(sum) : ''
}

export function buildStatsMap(section, values) {
  const map = {}
  const stats = section.stats || []
  for (let i = 0; i < stats.length; i++) {
    const val = values._stats?.[i]
    if (val !== undefined && val !== '') map[stats[i].label] = parseInt(val)
  }
  return map
}

export function resolveGenValue(gen, section, tables, rng) {
  if (!gen) return ''
  if (typeof gen === 'string' && gen.match(/^\d+d\d/)) return rollDiceExpression(gen, rng)
  if (gen === 'assign' && section.genValues) return rng.shuffle(section.genValues)
  if (gen === 'statArray' && section.genValues) return rng.nextChoice(section.genValues)
  if (gen === 'random' && section.options) return rng.nextChoice(section.options)
  if (tables[gen] !== undefined) {
    const val = tables[gen]
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      if (val.name || val.result) return val.name || val.result
      const parts = Object.values(val)
      // rollPerTable: one row per named table, each shown as its text
      if (parts.length && parts.every(part => part && typeof part === 'object' && !Array.isArray(part))) {
        return parts.map(row => row.name || row.result || rowText(row)).filter(Boolean).join(', ')
      }
      return parts.filter(v => typeof v === 'string').join(', ')
    }
    return val
  }
  return ''
}

export function resolveValues(section, chargen, tables, rng, mode, userValues = null, rawData = null) {
  const values = {}

  if (section.type === 'header') {
    values._title = chargen.title || 'Character'
    if (mode === 'seeded') {
      for (const field of (section.fields || [])) {
        if (field.gen) {
          const val = resolveGenValue(field.gen, field, tables, rng)
          values[field.id] = typeof val === 'object' ? (val?.name || val?.result || JSON.stringify(val)) : String(val)
        }
      }
    }
    if (mode === 'interactive' && userValues) {
      for (const field of (section.fields || [])) {
        if (userValues[field.id]) values[field.id] = userValues[field.id]
      }
    }
  }

  if (section.type === 'stats') {
    if (mode === 'seeded') {
      const stats = section.stats || []
      if (section.gen === 'assign' && section.genValues) {
        values._stats = rng.shuffle(section.genValues)
      } else if (section.gen === 'statArray' && section.genValues) {
        values._stats = rng.nextChoice(section.genValues)
      } else {
        values._stats = stats.map(s => s.gen ? rollDiceExpression(s.gen, rng) : '')
      }
    }
    if (mode === 'interactive' && userValues?._stats) {
      values._stats = userValues._stats
    }
  }

  if (section.type === 'track') {
    if (mode === 'seeded' && section.gen) {
      values._trackValue = rollDiceExpression(section.gen, rng)
    } else if (mode === 'seeded' && section.startValue !== undefined) {
      values._trackValue = section.startValue
    }
    if (mode === 'interactive' && userValues?.['_track_' + section.label] !== undefined) {
      values._trackValue = userValues['_track_' + section.label]
    }
  }

  if (section.type === 'list') {
    if (mode === 'seeded' && section.gen && tables[section.gen]) {
      const tableData = tables[section.gen]
      if (typeof tableData === 'object' && !Array.isArray(tableData)) {
        values._list = {}
        for (const [k, v] of Object.entries(tableData)) {
          values._list[k] = typeof v === 'object' ? (v.result || v.name || JSON.stringify(v)) : String(v)
        }
      } else if (Array.isArray(tableData)) {
        values._listItems = tableData.map(v => typeof v === 'object' ? (v.result || v.name || '') : String(v))
      } else if (tableData && typeof tableData === 'object') {
        // Single random pick — show as one item
        const val = tableData.name || tableData.result || ''
        if (val) values._listItems = [val]
      }
    }
    // For lists with count, pick multiple from raw data in seeded mode
    if (mode === 'seeded' && section.gen && section.count && !values._listItems?.length && !values._list) {
      const rawArr = rawData?.[section.gen]
      if (rawArr && Array.isArray(rawArr)) {
        const allEntries = []
        for (const entry of rawArr) {
          if (entry.entries) {
            for (const item of entry.entries) {
              const val = typeof item === 'object' ? (item.name || item.result || '') : item
              if (val) allEntries.push(val)
            }
          } else {
            const val = typeof entry === 'object' ? (entry.name || entry.result || '') : entry
            if (val) allEntries.push(val)
          }
        }
        if (allEntries.length) {
          const picks = []
          const count = section.count || 4
          for (let i = 0; i < count; i++) {
            picks.push(allEntries[rng.nextInt(0, allEntries.length - 1)])
          }
          values._listItems = picks
        }
      }
    }
    if (mode === 'interactive') {
      const userList = userValues?.['_list_' + (section.label || section.type)]
      if (userList) {
        if (Array.isArray(userList)) {
          values._listItems = userList
        } else if (typeof userList === 'object') {
          values._list = userList
        }
      }
    }
  }

  if (section.type === 'choices') {
    if (mode === 'seeded') {
      if (section.gen === 'random' && section.options) {
        values._choice = rng.nextChoice(section.options)
      } else if (section.source && tables[section.source]) {
        values._choice = tables[section.source]
      }
    }
    if (mode === 'interactive') {
      const userChoice = userValues?.['_choice_' + (section.label || 'Choice')]
      if (userChoice) values._choice = userChoice
    }
  }

  if (section.type === 'assets' && mode === 'interactive') {
    const assetNames = userValues?.['_assets_' + (section.label || 'Assets')]
    if (assetNames) values._assetNames = assetNames
  }

  if (section.type === 'progress' && mode === 'interactive') {
    const prog = userValues?.['_progress_' + (section.label || 'Progress')]
    if (prog) values._progress = prog
  }

  if (section.type === 'list' && section.items && mode === 'interactive') {
    const checked = userValues?.['_checks_' + (section.label || 'List')]
    if (checked) values._checked = checked
  }

  if (section.type === 'skills' && mode === 'interactive' && userValues?._skills) {
    values._skillValues = userValues._skills
  }

  if (section.type === 'inventory' && mode === 'interactive') {
    const inv = userValues?.['_inv_' + (section.label || 'Inventory')]
    if (inv) values._inventory = inv
  }

  if (section.type === 'notes' && mode === 'interactive') {
    const notes = userValues?.['_notes_' + (section.label || 'Notes')]
    if (notes) values._notes = notes
  }

  // Aspects, pyramid slots, ratings and consequences are plain data-field inputs in Create mode
  if (['aspects', 'pyramid', 'ratings', 'consequences'].includes(section.type) && mode === 'interactive' && userValues) {
    Object.assign(values, userValues)
  }

  return values
}

// A fresh pick for one sidebar field that draws from table `gen`: from the
// table's full rows, from every row of its named tables together, or from
// what it rolled. Null when there is nothing to pick from.
// A character: each section's values, in the order of the chargen block's
// sections (null for one a rolled sheet leaves out). Plain data, so a session
// can keep it as a seat's state and a sheet can be drawn from it anywhere.
export function characterValues(chargen, { tables = {}, rng, mode = 'blank', userValues = null, rawData = null } = {}) {
  return {
    sections: (chargen.sections || []).map(section =>
      section.condition && mode === 'seeded'
        ? null
        : resolveValues(section, chargen, tables, rng, mode, userValues, rawData)),
  }
}

// A rolled character from loaded tables (loadChargenTables): the tables are
// rolled first, then each section, all from `rng`.
export function rollCharacter(chargen, loaded, rng) {
  const tables = rollChargenTables(chargen.tables || {}, loaded, rng)
  const rawData = chargenTableOptions(chargen.tables || {}, loaded)
  return characterValues(chargen, { tables, rng, mode: 'seeded', rawData })
}

export function rerollTableValue(gen, options, resolved, rng) {
  const text = pick => (pick && typeof pick === 'object' ? (pick.name || pick.result || '') : pick)
  const rows = options?.[gen]
  if (Array.isArray(rows)) return rows.length ? text(rng.nextChoice(rows)) : null
  if (rows && typeof rows === 'object') {
    const combined = Object.values(rows).flat()
    return combined.length ? text(rng.nextChoice(combined)) : null
  }
  const rolled = resolved?.[gen]
  if (rolled && typeof rolled === 'object' && !Array.isArray(rolled)) {
    const entries = Object.values(rolled)
    return entries.length ? text(rng.nextChoice(entries)) : null
  }
  return null
}
