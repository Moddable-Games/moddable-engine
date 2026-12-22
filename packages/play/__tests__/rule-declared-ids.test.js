import { readdirSync, readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { RULES, WIRED_RULES } from '../src/rules.js'
import { getFamilies, getPlugin } from '../src/play.js'
import { parseFrontmatter } from '../../schema/src/parse-frontmatter.js'
import '../src/bootstrap-plugins.js'

// engine#88. A rule a plugin declares, or a variant switches on, must be one
// the game actually composes. Until 2026-12-22 nineteen ids were declared
// across seven plugins with no rule behind any of them, and the wrapper
// dropped them in silence; a variant naming an unknown rule now fails at game
// creation (resolveRuleOverrides), and this test holds the static picture.

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')

// Every plugin, built with its defaults, as a game would build it.
function pluginDeclarations() {
  const out = []
  for (const family of getFamilies()) {
    const factory = getPlugin(family)?.factory
    if (!factory) continue
    let plugin
    try { plugin = factory({}, { definition: { players: ['a', 'b'] } }) } catch { continue }
    out.push({ family, rules: plugin.rules || [], defaults: Object.keys(plugin.ruleDefaults || {}) })
  }
  return out
}

// Every `engine.rules` a variant file in the rules corpus declares.
function frontmatterRules() {
  const out = []
  if (!existsSync(RULES_ROOT)) return out
  for (const family of readdirSync(RULES_ROOT)) {
    const dir = join(RULES_ROOT, family, 'content', 'variants')
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir).filter(f => f.endsWith('.md'))) {
      const parsed = parseFrontmatter(readFileSync(join(dir, file), 'utf8'))
      const rules = (parsed.meta || parsed).engine?.rules
      if (!rules) continue
      const ids = (Array.isArray(rules) ? rules : [rules]).flatMap(r => (typeof r === 'string' ? [r] : Object.keys(r)))
      out.push({ variant: `${family}/${file}`, ids })
    }
  }
  return out
}

describe('shared rule ids (engine#88)', () => {
  const plugins = pluginDeclarations()
  const variants = frontmatterRules()

  // A guard that reads nothing passes. Assert it found something first.
  it('reads the plugins and the variants that switch rules on', () => {
    expect(plugins.length).toBeGreaterThan(10)
    expect(plugins.find(p => p.family === 'draughts').rules).toContain('forced-capture')
    expect(variants.map(v => v.variant)).toEqual(expect.arrayContaining(['chess/antichess.md']))
  })

  it('every rule a plugin declares is wired into the games', () => {
    const unwired = plugins.flatMap(p => p.rules.filter(id => !(id in WIRED_RULES)).map(id => `${p.family}: ${id}`))
    expect(unwired).toEqual([])
  })

  it('every rule a plugin gives settings for is a registered rule', () => {
    const unknown = plugins.flatMap(p => p.defaults.filter(id => !(id in RULES)).map(id => `${p.family}: ${id}`))
    expect(unknown).toEqual([])
  })

  it('every rule a variant switches on is wired into the games', () => {
    const unwired = variants.flatMap(v => v.ids.filter(id => !(id in WIRED_RULES)).map(id => `${v.variant}: ${id}`))
    expect(unwired).toEqual([])
  })

  it('every registered factory builds a rule carrying its own id', () => {
    for (const [id, factory] of Object.entries(RULES)) {
      const rule = factory({})
      expect(rule.hooks).toBeTruthy()
      expect(rule.id).toBe(id)
    }
  })
})
