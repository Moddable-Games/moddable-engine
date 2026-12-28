#!/usr/bin/env node
/**
 * Generate play/family-defaults.json from moddable-rules frontmatter.
 *
 * For each family with a plugin, reads the rulebook (topology, players) and
 * the default variant (order: 1) to extract the canonical setup and plugin
 * config. Replaces the hardcoded DEFAULT_DEFINITIONS map in play.js.
 *
 * Usage:
 *   NODE_OPTIONS='--experimental-vm-modules' node scripts/gen-family-defaults.mjs
 */

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../packages/schema/src/parse-frontmatter.js'
import { corpusFiles } from '../packages/play/test-helpers/corpus-files.js'

const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const OUT = process.env.DEFAULTS_OUT || join(process.cwd(), 'play', 'family-defaults.json')

// Derived from the plugins that exist, not restated. A hardcoded list here
// means adding a game silently produces no default definition, and the family
// then throws from the bare SDK path - createGameForFamily(family) with no
// frontmatter and no variant - while working fine everywhere else.
const PLUGINS_DIR = join(process.cwd(), 'packages', 'plugins')
const FAMILIES = readdirSync(PLUGINS_DIR, { withFileTypes: true })
  .filter(e => e.isDirectory() && !e.name.startsWith('__'))
  .map(e => e.name)
  .filter(name => existsSync(join(PLUGINS_DIR, name, 'index.js')))
  .sort()

// A hub that keeps its games one directory each (content/games/<game>/, the
// Square Grid hub) has no variants directory: its default is the game ordered
// first, or the first by name.
function firstGame(family) {
  const games = [...corpusFiles(RULES_ROOT, family)].sort(([a], [b]) => a.localeCompare(b))
  let best = null
  for (const [slug, path] of games) {
    const { meta } = parseFrontmatter(readFileSync(path, 'utf8'))
    const order = meta.order !== undefined ? Number(meta.order) : 999
    if (!best || order < best.order) best = { file: `${slug}.md`, meta, order }
  }
  return best && { file: best.file, meta: best.meta }
}

function findDefaultVariant(family) {
  const variantsDir = join(RULES_ROOT, family, 'content', 'variants')
  if (!existsSync(variantsDir)) return firstGame(family)

  const standardPath = join(variantsDir, 'standard.md')
  if (existsSync(standardPath)) {
    const text = readFileSync(standardPath, 'utf8')
    const { meta } = parseFrontmatter(text)
    return { file: 'standard.md', meta }
  }

  const files = readdirSync(variantsDir).filter(f => f.endsWith('.md'))
  let bestFile = null
  let bestOrder = Infinity

  for (const file of files) {
    const text = readFileSync(join(variantsDir, file), 'utf8')
    const { meta } = parseFrontmatter(text)
    const order = meta.order !== undefined ? Number(meta.order) : 999
    if (order < bestOrder) {
      bestOrder = order
      bestFile = { file, meta }
    }
  }
  return bestFile
}

// A family with no plugin of its own may name the plugin that plays it in its
// rulebook (`engine.plugin: chess`). It gets a default like any other, and the
// name travels with it so play.js can hand the family to that plugin.
const RULES_FAMILIES = existsSync(RULES_ROOT)
  ? readdirSync(RULES_ROOT, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
  : []
const PLAYED_BY = {}
for (const family of RULES_FAMILIES) {
  if (FAMILIES.includes(family)) continue
  const rulebookPath = join(RULES_ROOT, family, 'content', 'rulebook.md')
  if (!existsSync(rulebookPath)) continue
  const plugin = parseFrontmatter(readFileSync(rulebookPath, 'utf8')).meta.engine?.plugin
  if (plugin && FAMILIES.includes(plugin)) PLAYED_BY[family] = plugin
}

const defaults = {}

for (const family of [...FAMILIES, ...Object.keys(PLAYED_BY).sort()]) {
  const rulebookPath = join(RULES_ROOT, family, 'content', 'rulebook.md')
  if (!existsSync(rulebookPath)) {
    console.warn(`  ${family}: no rulebook found, skipping`)
    continue
  }

  const { meta: rulebookFm } = parseFrontmatter(readFileSync(rulebookPath, 'utf8'))
  const engine = rulebookFm.engine || {}
  const defaultVariant = findDefaultVariant(family)

  if (!defaultVariant) {
    console.warn(`  ${family}: no variants found, skipping`)
    continue
  }

  const { meta: variantFm } = defaultVariant
  const variantEngine = variantFm.engine || {}
  const topology = variantEngine.topology || engine.topology || {}
  const players = variantEngine.players || engine.players || ['white', 'black']

  const pluginBlock = { ...engine.plugins?.[family], ...variantEngine.plugins?.[family] }
  const setup = pluginBlock.setup || variantEngine.setup

  const pluginConfig = { ...pluginBlock }
  if (setup && !pluginConfig.setup) pluginConfig.setup = setup

  defaults[family] = {
    ...(PLAYED_BY[family] ? { plugin: PLAYED_BY[family] } : {}),
    default: {
      title: variantFm.title || family,
      slug: variantFm.slug || defaultVariant.file.replace('.md', ''),
      parent: family,
      engine: {
        topology,
        players,
        plugins: { [family]: pluginConfig },
      },
    },
  }

  console.log(`  ${family}: ${defaults[family].default.title} (${defaults[family].default.slug})`)
}

writeFileSync(OUT, JSON.stringify(defaults, null, 2) + '\n')
console.log(`\nWrote ${OUT}`)
