import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { createRng } from '../../core/index.js'
import { loadChargenTables, rollCharacter, characterSheet, renderSheet } from '../index.js'

// engine#256: a character is plain data. It is rolled once, kept (as a
// session seat's state, say), and its sheet is drawn from what was kept: the
// same sheet characterSheet rolls from the same seed.
const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const fetcher = async url => {
  const file = join(RULES_ROOT, url.replace(/^.*?\/games\//, ''))
  return existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false, status: 404 }
}
const CHARGEN_GAMES = existsSync(RULES_ROOT)
  ? readdirSync(RULES_ROOT).filter(g => {
    const f = join(RULES_ROOT, g, 'rpg-manifest.json')
    return existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).chargen
  })
  : []

describe('a character kept as data draws its own sheet', () => {
  test('the corpus has chargen games to check', () => {
    expect(CHARGEN_GAMES.length).toBeGreaterThan(10)
  })

  test.each(CHARGEN_GAMES)('%s: stored, reloaded and drawn, it is the rolled sheet', async game => {
    const manifest = JSON.parse(readFileSync(join(RULES_ROOT, game, 'rpg-manifest.json'), 'utf8'))
    const loaded = await loadChargenTables(game, manifest.chargen.tables || {}, { manifest, fetcher })
    const character = rollCharacter(manifest.chargen, loaded, createRng(7))
    const kept = JSON.parse(JSON.stringify(character))
    expect(kept).toEqual(character)
    expect(kept.sections).toHaveLength(manifest.chargen.sections.length)
    const rolled = await characterSheet(game, manifest, { mode: 'seeded', seed: 7, fetcher, rulesBase: 'https://rules.test' })
    expect(renderSheet(manifest.chargen, { character: kept })).toEqual(rolled)
  })
})
