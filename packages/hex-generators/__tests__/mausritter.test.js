import { readFileSync } from 'fs'
import { join } from 'path'
import {
  getGameConfig, HexSvg, runHexcrawl, MAUSRITTER_HEXCRAWL, MAUSRITTER_TABLES_URL, MAUSRITTER_ATTRIBUTION,
  loadMausritterTables, useMausritterTables, generateMausritter,
} from '../index.js'
import { rowRange } from '../../rpg/index.js'

// engine#237. The SRD's procedure: "Start with a 5x5 map of one-mile hexes.
// Place a friendly settlement in the centre. Fill the remaining hexes. Roll on
// the hex contents tables." The tables are the rules hub's own data file.
const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const DATA = JSON.parse(readFileSync(join(RULES_ROOT, 'mausritter', 'data', 'hexcrawl-tables.json'), 'utf8'))
const tables = DATA.tables
const table = (id) => tables.find(t => t.id === id)
const TERRAINS = ['countryside', 'forest', 'river', 'human_town']

describe('Mausritter hexcrawl', () => {
  test('a 5x5 map with a settlement in the centre', () => {
    const { hexes } = runHexcrawl(MAUSRITTER_HEXCRAWL, tables, 'seed-1')
    expect(hexes).toHaveLength(25)
    const centre = hexes.find(h => h.id === 'C3')
    expect(centre.type).toBe('settlement')
    expect(centre.settlement.name).toBeTruthy()
    expect(hexes.filter(h => h.id !== 'C3').every(h => TERRAINS.includes(h.type))).toBe(true)
  })

  test('each landmark is read from its own terrain\'s column', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      for (const hex of runHexcrawl(MAUSRITTER_HEXCRAWL, tables, seed).hexes.filter(h => h.landmark)) {
        const column = table('landmarks').entries.map(row => row[hex.type])
        expect(column).toContain(hex.landmark)
      }
    }
  })

  test('a settlement\'s governance is d6 plus its size, and only hamlets and up keep a tavern', () => {
    const seeds = table('settlement-name-seeds').entries
    for (let i = 0; i < 40; i++) {
      for (const hex of runHexcrawl(MAUSRITTER_HEXCRAWL, tables, `s${i}`).hexes.filter(h => h.settlement)) {
        const s = hex.settlement
        const row = table('governance').entries.find(r => r.result === s.governance)
        const range = rowRange(row.roll)
        expect(range.max).toBeGreaterThanOrEqual(s.sizeRank + 1)
        expect(range.min).toBeLessThanOrEqual(s.sizeRank + 6)
        expect(!!s.tavern).toBe(s.sizeRank >= 3)
        const starts = seeds.flatMap(r => [r.start_a, r.start_b])
        const ends = seeds.flatMap(r => [r.end_a, r.end_b])
        expect(starts.some(a => ends.some(b => a + b === s.name))).toBe(true)
      }
    }
  })

  test('settlement size is "2d6 and use the lowest value": small settlements are common', () => {
    let farms = 0, cities = 0, n = 0
    for (let i = 0; i < 400; i++) {
      const s = runHexcrawl(MAUSRITTER_HEXCRAWL, tables, `size${i}`).hexes.find(h => h.id === 'C3').settlement
      n++
      if (s.sizeRank === 1) farms++
      if (s.sizeRank === 6) cities++
    }
    // 11 in 36 against 1 in 36; a single d6 would make both 1 in 6.
    expect(farms / n).toBeGreaterThan(0.22)
    expect(cities / n).toBeLessThan(0.08)
  })

  test('a seed makes the same map again, and another seed another map', () => {
    const a = runHexcrawl(MAUSRITTER_HEXCRAWL, tables, 'share-me')
    expect(runHexcrawl(MAUSRITTER_HEXCRAWL, tables, 'share-me')).toEqual(a)
    expect(runHexcrawl(MAUSRITTER_HEXCRAWL, tables, 'another')).not.toEqual(a)
  })

  test('the tables are fetched from the rules site, and the map waits for them', async () => {
    useMausritterTables(null)
    const config = getGameConfig('mausritter')
    expect(config.isLoaded()).toBe(false)
    const blank = generateMausritter('x')
    expect(blank.hexes).toHaveLength(25)
    expect(blank.hexes.every(h => h.type === 'unknown')).toBe(true)
    const asked = []
    await loadMausritterTables({ fetch: async (url) => { asked.push(url); return { ok: true, json: async () => DATA } } })
    expect(asked).toEqual([MAUSRITTER_TABLES_URL])
    expect(config.isLoaded()).toBe(true)
    expect(config.generate(5, 0, 'x').hexes.find(h => h.id === 'C3').type).toBe('settlement')
  })

  test('a failed load says so on the map, and another rules root is read at the same path', async () => {
    useMausritterTables(null)
    const asked = []
    const missing = async (url) => { asked.push(url); return { ok: false, status: 404 } }
    await expect(loadMausritterTables({ fetch: missing, rulesBase: '../../moddable-rules/' })).rejects.toThrow('404')
    expect(asked).toEqual(['../../moddable-rules/games/mausritter/data/hexcrawl-tables.json'])
    expect(getGameConfig('mausritter').loadError()).toMatch(/404/)
    expect(generateMausritter('x').annotations.caption).toMatch(/could not be loaded.*404/)
    useMausritterTables(DATA)
    expect(getGameConfig('mausritter').loadError()).toBeNull()
  })

  test('every drawn map carries the CC BY attribution, its text escaped', () => {
    useMausritterTables(DATA)
    const map = generateMausritter('drawn')
    const svg = HexSvg.toAnnotatedSVG(map.hexes, map.annotations, { colors: getGameConfig('mausritter').getColors() })
    const text = [...svg.matchAll(/<g class="caption">([\s\S]*?)<\/g>/g)][0][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    expect(text).toContain('Losing Games and Isaac Williams')
    expect(text).toContain('Creative Commons Attribution 4.0')
    expect(MAUSRITTER_ATTRIBUTION).toContain('https://mausritter.com')
    expect(svg).not.toMatch(/data-name="[^"]*[<>&](?!amp;|lt;|gt;|quot;)/)
  })
})
