// engine#195. A shape of play declares the settings the create page draws
// controls for. A declaration that drifted from the code or the corpus would
// show a game's own value as something else, or offer a key the plugin
// ignores, so each is held to both.
import { readFileSync } from 'fs'
import { join } from 'path'
import { MECHANICS } from '../src/mechanics/index.js'
import { CONFIG_KEYS } from '../src/tableau-plugin.js'
import { resolveVariantSync } from '../../../play/src/resolve-frontmatter.js'
import { getDeckConfig } from '../../../component-deck/index.js'
import { settingOptions } from '../../../../js/create-shape.js'
import { variantFile } from '../../../../scripts/lib/creatable.mjs'

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const MANIFEST = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
const TABLE_GAMES = MANIFEST.filter(e => e.playable && e.path)

const DECLARING = Object.entries(MECHANICS).filter(([, m]) => (m.settings || []).length)

// Whether a control of this setting can show the value as written.
function shows(setting, value, suits) {
  switch (setting.type) {
    case 'boolean': return typeof value === 'boolean'
    case 'number': return (setting.words || []).includes(value) || (typeof value === 'number' && (setting.min === undefined || value >= setting.min) && (setting.max === undefined || value <= setting.max))
    case 'text': return typeof value === 'string'
    case 'multi': return Array.isArray(value) && value.every(v => setting.values.includes(v))
    default: return settingOptions(setting, suits).some(o => String(o.value) === String(value))
  }
}

describe('shape settings', () => {
  it('the shapes the issue starts from declare theirs', () => {
    expect(DECLARING.map(([name]) => name)).toEqual(expect.arrayContaining(['trick-taking', 'climbing', 'patience']))
  })

  for (const [name, mechanic] of DECLARING) {
    it(`${name}: every declared key is one the plugin reads, declared once`, () => {
      const keys = mechanic.settings.map(s => s.key)
      expect(keys.filter(k => !CONFIG_KEYS.has(k))).toEqual([])
      expect(new Set(keys).size).toBe(keys.length)
    })
  }

  it('every value a corpus game declares can be shown by its control', () => {
    const read = (entry) => (family, slug) => readFileSync(slug === 'rulebook'
      ? join(RULES_ROOT, family, 'content', 'rulebook.md')
      : variantFile(RULES_ROOT, entry), 'utf8')
    const unshown = []
    let checked = 0
    for (const entry of TABLE_GAMES) {
      const slug = entry.slug || entry.variant
      const resolved = resolveVariantSync(entry.family, slug, read(entry))
      const block = resolved.plugins?.[entry.family] || {}
      const mechanic = MECHANICS[block.game]
      if (!mechanic?.settings) continue
      const suits = getDeckConfig(resolved.components?.deck?.type)?.suits || []
      for (const setting of mechanic.settings) {
        if (!(setting.key in block)) continue
        checked++
        if (!shows(setting, block[setting.key], suits)) unshown.push(`${entry.family}/${slug} ${setting.key}: ${JSON.stringify(block[setting.key])}`)
      }
    }
    expect(unshown).toEqual([])
    // Hearts, Spades, Whist, Euchre, Bridge, Big 2, President, Klondike,
    // FreeCell and Spider declare most of these between them.
    expect(checked).toBeGreaterThan(30)
  })
})
