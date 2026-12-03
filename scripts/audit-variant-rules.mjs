#!/usr/bin/env node
/**
 * Does each playable variant play by rules of its own?
 *
 * For every playable variant, builds the game the way the play page does (its
 * file plus its hooks) and a twin: the same board and army under the family's
 * standard rules, with no hooks. Both are played through the same seeded
 * random games, and the first ply at which their legal moves, results or
 * states differ is recorded.
 *
 * A variant that never differs plays as standard rules on its own board. That
 * is right for a board or army variant (Capablanca, Cylinder, Hex 9x9) and
 * wrong for one whose rules say otherwise (Avalanche's pawn push). Rules that
 * act only at the end (a win condition, a promotion choice) can also go
 * unseen in 80 random plies. Read each listed variant's rules before deciding.
 *
 * Usage: node scripts/audit-variant-rules.mjs [family | !family] [out.json]
 */
import { join } from 'path'
const R = process.cwd() + '/'
await import(join(R, 'packages/play/test-helpers/setup-rules-reader.js'))
import fs from 'fs'
const m = await import(R + 'packages/play/index.js')
const { createRng } = await import(R + 'packages/core/index.js')

// Keys that describe the board and army rather than how the game plays.
const ARMY = new Set(['setup', 'vocabulary', 'pieceMoves', 'pieces', 'slug', 'key', 'interactionModel', 'openingBook',
  'render', 'evaluate', 'playerCount', 'rows', 'cols', 'ranks', 'regions', 'pieceNames', 'pieceValues', 'notation'])
const isMeta = k => k.startsWith('_')

const manifest = JSON.parse(fs.readFileSync(R + 'play/playability-manifest.json', 'utf8')).filter(e => e.playable)
const only = process.argv[2]

function build(family, slug, def, seed) {
  return m.createGameForFamily(family, { variant: slug, definition: def, rngSeed: seed })
}
function pluginBlock(def) {
  const entries = Object.entries(def.engine?.plugins || def.plugins || {})
  return entries.length ? entries[0] : [null, {}]
}
function ruleView(block) {
  const out = {}
  for (const [k, v] of Object.entries(block || {})) if (!isMeta(k) && !ARMY.has(k)) out[k] = v
  return out
}
const stable = v => JSON.stringify(v, (k, x) => typeof x === 'function' ? `fn:${x.name || 'anon'}` : x)

const standards = {}
function standardDef(family) {
  if (family in standards) return standards[family]
  let d = null
  try {
    const r = m.resolveFromDisk(family, 'standard')
    d = r ? m.definitionFromResolved(family, 'standard', r, m.getVariantConfig(family, 'standard') || {}) : null
  } catch { d = null }
  return (standards[family] = d)
}

function movesKey(g) {
  let ms
  try { ms = g.getLegalMoves() } catch (e) { return 'ERR ' + e.message }
  return ms.map(x => stable(x)).sort().join('|')
}

function diverges(family, slug, def, twin) {
  for (let seed = 1; seed <= 4; seed++) {
    let a, b
    try { a = build(family, slug, def, seed) } catch (e) { return 'variant-error: ' + e.message }
    try { b = build(family, slug, twin, seed) } catch (e) { return 'twin-error: ' + e.message }
    const rng = createRng(seed * 7919)
    for (let ply = 0; ply < 80; ply++) {
      const ka = movesKey(a), kb = movesKey(b)
      if (ka !== kb) return `ply ${ply}`
      const wa = stable(a.checkWin?.() ?? null), wb = stable(b.checkWin?.() ?? null)
      if (wa !== wb) return `result at ply ${ply}`
      const ms = a.getLegalMoves()
      if (!ms.length || (a.checkWin?.() ?? null)) break
      const mv = ms[Math.floor(rng.next() * ms.length)]
      try { a.applyMove(mv); b.applyMove(mv) } catch (e) { return 'apply-error: ' + e.message }
      const sa = stable(a.getState()), sb = stable(b.getState())
      if (sa !== sb) return `state at ply ${ply}`
    }
  }
  return null
}

const rows = []
for (const e of manifest) {
  if (only && (only.startsWith('!') ? e.family === only.slice(1) : e.family !== only)) continue
  const slug = e.slug || e.variant
  const warns = []
  const ow = console.warn
  console.warn = (...a) => warns.push(a.join(' '))
  let row = { id: `${e.family}/${slug}` }
  try {
    const resolved = m.resolveFromDisk(e.family, slug)
    const cfg = m.getVariantConfig(e.family, slug) || {}
    const hooks = Object.keys(cfg).filter(k => !['key', 'slug', 'label', 'title', 'group', 'extends'].includes(k))
    const def = m.definitionFromResolved(e.family, slug, resolved, cfg)
    const [pname, block] = pluginBlock(def)
    const std = standardDef(e.family)
    const stdRules = std ? ruleView(pluginBlock(std)[1]) : {}
    const rules = ruleView(block)
    const differing = Object.keys({ ...rules, ...stdRules }).filter(k => stable(rules[k]) !== stable(stdRules[k]))
    // Twin: same board and army, the family's standard rules, no hooks.
    const twin = m.definitionFromResolved(e.family, slug, resolved, {})
    const [tname, tblock] = pluginBlock(twin)
    if (tname) {
      const kept = {}
      for (const [k, v] of Object.entries(tblock)) if (isMeta(k) || ARMY.has(k)) kept[k] = v
      Object.assign(kept, stdRules)
      if (twin.engine?.plugins) twin.engine = { ...twin.engine, plugins: { ...twin.engine.plugins, [tname]: kept } }
      else twin.plugins = { ...twin.plugins, [tname]: kept }
    }
    const div = slug === 'standard' ? 'n/a' : diverges(e.family, slug, def, twin)
    row = { ...row, plugin: pname, hooks, differing, divergence: div }
  } catch (err) {
    row.error = err.message
  }
  console.warn = ow
  row.warnings = [...new Set(warns.filter(w => /unknown|ignored|not read|unrecognised|unrecognized/i.test(w)))]
  rows.push(row)
  if (process.stderr.isTTY) process.stderr.write('.')
}
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rows, null, 1))
const same = rows.filter(r => r.divergence === null)
for (const r of same) console.log(`${r.id}  hooks: ${r.hooks.join(', ') || '-'}  rule keys: ${r.differing.join(', ') || '-'}`)
console.log(`\n${rows.length} variants; ${same.length} never diverge from standard rules on their own board; ${rows.filter(r => r.error).length} errors; ${rows.filter(r => r.warnings.length).length} with ignored-key warnings`)
