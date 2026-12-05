#!/usr/bin/env node
/**
 * Draws our own L'Attaque pieces (engine#222).
 *
 * L'Attaque's pieces are standing cardboard tokens, each showing its owner the
 * rank it fights at and showing the other side only its back. No set in the
 * gallery draws them, so this one is ours: a token in the side's colour with
 * the rank and a short name, and a covered back for a piece the viewer may not
 * see. The Flag and the Mine have no rank to fight at and carry an emblem.
 *
 * Keys are the side's prefix (`w` for the first seat, Blue; `b` for Red) and
 * the type: wCommander, bHidden.
 *
 * Usage: node scripts/gen-lattaque-set.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'mce-lattaque'
const OUT = path.join(ROOT, 'pieces', 'sets', SET_ID)

const SIDES = {
  w: { fill: '#1f4e8c', shade: '#0f2c54', panel: '#e8eef7' },
  b: { fill: '#a8322a', shade: '#5e1712', panel: '#f7eae8' },
}

// Rank, then the short name printed under it.
const PIECES = {
  Commander: ['10', 'C-in-C'],
  Brigadier: ['9', 'Brigadier'],
  Colonel: ['8', 'Colonel'],
  Commandant: ['7', 'Cmdt'],
  Captain: ['6', 'Captain'],
  Lieutenant: ['5', 'Lieut'],
  Sergeant: ['4', 'Sergeant'],
  Sapper: ['3', 'Sapper'],
  Scout: ['2', 'Scout'],
  Spy: ['1', 'Spy'],
  Flag: [null, 'Flag'],
  Mine: [null, 'Mine'],
}

const FONT = 'font-family="Helvetica, Arial, sans-serif" text-anchor="middle"'

function body({ fill, shade }, inner) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">' +
    `<rect x="14" y="8" width="72" height="84" rx="8" fill="${fill}" stroke="${shade}" stroke-width="3"/>` +
    inner +
    '</svg>\n'
}

function flagEmblem({ shade }) {
  return `<line x1="38" y1="22" x2="38" y2="60" stroke="${shade}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<path d="M39 23 L66 31 L39 40 Z" fill="${shade}"/>`
}

function mineEmblem({ shade }) {
  const spikes = [0, 45, 90, 135].map(a => `<rect x="47.5" y="22" width="5" height="34" rx="2" fill="${shade}" transform="rotate(${a} 50 39)"/>`).join('')
  return spikes + `<circle cx="50" cy="39" r="12" fill="${shade}"/><circle cx="46" cy="35" r="3" fill="#fff" opacity="0.6"/>`
}

function face(side, rank, label, type) {
  const colours = SIDES[side]
  const panel = `<rect x="22" y="16" width="56" height="68" rx="5" fill="${colours.panel}"/>`
  let mark
  if (type === 'Flag') mark = flagEmblem(colours)
  else if (type === 'Mine') mark = mineEmblem(colours)
  else mark = `<text x="50" y="${rank.length > 1 ? 54 : 56}" ${FONT} font-size="${rank.length > 1 ? 34 : 40}" font-weight="700" fill="${colours.shade}">${rank}</text>`
  const size = label.length > 8 ? 9.5 : 11
  return body(colours, panel + mark + `<text x="50" y="76" ${FONT} font-size="${size}" font-weight="600" fill="${colours.shade}">${label}</text>`)
}

// The back every covered piece shows: the side's colour, crossed, no rank.
function back(side) {
  const { fill, shade, panel } = SIDES[side]
  const lines = []
  for (let k = -60; k <= 100; k += 10) lines.push(`<line x1="${22 + k}" y1="16" x2="${22 + k + 68}" y2="84" stroke="${shade}" stroke-width="2" opacity="0.45"/>`)
  return body({ fill, shade },
    '<clipPath id="c"><rect x="22" y="16" width="56" height="68" rx="5"/></clipPath>' +
    `<g clip-path="url(#c)">${lines.join('')}</g>` +
    `<circle cx="50" cy="50" r="11" fill="${panel}" stroke="${shade}" stroke-width="2.5"/>`)
}

fs.mkdirSync(OUT, { recursive: true })
const pieces = {}
for (const side of Object.keys(SIDES)) {
  for (const [type, [rank, label]] of Object.entries(PIECES)) {
    const key = `${side}${type}`
    fs.writeFileSync(path.join(OUT, `${key}.svg`), face(side, rank, label, type))
    pieces[key] = `${key}.svg`
  }
  fs.writeFileSync(path.join(OUT, `${side}Hidden.svg`), back(side))
  pieces[`${side}Hidden`] = `${side}Hidden.svg`
}

// The gallery entry, kept in step with what was drawn.
const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
const entry = {
  id: SET_ID,
  name: "MCE L'Attaque",
  family: 'lattaque',
  author: 'Mark Smalley',
  license: 'MIT',
  licenseUrl: 'https://opensource.org/licenses/MIT',
  source: 'https://github.com/Moddable-Games/moddable-engine',
  format: 'svg',
  pieces,
}
const at = index.findIndex(s => s.id === SET_ID)
if (at >= 0) index[at] = entry
else index.push(entry)
fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
console.log(`${Object.keys(pieces).length} pieces in pieces/sets/${SET_ID}`)
