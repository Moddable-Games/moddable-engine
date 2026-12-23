import { readFileSync } from 'fs'
import { join } from 'path'
import { getGameConfig, HexSvg, runHexcrawl } from '../index.js'
import { rowRange } from '../../rpg/index.js'

// engine#237. The SRD's procedure: "Start with a 5x5 map of one-mile hexes.
// Place a friendly settlement in the centre. Fill the remaining hexes. Roll on
// the hex contents tables." The procedure is the hub's manifest's
// (generators.hexcrawl, engine#255) and the tables are its data file.
const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const MANIFEST_TEXT = readFileSync(join(RULES_ROOT, 'mausritter', 'rpg-manifest.json'), 'utf8')
const DATA_TEXT = readFileSync(join(RULES_ROOT, 'mausritter', 'data', 'hexcrawl-tables.json'), 'utf8')
const RECIPE = JSON.parse(MANIFEST_TEXT).generators.hexcrawl
const DATA = JSON.parse(DATA_TEXT)
const tables = DATA.tables
const mausritter = () => getGameConfig('mausritter')
const useData = () => mausritter().use({ recipe: RECIPE, tables, attribution: DATA.attribution })
// The rules site, answering for the two files a map needs
const FILES = {
  'games/mausritter/rpg-manifest.json': MANIFEST_TEXT,
  'games/mausritter/data/hexcrawl-tables.json': DATA_TEXT,
}
function rulesSite(asked, rulesBase) {
  return async (url) => {
    asked.push(url)
    const path = url.slice(rulesBase.length).replace(/^\//, '')
    return path in FILES ? { ok: true, json: async () => JSON.parse(FILES[path]) } : { ok: false, status: 404 }
  }
}
const table = (id) => tables.find(t => t.id === id)
const TERRAINS = ['countryside', 'forest', 'river', 'human_town']

describe('Mausritter hexcrawl', () => {
  test('a 5x5 map with a settlement in the centre', () => {
    const { hexes } = runHexcrawl(RECIPE, tables, 'seed-1')
    expect(hexes).toHaveLength(25)
    const centre = hexes.find(h => h.id === 'C3')
    expect(centre.type).toBe('settlement')
    expect(centre.settlement.name).toBeTruthy()
    expect(hexes.filter(h => h.id !== 'C3').every(h => TERRAINS.includes(h.type))).toBe(true)
  })

  test('each landmark is read from its own terrain\'s column', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      for (const hex of runHexcrawl(RECIPE, tables, seed).hexes.filter(h => h.landmark)) {
        const column = table('landmarks').entries.map(row => row[hex.type])
        expect(column).toContain(hex.landmark)
      }
    }
  })

  test('a settlement\'s governance is d6 plus its size, and only hamlets and up keep a tavern', () => {
    const seeds = table('settlement-name-seeds').entries
    for (let i = 0; i < 40; i++) {
      for (const hex of runHexcrawl(RECIPE, tables, `s${i}`).hexes.filter(h => h.settlement)) {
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
      const s = runHexcrawl(RECIPE, tables, `size${i}`).hexes.find(h => h.id === 'C3').settlement
      n++
      if (s.sizeRank === 1) farms++
      if (s.sizeRank === 6) cities++
    }
    // 11 in 36 against 1 in 36; a single d6 would make both 1 in 6.
    expect(farms / n).toBeGreaterThan(0.22)
    expect(cities / n).toBeLessThan(0.08)
  })

  test('a seed makes the same map again, and another seed another map', () => {
    const a = runHexcrawl(RECIPE, tables, 'share-me')
    expect(runHexcrawl(RECIPE, tables, 'share-me')).toEqual(a)
    expect(runHexcrawl(RECIPE, tables, 'another')).not.toEqual(a)
  })

  test('the manifest and tables are fetched from the rules site, and the map waits for them', async () => {
    mausritter().use(null)
    const config = mausritter()
    expect(config.isLoaded()).toBe(false)
    const blank = config.generate(5, 0, 'x')
    expect(blank.hexes).toHaveLength(25)
    expect(blank.hexes.every(h => h.type === 'unknown')).toBe(true)
    const asked = []
    const rulesBase = 'https://rules.moddable.games'
    await config.load({ fetch: rulesSite(asked, rulesBase) })
    expect(asked).toEqual([`${rulesBase}/games/mausritter/rpg-manifest.json`, `${rulesBase}/games/mausritter/data/hexcrawl-tables.json`])
    expect(config.isLoaded()).toBe(true)
    expect(config.generate(5, 0, 'x').hexes.find(h => h.id === 'C3').type).toBe('settlement')
    expect(config.attribution).toBe(DATA.attribution)
    expect(config.getColors().forest).toBe(RECIPE.terrain.forest.colour)
  })

  test('a failed load says so on the map, and another rules root is read at the same path', async () => {
    mausritter().use(null)
    const asked = []
    const missing = async (url) => { asked.push(url); return { ok: false, status: 404 } }
    await expect(mausritter().load({ fetch: missing, rulesBase: '../../moddable-rules/' })).rejects.toThrow('404')
    expect(asked).toEqual(['../../moddable-rules/games/mausritter/rpg-manifest.json'])
    expect(mausritter().loadError()).toMatch(/404/)
    expect(mausritter().generate(5, 0, 'x').annotations.caption).toMatch(/could not be loaded.*404/)
    useData()
    expect(mausritter().loadError()).toBeNull()
  })

  test('every drawn map carries the CC BY attribution, its text escaped', () => {
    useData()
    const map = mausritter().generate(5, 0, 'drawn')
    const svg = HexSvg.toAnnotatedSVG(map.hexes, map.annotations, { colors: getGameConfig('mausritter').getColors() })
    const text = [...svg.matchAll(/<g class="caption">([\s\S]*?)<\/g>/g)][0][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    expect(text).toContain('Losing Games and Isaac Williams')
    expect(text).toContain('Creative Commons Attribution 4.0')
    expect(mausritter().attribution).toContain('https://mausritter.com')
    expect(svg).not.toMatch(/data-name="[^"]*[<>&](?!amp;|lt;|gt;|quot;)/)
  })
})
