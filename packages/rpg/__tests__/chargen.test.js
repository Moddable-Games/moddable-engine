import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { createRng } from '../../core/index.js'
import {
  readPath, pickTableRow, loadChargenTables, rollChargenTables, chargenTableOptions,
  resolveGenValue, resolveValues,
} from '../index.js'

// engine#253: character generation rolls through the same table roller as
// oracles and hexcrawls, and reads its data with the same path reader.

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')

const REACTIONS = {
  name: 'Reactions', roll: '2d6',
  entries: [
    { roll: '2', result: 'Hostile' },
    { roll: '3-5', result: 'Unfriendly' },
    { roll: '6-8', result: 'Unsure' },
    { roll: '9-11', result: 'Talkative' },
    { roll: '12', result: 'Helpful' },
  ],
}

describe('chargen tables roll their own dice', () => {
  test('a 2d6 table comes out on its bell curve, not flat', () => {
    const tables = { reaction: { pickMethod: 'rollPerTable', tables: ['Reactions'] } }
    const loaded = { reaction: [REACTIONS] }
    const counts = {}
    const N = 600
    for (let seed = 1; seed <= N; seed++) {
      const { result } = rollChargenTables(tables, loaded, createRng(seed)).reaction.Reactions
      counts[result] = (counts[result] || 0) + 1
    }
    // 2d6 lands on 6-8 16 times in 36 (44%) and on 2 once in 36 (3%);
    // a uniform pick over five rows gives each 20%.
    expect(counts.Unsure / N).toBeGreaterThan(0.36)
    expect((counts.Hostile || 0) / N).toBeLessThan(0.08)
  })

  test('rows with no rolls to read leave the generator untouched', () => {
    const untouchable = { nextInt: () => { throw new Error('drew a number') } }
    expect(pickTableRow({ roll: '1d6', entries: ['a', 'b', 'c', 'd', 'e', 'f'] }, untouchable)).toBeNull()
    expect(pickTableRow({ roll: '2d6 (group of 6 / item in group)', entries: ['a', 'b', 'c'] }, untouchable)).toBeNull()
  })

  test('an inline list is picked from, entry by entry', async () => {
    const tables = { classes: { pickMethod: 'random', inline: ['Fighter', 'Cleric', 'Magic-User', 'Thief'] } }
    const loaded = await loadChargenTables('any', tables, { fetcher: () => { throw new Error('fetched') } })
    for (let seed = 1; seed <= 20; seed++) {
      const rolled = rollChargenTables(tables, loaded, createRng(seed))
      expect(tables.classes.inline).toContain(rolled.classes)
    }
  })

  test('a field fed by one named table shows that row as text', () => {
    const rolled = { birthsign: { Birthsign: { roll: '3', sign: 'Wheel', disposition: 'Industrious / Unimaginative' } } }
    expect(resolveGenValue('birthsign', {}, rolled, createRng(1))).toBe('Wheel / Industrious / Unimaginative')
  })
})

describe('one path reader', () => {
  const data = {
    tables: [{ entries: ['x', 'y'] }, { entries: ['z'] }],
    skills: [{ name: 'Fight', stunts: [{ name: 'Riposte' }] }, { name: 'Lore', stunts: [{ name: 'Arcane' }, { name: 'Occult' }] }],
  }
  test('names, indexes, every-item and the whole file', () => {
    expect(readPath(data, 'tables[1].entries')).toEqual(['z'])
    expect(readPath(data, 'skills[*].stunts').map(s => s.name)).toEqual(['Riposte', 'Arcane', 'Occult'])
    expect(readPath(data, '')).toBe(data)
    expect(readPath(data, 'missing.path')).toBeUndefined()
  })
})

// Every game in the rules corpus with a chargen block: each table reads, and
// a seeded sheet fills every header field that names a table.
const fetcher = async url => {
  const file = join(RULES_ROOT, url.replace(/^.*?\/games\//, ''))
  return existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false }
}
const CHARGEN_GAMES = existsSync(RULES_ROOT)
  ? readdirSync(RULES_ROOT).filter(g => {
    const f = join(RULES_ROOT, g, 'rpg-manifest.json')
    return existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).chargen
  })
  : []

describe('every chargen game in the corpus', () => {
  test('the corpus has chargen games to check', () => {
    expect(CHARGEN_GAMES.length).toBeGreaterThan(10)
  })

  test.each(CHARGEN_GAMES)('%s: every table reads and seeded header fields fill', async game => {
    const manifest = JSON.parse(readFileSync(join(RULES_ROOT, game, 'rpg-manifest.json'), 'utf8'))
    const chargen = manifest.chargen
    const loaded = await loadChargenTables(game, chargen.tables, { manifest, fetcher })
    for (const name of Object.keys(chargen.tables || {})) {
      expect([name, Array.isArray(loaded[name]) && !loaded[name].includes(undefined)]).toEqual([name, true])
    }
    for (const seed of [1, 2, 3]) {
      const rng = createRng(seed)
      const tables = rollChargenTables(chargen.tables, loaded, rng)
      const options = chargenTableOptions(chargen.tables, loaded)
      for (const section of (chargen.sections || []).filter(s => s.type === 'header')) {
        const values = resolveValues(section, chargen, tables, rng, 'seeded', null, options)
        for (const field of (section.fields || []).filter(f => f.gen && chargen.tables?.[f.gen])) {
          expect([field.id, Boolean(values[field.id])]).toEqual([field.id, true])
        }
      }
    }
  })
})
