#!/usr/bin/env node
/**
 * Draws the mce-chess pieces that MCE never had, in the set's own style:
 * a standard Staunton outline, marked where the piece differs.
 *
 *   BerolinaPawn  a Pawn with markers on its two forward corners: it steps
 *                 diagonally forward and captures straight ahead (Flip Chess).
 *   Prince        the King without its cross: moves as a King, not royal
 *                 (Flip Chess, Metamachy).
 *   Urdabegini    a King inside a target reticle: a piece that steps towards a
 *                 target, which is the enemy King in Turkish Great Chess II.
 *
 * Chak (pychess.org/variants/chak):
 *   Shaman        a Bishop marked on its four corners and its top and bottom
 *                 edges: one step diagonally, or straight forward or back.
 *   Warrior       the Pawn with the same marks: the promoted Pawn moves as the
 *                 Shaman, and "the symbol used only differs slightly from the
 *                 pawn's".
 *   Quetzal       the Queen with a hurdle on each of its eight lines: it moves
 *                 and captures along them only by hopping a piece first.
 *   Offering      a stone on the altar: it neither moves nor captures.
 *   DivineKing    the King with a halo: the promoted King, which pychess also
 *                 draws as the King, slightly changed.
 *
 * Chennis (pychess.org/variants/chennis):
 *   Soldier       the Pawn marked on its top and side edges: "one space
 *                 forwards or one space sideways".
 *   Cannon        the Rook with a hurdle on each of its four lines: it moves as
 *                 the Rook and captures only by hopping a piece, as in Xiangqi.
 *
 * Mansindam (pychess.org/variants/mansindam), whose promoted pieces each gain
 * "the additional ability to move as a non-royal King": the piece marked with
 * the steps it did not have.
 *   Archer        the Bishop with the four orthogonal steps (BW).
 *   Tiger         the Rook with the four diagonal steps (RF).
 *   Rhino         the Archbishop (Bishop and Knight) with the orthogonal steps (BNW).
 *   Ship          the Chancellor (Rook and Knight) with the diagonal steps (RNF).
 *
 * Chaturaji (Murray, A History of Chess, 1913, pp. 68-75):
 *   Boat          a boat with a mast and two sails: the nauka, which "moves
 *                 aslant two squares at a time".
 *
 * Tamerlane (Murray, 1913, pp. 344-5):
 *   Taliah        the set's Elephant joined to its mirror image: the Tali'a
 *                 was "made like the Fil, but with two faces".
 *
 * Keys name the piece rather than spend a letter: the set's single letters are
 * all taken once mce-fairy-complete extends it. Regenerated, never edited.
 *
 * Usage: node scripts/gen-mce-chess-extras.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'mce-chess'
const OUT = path.join(ROOT, 'pieces', 'sets', SET_ID)

const PAWN = 'M 22,9 C 19.79,9 18,10.79 18,13 C 18,13.89 18.29,14.71 18.78,15.38 C 16.83,16.5 15.5,18.59 15.5,21 C 15.5,23.03 16.44,24.84 17.91,26.03 C 14.91,27.09 10.5,31.58 10.5,39.5 L 33.5,39.5 C 33.5,31.58 29.09,27.09 26.09,26.03 C 27.56,24.84 28.5,23.03 28.5,21 C 28.5,18.59 27.17,16.5 25.22,15.38 C 25.71,14.71 26,13.89 26,13 C 26,10.79 24.21,9 22,9 z'

// The King's body without its cross, as mce-chess's own wK/bK draw it.
function kingBody(black) {
  const line = black ? ' style="fill:none;stroke:#fff"' : ''
  return `<g style="fill:${black ? '#000' : '#fff'};stroke:#000;stroke-width:1.5;stroke-linejoin:round">` +
    '<path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25"/>' +
    '<path d="M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37"/>' +
    `<path d="M 12.5,30 C 18,27 27,27 32.5,30"${line}/>` +
    `<path d="M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5"${line}/>` +
    `<path d="M 12.5,37 C 18,34 27,34 32.5,37"${line}/>` +
    '</g>'
}

// The King's cross: black on the white King, white on the black one, as wK
// and bK draw it, and black on either inside the reticle's light disc.
function kingCross(black, onLight = false) {
  const stroke = black && !onLight ? '#fff' : '#000'
  return `<g style="fill:none;stroke:${stroke};stroke-width:1.5;stroke-linejoin:miter">` +
    '<path d="M 22.5,11.63 L 22.5,6"/><path d="M 20,8 L 25,8"/></g>'
}

// The inside of one of the set's own pieces, to build a marked piece on.
function glyph(key) {
  const text = fs.readFileSync(path.join(OUT, `${key}.svg`), 'utf8')
  return text.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
}

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">${body}</svg>\n`

// Corner markers in the style of the set's Fers: a small triangle per corner
// the piece's step points to.
function corners(which, black) {
  const pts = {
    tl: '2,2 2,9 9,2', tr: '43,2 43,9 36,2',
    bl: '2,43 2,36 9,43', br: '43,43 43,36 36,43',
  }
  const fill = black ? '#fff' : '#000'
  return which.map(c => `<polygon points="${pts[c]}" style="fill:${fill};stroke:#000;stroke-width:0.5"/>`).join('')
}

// Markers at the middle of an edge, for orthogonal steps.
function edges(which, black) {
  const pts = { t: '19,2 26,2 22.5,6.5', b: '19,43 26,43 22.5,38.5', l: '2,19 2,26 6.5,22.5', r: '43,19 43,26 38.5,22.5' }
  const fill = black ? '#fff' : '#000'
  return which.map(c => `<polygon points="${pts[c]}" style="fill:${fill};stroke:#000;stroke-width:0.5"/>`).join('')
}

const small = (key) => `<g transform="translate(8,8) scale(0.65)">${glyph(key)}</g>`
const FVW = (black) => corners(['tl', 'tr', 'bl', 'br'], black) + edges(['t', 'b'], black)

function shaman(black) {
  return svg(small(black ? 'bB' : 'wB') + FVW(black))
}

function warrior(black) {
  return svg(small(black ? 'bP' : 'wP') + FVW(black))
}

// A small hurdle on each of the eight lines, just inside the edge.
function quetzal(black) {
  const at = [[22.5, 3.5], [22.5, 41.5], [3.5, 22.5], [41.5, 22.5], [4.5, 4.5], [40.5, 4.5], [4.5, 40.5], [40.5, 40.5]]
  const fill = black ? '#000' : '#fff'
  const hurdles = at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" style="fill:${fill};stroke:#000;stroke-width:1"/>`).join('')
  return svg(small(black ? 'bQ' : 'wQ') + hurdles)
}

function soldier(black) {
  return svg(small(black ? 'bP' : 'wP') + edges(['t', 'l', 'r'], black))
}

function cannon(black) {
  const at = [[22.5, 3.5], [22.5, 41.5], [3.5, 22.5], [41.5, 22.5]]
  const fill = black ? '#000' : '#fff'
  const hurdles = at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" style="fill:${fill};stroke:#000;stroke-width:1"/>`).join('')
  return svg(small(black ? 'bR' : 'wR') + hurdles)
}

const ALL_EDGES = ['t', 'b', 'l', 'r']
const ALL_CORNERS = ['tl', 'tr', 'bl', 'br']
const archer = (black) => svg(small(black ? 'bB' : 'wB') + edges(ALL_EDGES, black))
const tiger = (black) => svg(small(black ? 'bR' : 'wR') + corners(ALL_CORNERS, black))
const rhino = (black) => svg(small(black ? 'bA' : 'wA') + edges(ALL_EDGES, black))
const ship = (black) => svg(small(black ? 'bC' : 'wC') + corners(ALL_CORNERS, black))

// A hull on the water line, a mast, a mainsail and a jib, stroked as the set's
// other men are.
function boat(black) {
  const fill = black ? '#000' : '#fff'
  const line = black ? '#fff' : '#000'
  return svg(
    `<g style="fill:${fill};stroke:#000;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round">` +
    '<path d="M 22.5,7 L 22.5,31"/>' +
    '<path d="M 24,9 L 36.5,29 L 24,29 Z"/>' +
    '<path d="M 21,13 L 11,29 L 21,29 Z"/>' +
    '<path d="M 5.5,31 L 39.5,31 L 34,39.5 L 11,39.5 Z"/>' +
    `<path d="M 9,35 L 36,35" style="fill:none;stroke:${line};stroke-width:1"/>` +
    '</g>',
  )
}

// Two of the set's Elephants back to back, one facing each way. Each is
// drawn behind the other's back, so they read as one piece with two heads.
function taliah(black) {
  const elephant = glyph(black ? 'bE' : 'wE')
  const s = 0.68
  const head = (x) => `<g transform="translate(${x},${(45 - 45 * s) / 2 + 2}) scale(${s})">${elephant}</g>`
  return svg(
    `<g transform="translate(45,0) scale(-1,1)">${head(-1)}</g>` +
    head(-1),
  )
}

function offering(black) {
  const fill = black ? '#000' : '#fff'
  const line = black ? '#fff' : '#000'
  return svg(
    `<circle cx="22.5" cy="22.5" r="14" style="fill:${fill};stroke:#000;stroke-width:1.5"/>` +
    `<circle cx="22.5" cy="22.5" r="8" style="fill:none;stroke:${line};stroke-width:1.5"/>` +
    `<circle cx="22.5" cy="22.5" r="2.5" style="fill:${line};stroke:none"/>`,
  )
}

// The King under a halo ring round its cross.
function divineKing(black) {
  const halo = '<ellipse cx="22.5" cy="7.5" rx="6.5" ry="2.2" style="fill:none;stroke:#000;stroke-width:1.2"/>'
  return svg(`<g transform="translate(0,2)">${kingBody(black)}${kingCross(black)}</g>${halo}`)
}

// Anti-King Chess (chessvariants.com/diffobjective.dir/anti-king-chess.html):
// "an Anti-King (represented by the upside-down Kings in the graphic below)".
const antiKing = (black) => svg(`<g transform="rotate(180 22.5 22.5)">${glyph(black ? 'bK' : 'wK')}</g>`)

function berolinaPawn(black) {
  return svg(
    `<g transform="translate(8,8) scale(0.65)"><path d="${PAWN}" style="fill:${black ? '#000' : '#fff'};stroke:#000;stroke-width:1.5;stroke-linecap:round"/></g>` +
    corners(['tl', 'tr'], black),
  )
}

function prince(black) {
  return svg(kingBody(black))
}

// A target reticle round a crowned King, scaled to sit inside the ring.
function urdabegini(black) {
  const ring = 'fill:none;stroke:#000;stroke-width:1.5'
  const ticks = [[22.5, 1, 22.5, 9], [22.5, 36, 22.5, 44], [1, 22.5, 9, 22.5], [36, 22.5, 44, 22.5]]
    .map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" style="stroke:#000;stroke-width:1.5"/>`)
    .join('')
  const s = 0.56
  const tx = 22.5 - 22.5 * s
  const ty = 22.5 - 23 * s
  return svg(
    `<circle cx="22.5" cy="22.5" r="19" style="${ring}"/>` +
    `<circle cx="22.5" cy="22.5" r="15.5" style="fill:${black ? '#ddd' : '#fff'};stroke:#000;stroke-width:0.75"/>` +
    ticks +
    `<g transform="translate(${tx.toFixed(3)},${ty.toFixed(3)}) scale(${s})">${kingBody(black)}${kingCross(black, true)}</g>`,
  )
}

const DRAWN = {
  BerolinaPawn: { draw: berolinaPawn, depicts: 'berolina' },
  Prince: { draw: prince, depicts: 'prince' },
  Urdabegini: { draw: urdabegini, depicts: 'urdabegini' },
  Shaman: { draw: shaman, depicts: 'shaman' },
  Warrior: { draw: warrior, depicts: 'warrior' },
  Quetzal: { draw: quetzal, depicts: 'quetzal' },
  Offering: { draw: offering, depicts: 'offering' },
  DivineKing: { draw: divineKing, depicts: 'divineKing' },
  Soldier: { draw: soldier, depicts: 'soldier' },
  Cannon: { draw: cannon, depicts: 'cannon' },
  AntiKing: { draw: antiKing, depicts: 'antiking' },
  Archer: { draw: archer, depicts: 'archer' },
  Tiger: { draw: tiger, depicts: 'tiger' },
  Rhino: { draw: rhino, depicts: 'rhino' },
  Ship: { draw: ship, depicts: 'ship' },
  Boat: { draw: boat, depicts: 'boat' },
  Taliah: { draw: taliah, depicts: 'taliah' },
}

const added = {}
for (const [name, { draw }] of Object.entries(DRAWN)) {
  for (const [prefix, black] of [['w', false], ['b', true]]) {
    const key = `${prefix}${name}`
    fs.writeFileSync(path.join(OUT, `${key}.svg`), draw(black))
    added[key] = `${key}.svg`
  }
}

// The set's manifest and its gallery entry both list the pieces; keep both in
// step with what was drawn, and say what each new image depicts.
function merge(entry) {
  entry.pieces = { ...entry.pieces, ...added }
  entry.pieces = Object.fromEntries(Object.entries(entry.pieces).sort(([a], [b]) => a.localeCompare(b)))
  entry.depicts = { ...(entry.depicts || {}) }
  for (const [name, { depicts }] of Object.entries(DRAWN)) entry.depicts[name] = depicts
  return entry
}

const MANIFEST = path.join(OUT, 'manifest.json')
fs.writeFileSync(MANIFEST, JSON.stringify(merge(JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))), null, 2) + '\n')

const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
const at = index.findIndex(s => s.id === SET_ID)
if (at < 0) throw new Error(`${SET_ID} is not in the gallery index`)
index[at] = merge(index[at])
fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
console.log(`${Object.keys(added).length} pieces drawn into pieces/sets/${SET_ID}`)
