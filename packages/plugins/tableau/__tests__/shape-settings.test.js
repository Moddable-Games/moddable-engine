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
import { settingOptions, valueAt, withValue } from '../../../../js/create-shape.js'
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
  // engine#221: every shape of play has controls, not only the first three.
  it('every shape of play declares its settings', () => {
    expect(Object.keys(MECHANICS).filter(name => !(MECHANICS[name].settings || []).length)).toEqual([])
  })

  it('a dotted key reads and writes one field of a block, and an emptied block goes', () => {
    const block = { chips: { start: 100, bets: [1, 2] }, rounds: 3 }
    expect(valueAt(block, 'chips.start')).toBe(100)
    expect(valueAt(block, 'blinds.big')).toBeUndefined()
    expect(withValue(block, 'chips.start', 500)).toEqual({ chips: { start: 500, bets: [1, 2] }, rounds: 3 })
    expect(withValue(block, 'blinds.big', 40)).toEqual({ ...block, blinds: { big: 40 } })
    expect(withValue({ blinds: { big: 40 } }, 'blinds.big', undefined)).toEqual({})
    expect(block.chips.start).toBe(100)
  })

  for (const [name, mechanic] of DECLARING) {
    it(`${name}: every declared key is one the plugin reads, declared once`, () => {
      const keys = mechanic.settings.map(s => s.key)
      // A dotted key is a field of a block the plugin reads.
      expect(keys.filter(k => !CONFIG_KEYS.has(k.split('.')[0]))).toEqual([])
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
        const value = valueAt(block, setting.key)
        if (value === undefined) continue
        checked++
        if (!shows(setting, value, suits)) unshown.push(`${entry.family}/${slug} ${setting.key}: ${JSON.stringify(value)}`)
      }
    }
    expect(unshown).toEqual([])
    // Every table game declares some of these; across the 40 there are well
    // over a hundred.
    expect(checked).toBeGreaterThan(120)
  })
})
