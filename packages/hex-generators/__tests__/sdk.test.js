import { readFileSync } from 'fs'
import { join } from 'path'
import { exportGameData, editHex, generate, renderSvg, prepare, listGames, getHexInfo } from '../src/sdk.js'

describe('hex SDK — exportGameData', () => {
  it('returns structured data for nukes (has exportForParent)', () => {
    const result = exportGameData('nukes', { size: 3, seed: '12345' })
    expect(result.game).toBe('nukes')
    expect(result.format).toBe('nukes')
    expect(result.data).toBeDefined()
    expect(result.seed).toBe('12345')
  })

  it('returns raw hex format for games without exportForParent', () => {
    const result = exportGameData('twilight', { size: 3, seed: '12345' })
    expect(result.game).toBe('twilight')
    expect(result.format).toBe('hex')
    expect(result.data.hexes).toBeDefined()
    expect(Array.isArray(result.data.hexes)).toBe(true)
  })

  it('throws for unknown game', () => {
    expect(() => exportGameData('boggle')).toThrow(/Unknown hex game/)
  })
})

describe('hex SDK — editHex', () => {
  it('cycles terrain on nukes hex', () => {
    const result = generate('nukes', { size: 3, seed: '999' })
    const hex = result.hexes[0]
    const originalType = hex.type
    const edited = editHex('nukes', result.hexes, hex.q, hex.r)
    expect(edited).not.toBeNull()
    expect(edited.q).toBe(hex.q)
    expect(edited.r).toBe(hex.r)
    expect(edited.type).not.toBe(originalType)
  })

  it('returns null for game without onHexClick', () => {
    const result = generate('twilight', { size: 3, seed: '999' })
    const hex = result.hexes[0]
    const edited = editHex('twilight', result.hexes, hex.q, hex.r)
    expect(edited).toBeNull()
  })

  it('returns null for invalid coordinates', () => {
    const result = generate('nukes', { size: 3, seed: '999' })
    const edited = editHex('nukes', result.hexes, 99, 99)
    expect(edited).toBeNull()
  })
})

describe('hex SDK — existing functions', () => {
  it('listGames returns all 7 games', () => {
    const games = listGames()
    expect(games.length).toBe(7)
    expect(games.map(g => g.key)).toContain('mausritter')
    expect(games.map(g => g.key)).toContain('nukes')
    expect(games.map(g => g.key)).toContain('twilight')
  })

  it('getHexInfo returns hex and neighbours', () => {
    const result = generate('nukes', { size: 3, seed: '123' })
    const center = result.hexes.find(h => h.q === 0 && h.r === 0)
    const info = getHexInfo(result.hexes, 0, 0)
    expect(info.hex).toBe(center)
    expect(info.neighbours.length).toBeGreaterThan(0)
  })
})

// engine#242: what the SDK hands over for a generator that rolls on fetched
// tables (Mausritter), and the layout a generator is asked for. The tables are
// module state, so these run in order: unloaded, a failed load, then a load.
describe('hex SDK: prepare, hook, attribution, layout', () => {
  const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
  const DATA = JSON.parse(readFileSync(join(RULES_ROOT, 'mausritter', 'data', 'hexcrawl-tables.json'), 'utf8'))
  const MANIFEST = JSON.parse(readFileSync(join(RULES_ROOT, 'mausritter', 'rpg-manifest.json'), 'utf8'))
  // The rules site: the hub's manifest names the procedure, its data file the tables
  const rulesSite = (asked) => async (url) => {
    asked.push(url)
    if (url.endsWith('/games/mausritter/rpg-manifest.json')) return { ok: true, json: async () => MANIFEST }
    if (url.endsWith('/games/mausritter/data/hexcrawl-tables.json')) return { ok: true, json: async () => DATA }
    return { ok: false, status: 404 }
  }

  it('refuses to generate before the tables are loaded, naming prepare(), rather than return the blank square', () => {
    expect(() => generate('mausritter', { seed: 'x' })).toThrow(/prepare\('mausritter'\)/)
    expect(() => renderSvg('mausritter', { seed: 'x' })).toThrow(/prepare/)
  })

  it('says why, once a load has failed', async () => {
    const missing = async () => ({ ok: false, status: 404 })
    await expect(prepare('mausritter', { fetch: missing })).rejects.toThrow('404')
    expect(() => generate('mausritter', { seed: 'x' })).toThrow(/could not be loaded \(HTTP 404/)
  })

  it('after prepare(), a rolled map, with its first-session hook handed over on its own', async () => {
    const asked = []
    await prepare('mausritter', { fetch: rulesSite(asked) })
    expect(asked).toHaveLength(2)
    const map = generate('mausritter', { seed: 'hook-seed' })
    expect(map.hexes).toHaveLength(25)
    expect(map.hexes.some(h => h.type === 'unknown')).toBe(false)
    expect(map.hook).toEqual(expect.any(String))
    expect(map.hook.length).toBeGreaterThan(0)
    expect(map.annotations.caption).toContain(map.hook)
    // Loaded already: a second prepare() fetches nothing.
    await prepare('mausritter', { fetch: async () => { throw new Error('fetched twice') } })
  })

  it('prepare() resolves at once for a game with nothing to load', async () => {
    await expect(prepare('nukes')).resolves.toBeUndefined()
    await expect(prepare('boggle')).rejects.toThrow(/Unknown hex game/)
  })

  it('listGames() carries the credit a licence asks for (the tables file\'s own, once read), and which games need prepare()', () => {
    const games = Object.fromEntries(listGames().map(g => [g.key, g]))
    expect(games.mausritter.attribution).toBe(DATA.attribution)
    expect(games.mausritter.needsPrepare).toBe(true)
    expect(games.nukes.needsPrepare).toBe(false)
    expect(games.twilight.layouts.map(l => l.value)).toContain('hyper')
  })

  it('generate() passes the layout asked for, not an RNG, as the fourth argument', () => {
    const standard = generate('twilight', { seed: '42' })
    const hyper = generate('twilight', { seed: '42', layout: 'hyper', players: 6 })
    expect(standard.layout).toBe('6p')
    expect(hyper.layout).toBe('hyper')
    expect(hyper.hexes.length).not.toBe(standard.hexes.length)
  })
})
