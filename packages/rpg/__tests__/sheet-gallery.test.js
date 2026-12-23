// engine#254. generate/sheets/ is the character sheet gallery and the
// snapshots the sheet renderer is checked against. A change to a section,
// the palette or the serialiser that alters any sheet fails here until the
// gallery is redrawn (node scripts/snapshot-sheets.mjs), so the published
// sheets never drift from what the play page draws.
import { execFileSync } from 'child_process'
import { readFileSync } from 'fs'
import { join } from 'path'

const ROOT = process.cwd()
const INDEX = JSON.parse(readFileSync(join(ROOT, 'generate', 'sheets', 'index.json'), 'utf8'))

// A check that finds nothing to compare passes; the floors say it compared.
const GAME_FLOOR = 15

describe('character sheet gallery', () => {
  test('holds a blank and a rolled sheet for every chargen game', () => {
    expect(INDEX.sheets.length).toBeGreaterThanOrEqual(GAME_FLOOR)
    for (const entry of INDEX.sheets) {
      expect([entry.game, entry.blank.length > 0, entry.rolled.length > 0]).toEqual([entry.game, true, true])
    }
  })

  test('every sheet matches what the renderer draws now', () => {
    let out = ''
    try {
      out = execFileSync('node', ['scripts/snapshot-sheets.mjs', '--check'], { cwd: ROOT, stdio: 'pipe', env: process.env }).toString()
    } catch (e) {
      throw new Error(String(e.stderr || e.stdout || e.message))
    }
    expect(out).toMatch(/Character sheet gallery: OK/)
  }, 120_000)
})
