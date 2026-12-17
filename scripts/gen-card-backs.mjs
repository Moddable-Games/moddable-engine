#!/usr/bin/env node
/**
 * Draws our own card backs, for decks whose face set has none (engine#205).
 *
 * The German-suited faces (mfrasca-skat) come without a back, so a Skat or
 * Schafkopf hand held by another seat had nothing to show; nor do the Brescia
 * Italian and Atlas Russian faces (zzandro-brescia, fomin-atlas, engine#238). The back is a set of
 * its own: the faces' licence and author stay theirs, and a variant names the
 * back through `pieces.art` (`card-back: mce-card-backs/german`).
 *
 * Each back is drawn to the proportions of the faces it sits beside, so a
 * hidden card is the same size as a shown one.
 *
 * Usage: node scripts/gen-card-backs.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'mce-card-backs'
const OUT = path.join(ROOT, 'pieces', 'sets', SET_ID)

// A diamond lattice inside a white border: the plain pattern most German
// packs carry on their backs. `width` and `height` are the faces' own.
function latticeBack({ width, height, radius, ink, paper, line }) {
  const inset = Math.round(width * 0.06)
  const panelW = width - inset * 2
  const panelH = height - inset * 2
  const step = panelW / 6
  const lines = []
  // Two families of diagonals, clipped to the panel.
  for (let k = -panelH; k <= panelW + panelH; k += step) {
    lines.push(`M${(inset + k).toFixed(2)} ${inset} l${panelH} ${panelH}`)
    lines.push(`M${(inset + k).toFixed(2)} ${inset} l${-panelH} ${panelH}`)
  }
  const cx = width / 2
  const cy = height / 2
  const ox = panelW * 0.26
  const oy = panelH * 0.2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<defs><clipPath id="panel"><rect x="${inset}" y="${inset}" width="${panelW}" height="${panelH}" rx="${radius / 2}"/></clipPath></defs>` +
    `<rect x="1.25" y="1.25" width="${width - 2.5}" height="${height - 2.5}" rx="${radius}" fill="${paper}" stroke="#000" stroke-width="2.5"/>` +
    `<rect x="${inset}" y="${inset}" width="${panelW}" height="${panelH}" rx="${radius / 2}" fill="${ink}"/>` +
    `<path clip-path="url(#panel)" d="${lines.join(' ')}" stroke="${line}" stroke-width="1.6" fill="none"/>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="${ox}" ry="${oy}" fill="${ink}" stroke="${paper}" stroke-width="3"/>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="${ox - 7}" ry="${oy - 7}" fill="none" stroke="${line}" stroke-width="1.6"/>` +
    `<path d="M${cx} ${cy - oy * 0.55} L${cx + ox * 0.45} ${cy} L${cx} ${cy + oy * 0.55} L${cx - ox * 0.45} ${cy} Z" fill="${paper}"/>` +
    `<path d="M${cx} ${cy - oy * 0.3} L${cx + ox * 0.24} ${cy} L${cx} ${cy + oy * 0.3} L${cx - ox * 0.24} ${cy} Z" fill="${ink}"/>` +
    `<rect x="${inset}" y="${inset}" width="${panelW}" height="${panelH}" rx="${radius / 2}" fill="none" stroke="${paper}" stroke-width="2"/>` +
    '</svg>\n'
}

const BACKS = {
  // mfrasca-skat faces are 158 x 246.
  german: latticeBack({ width: 158, height: 246, radius: 11, ink: '#1d4f7a', paper: '#fff', line: '#5d8fbf' }),
  // zzandro-brescia faces are 45 x 90 (mm), twice as tall as wide.
  italian: latticeBack({ width: 158, height: 316, radius: 11, ink: '#7a1d2a', paper: '#fff', line: '#bf5d6b' }),
  // fomin-atlas faces are 360 x 540.
  russian: latticeBack({ width: 158, height: 237, radius: 11, ink: '#1d6a3e', paper: '#fff', line: '#5dbf86' }),
}

fs.mkdirSync(OUT, { recursive: true })
const pieces = {}
for (const [key, svg] of Object.entries(BACKS)) {
  fs.writeFileSync(path.join(OUT, `${key}.svg`), svg)
  pieces[key] = `${key}.svg`
}

// The gallery entry, kept in step with what was drawn.
const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
const entry = {
  id: SET_ID,
  name: 'MCE Card Backs',
  family: 'playing-cards',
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
console.log(`${Object.keys(pieces).length} card back(s) in pieces/sets/${SET_ID}`)
