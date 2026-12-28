#!/usr/bin/env node
/**
 * Draws our own lettered pieces: a disc with the piece's name in two letters,
 * for fairy pieces no set has artwork for (engine#259).
 *
 * Before these existed, such a piece took the image its letter keyed in the
 * chess set: Grande Acedrex's Crocodile (C) stood on the board as a
 * Chancellor, Courier's Mann (M) as an Amazon. A disc that names the piece is
 * plainer than a picture of it, and it never shows a reader a different piece.
 *
 * Each piece says what it shows (`depicts`), so the board check can tell the
 * image belongs to the piece. Add a piece here and rerun to draw it.
 *
 * Usage: node scripts/gen-lettered-set.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'mce-lettered'
const OUT = path.join(ROOT, 'pieces', 'sets', SET_ID)

// Key, the letters on the disc, and the piece names the image shows.
const PIECES = [
  { key: 'Mann', letters: 'Mn', shows: ['mann'] },
  { key: 'Crocodile', letters: 'Cr', shows: ['crocodile'] },
  { key: 'Champion', letters: 'Ch', shows: ['champion'] },
  { key: 'Centurion', letters: 'Ce', shows: ['centurion'] },
  { key: 'Coordinator', letters: 'Co', shows: ['coordinator'] },
  // Empire Chess's Cardinal moves as a Queen and captures as a Bishop, and
  // Khan's Chess's Archer moves as a Knight and captures as a Bishop: each
  // shares its name with a different piece that has art of its own.
  { key: 'QueenCardinal', letters: 'Ca', shows: ['cardinal'] },
  { key: 'KnightArcher', letters: 'Ar', shows: ['archer'] },
  // Wolf Chess (von Wilpert, 1943). Its Elephant moves as a Queen and a
  // Nightrider, and the name already belongs to Shatranj's alfil, so the disc
  // names no piece and Wolf Chess points at it with a fenMap.
  { key: 'Nightrider', letters: 'Nr', shows: ['nightrider'] },
  { key: 'Sergeant', letters: 'Sg', shows: ['sergeant'] },
  { key: 'QueenNightrider', letters: 'El', shows: [] },
]

const SIDES = {
  w: { fill: '#ffffff', ink: '#000000' },
  b: { fill: '#000000', ink: '#ffffff' },
}

// The disc, its inner ring and the letters, as elements of one 45-unit square.
const discParts = (letters, { fill, ink }) => [
  ['circle', { cx: 22.5, cy: 22.5, r: 18, fill, stroke: '#000000', 'stroke-width': 1.5 }],
  ['circle', { cx: 22.5, cy: 22.5, r: 14.5, fill: 'none', stroke: ink, 'stroke-width': 0.75 }],
  ['text', { x: 22.5, y: 23, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-family': 'Helvetica, Arial, sans-serif', 'font-size': 13, 'font-weight': 'bold', fill: ink }, letters],
]

function toSvg(parts) {
  const element = ([tag, attrs, text]) => {
    const written = Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')
    return text === undefined ? `<${tag} ${written}/>` : `<${tag} ${written}>${text}</${tag}>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="45" height="45">${parts.map(element).join('')}</svg>\n`
}

fs.mkdirSync(OUT, { recursive: true })
const pieces = {}
const depicts = {}
for (const { key, letters, shows } of PIECES) {
  for (const [side, colours] of Object.entries(SIDES)) {
    fs.writeFileSync(path.join(OUT, `${side}${key}.svg`), toSvg(discParts(letters, colours)))
    pieces[`${side}${key}`] = `${side}${key}.svg`
  }
  if (shows.length) depicts[key] = shows.length === 1 ? shows[0] : shows
}

const entry = {
  id: SET_ID,
  name: 'MCE Lettered',
  family: 'chess',
  author: 'Mark Smalley',
  license: 'MIT',
  licenseUrl: 'https://opensource.org/licenses/MIT',
  source: 'https://github.com/Moddable-Games/moddable-engine',
  format: 'svg',
  playable: false,
  recolorable: false,
  depicts,
  pieces,
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(entry, null, 2) + '\n')
fs.writeFileSync(path.join(OUT, 'LICENSE'), 'MIT\nSource: https://github.com/Moddable-Games/moddable-engine\nAuthor: Mark Smalley\nLicense: MIT License\nhttps://opensource.org/licenses/MIT\n')

// The gallery entry, kept in step with what was drawn.
const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
const at = index.findIndex(s => s.id === SET_ID)
if (at >= 0) index[at] = entry
else index.push(entry)
fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
console.log(`${Object.keys(pieces).length} pieces in pieces/sets/${SET_ID}`)
