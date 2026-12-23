#!/usr/bin/env node
/**
 * Character sheet gallery: every RPG in the rules corpus with a chargen
 * block, drawn blank and rolled (seed 1), one SVG per page, with an index.
 *
 * The files in generate/sheets/ are both the published gallery and the
 * snapshots the sheet renderer is checked against: sheets embed no images,
 * so there is nothing to build between the two. The rules repo prints the
 * blank sheet in each RPG's rules pages and PDFs; --rules writes it there,
 * from the same drawing (games/<game>/diagrams/svg/<game>-character-sheet.svg,
 * or -page-<n>.svg for each page of a longer sheet).
 *
 * Usage:
 *   node scripts/snapshot-sheets.mjs           # write generate/sheets/
 *   node scripts/snapshot-sheets.mjs --check   # fail if any file is stale, change nothing
 *   node scripts/snapshot-sheets.mjs --rules   # also write the rules repo's blank sheets
 */

import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync } from 'fs'
import { join, resolve } from 'path'
import { characterSheet } from '../packages/rpg/index.js'

const ENGINE_ROOT = resolve(import.meta.dirname, '..')
const RULES_GAMES = process.env.MODDABLE_RULES_DIR || resolve(ENGINE_ROOT, '..', 'moddable-rules', 'games')
const OUT_DIR = join(ENGINE_ROOT, 'generate', 'sheets')
const CHECK = process.argv.includes('--check')
const RULES = process.argv.includes('--rules')

// The seed the rolled sheet in the gallery is drawn from
export const GALLERY_SEED = 1

// Tables are read from the rules checkout, as the page reads them over HTTP.
const fetcher = async url => {
  const file = join(RULES_GAMES, url.replace(/^.*?\/games\//, ''))
  return existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false }
}

const games = readdirSync(RULES_GAMES).sort().flatMap(game => {
  const file = join(RULES_GAMES, game, 'rpg-manifest.json')
  if (!existsSync(file)) return []
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  return manifest.chargen ? [{ game, manifest }] : []
})

const files = new Map()
const rulesFiles = new Map()
const index = []
for (const { game, manifest } of games) {
  const entry = { game, title: manifest.label || game, sheet: manifest.chargen.title || 'Character', blank: [], rolled: [] }
  for (const [kind, mode] of [['blank', 'blank'], ['rolled', 'seeded']]) {
    const pages = await characterSheet(game, manifest, { mode, seed: GALLERY_SEED, fetcher }) || []
    pages.forEach((svg, i) => {
      const name = `${game}--${kind}--p${i + 1}.svg`
      files.set(name, svg + '\n')
      entry[kind].push(name)
      if (kind === 'blank') {
        const suffix = pages.length > 1 ? `-page-${i + 1}` : ''
        rulesFiles.set(join(RULES_GAMES, game, 'diagrams', 'svg', `${game}-character-sheet${suffix}.svg`), svg)
      }
    })
  }
  index.push(entry)
}
files.set('index.json', JSON.stringify({ seed: GALLERY_SEED, sheets: index }, null, 2) + '\n')

const stale = []
const existing = existsSync(OUT_DIR) ? readdirSync(OUT_DIR) : []
for (const [name, content] of files) {
  const path = join(OUT_DIR, name)
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null
  if (current !== content) stale.push(current === null ? `${name} (missing)` : `${name} (differs)`)
}
for (const name of existing) if (!files.has(name)) stale.push(`${name} (no longer drawn)`)

if (CHECK) {
  if (stale.length) {
    console.error(`Character sheet gallery is stale: ${stale.length} file(s). Run node scripts/snapshot-sheets.mjs`)
    for (const s of stale) console.error(`  ✗ ${s}`)
    process.exit(1)
  }
  console.log(`Character sheet gallery: OK (${games.length} games, ${files.size - 1} sheets)`)
} else {
  mkdirSync(OUT_DIR, { recursive: true })
  for (const name of existing) if (!files.has(name)) rmSync(join(OUT_DIR, name))
  for (const [name, content] of files) writeFileSync(join(OUT_DIR, name), content)
  console.log(`Character sheet gallery: ${games.length} games, ${files.size - 1} sheets, ${stale.length} changed`)
}

if (RULES && !CHECK) {
  let changed = 0
  for (const [path, svg] of rulesFiles) {
    if (existsSync(path) && readFileSync(path, 'utf8') === svg) continue
    mkdirSync(resolve(path, '..'), { recursive: true })
    writeFileSync(path, svg)
    changed++
  }
  console.log(`Rules blank sheets: ${rulesFiles.size} written to ${RULES_GAMES}, ${changed} changed`)
}
