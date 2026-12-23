import { readFileSync } from 'fs'
import { join } from 'path'
import { stateFromResolved, frontmatterFromState, sharedRulesFrom, sharedRulesToEngine } from '../create-state.js'
import { parseSetting, formatSetting } from '../create-shared-rules.js'
import { resolveVariantSync } from '../../packages/play/src/resolve-frontmatter.js'

// The shared rules a variant switches on (`engine.rules`) are edited in their
// own panel on the create page, not as raw YAML among the other settings
// (engine#88 step 5). Read from a real page, edited, and written back.

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const readFile = (family, slug) => readFileSync(join(RULES_ROOT, family, 'content', slug === 'rulebook' ? 'rulebook.md' : `variants/${slug}.md`), 'utf8')
const load = (family, slug) => stateFromResolved(resolveVariantSync(family, slug, readFile), family)

describe('shared rules on the create page', () => {
  it('reads a variant\'s rules into the panel, not the other settings', () => {
    const state = load('chess', 'fog-of-war')
    expect(state.sharedRules).toEqual([
      { id: 'visibility', settings: { sees: 'own-and-moves' } },
      { id: 'win.no-pieces', settings: { piece: 'king' } },
    ])
    expect(state.extra.engine.rules).toBeUndefined()
  })

  it('writes them back as they were written', () => {
    const state = load('go', 'renju')
    expect(frontmatterFromState(state).engine.rules).toEqual([{ 'win.line': { length: 5, overline: ['loses', 'wins'] } }])
  })

  it('writes a rule switched on in the panel, and drops one switched off', () => {
    const state = load('chess', 'standard')
    expect(frontmatterFromState(state).engine.rules).toBeUndefined()
    state.sharedRules = [{ id: 'win.no-pieces', settings: { outcome: 'wins' } }, { id: 'visibility', settings: {} }]
    expect(frontmatterFromState(state).engine.rules).toEqual([{ 'win.no-pieces': { outcome: 'wins' } }, 'visibility'])
    state.sharedRules = []
    expect(frontmatterFromState(state).engine.rules).toBeUndefined()
  })

  it('a rule with no settings is written as its id, and read back the same', () => {
    expect(sharedRulesToEngine(sharedRulesFrom(['visibility', { 'win.zone': {} }]))).toEqual(['visibility', 'win.zone'])
  })

  it('reads a setting typed as text as the value it names', () => {
    expect(parseSetting('5')).toBe(5)
    expect(parseSetting('loses, wins')).toEqual(['loses', 'wins'])
    expect(parseSetting('2, 1')).toEqual([2, 1])
    expect(parseSetting('grows')).toBe('grows')
    expect(parseSetting('true')).toBe(true)
    expect(parseSetting('  ')).toBeUndefined()
    expect(formatSetting(['loses', 'wins'])).toBe('loses, wins')
  })
})
