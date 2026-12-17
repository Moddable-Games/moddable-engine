#!/usr/bin/env node
/**
 * Draws our own 78-card French-suited tarot (engine#238): 21 trumps, the
 * Excuse, four suits of ace to 10 with jack, cavalier, queen and king, and a
 * back to match.
 *
 * Original artwork, approved for the engine and the rules on 2026-12-17. Every
 * card is drawn here in one frame (2.5 x 3.5 in, viewBox -120 -168 240 336,
 * black line, red / gold / royal blue). A cavalier added to another set's suits
 * would not match them, so the suits are ours too: a card added to an existing
 * set must look exactly like that set, and where it cannot, a whole matching
 * set is drawn and used only where the new card is needed. The 52-card games
 * keep letele.
 *
 * Trumps carry a seed-to-world run of emblems, double-ended, with Arabic corner
 * indices; the Excuse is a jester's cap. Pips use letele's CC0 suit outlines in
 * our own layout; the four courts share one figure. Königrufen's 54-card pack
 * is this pack with the red 5 to 10 and the black ace to 6 left out (the deck,
 * packages/component-deck/src/decks/tarot-78.js, strips it).
 *
 * The drawing is a port of the reference generator approved with the set, and
 * writes the same files byte for byte.
 *
 * Usage: node scripts/gen-tarot-set.mjs
 * Writes pieces/sets/mce-tarot/ and its pieces/gallery-index.json entry.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'mce-tarot'
const OUT = path.join(ROOT, 'pieces', 'sets', SET_ID)

const RED = '#d0201d'
const GOLD = '#f7c544'
const BLUE = '#4444ee'
const INK = '#111'
const SKY = '#e9eefc'
const PAPER = '#fffdf6'

// letele's own suit symbols (viewBox -600 -600 1200 1200)
const SUITS = {
  S: ['M0 -500C100 -250 355 -100 355 185A150 150 0 0 1 55 185A10 10 0 0 0 35 185C35 385 85 400 130 500L-130 500C-85 400 -35 385 -35 185A10 10 0 0 0 -55 185A150 150 0 0 1 -355 185C-355 -100 -100 -250 0 -500Z', 'black'],
  C: ['M30 150C35 385 85 400 130 500L-130 500C-85 400 -35 385 -30 150A10 10 0 0 0 -50 150A210 210 0 1 1 -124 -51A10 10 0 0 0 -110 -65A230 230 0 1 1 110 -65A10 10 0 0 0 124 -51A210 210 0 1 1 50 150A10 10 0 0 0 30 150Z', 'black'],
  D: ['M-400 0C-350 0 0 -450 0 -500C0 -450 350 0 400 0C350 0 0 450 0 500C0 450 -350 0 -400 0Z', 'red'],
  H: ['M0 -300C0 -400 100 -500 200 -500C300 -500 400 -400 400 -250C400 0 0 400 0 500C0 400 -400 0 -400 -250C-400 -400 -300 -500 -200 -500C-100 -500 0 -400 -0 -300Z', 'red'],
}

// Python's fixed-point formatting, which keeps the sign of a negative zero
// ("-0.0") where JavaScript's toFixed drops it.
function fixed(n, digits) {
  const text = n.toFixed(digits)
  return (n < 0 || Object.is(n, -0)) && !text.startsWith('-') ? `-${text}` : text
}

// A suit symbol centred on (x, y), size units across.
function pip(suit, x, y, size) {
  const [d, fill] = SUITS[suit]
  const s = size / 1000
  return `<path d="${d}" fill="${fill}" transform="translate(${x} ${y}) scale(${s})"/>`
}

function star(rOut, rIn, points = 5, fill = GOLD) {
  const pts = []
  for (let k = 0; k < points * 2; k++) {
    const r = k % 2 === 0 ? rOut : rIn
    const a = Math.PI * k / points - Math.PI / 2
    pts.push(`${fixed(r * Math.cos(a), 1)},${fixed(r * Math.sin(a), 1)}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`
}

const L = `stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`

function rays(n, r1, r2, colour = GOLD, w = 4) {
  let out = ''
  for (let k = 0; k < n; k++) {
    const a = 2 * Math.PI * k / n
    out += `<path d="M${fixed(r1 * Math.cos(a), 1)} ${fixed(r1 * Math.sin(a), 1)} L${fixed(r2 * Math.cos(a), 1)} ${fixed(r2 * Math.sin(a), 1)}" stroke="${colour}" stroke-width="${w}" stroke-linecap="round"/>`
  }
  return out
}

function snow() {
  let out = ''
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI * k / 3) * 180 / Math.PI
    out += `<g transform="rotate(${fixed(a, 0)})"><path d="M0 0 V-36 M0 -24 L-8 -32 M0 -24 L8 -32 M0 -12 L-7 -19 M0 -12 L7 -19" fill="none" stroke="${BLUE}" stroke-width="3.2" stroke-linecap="round"/></g>`
  }
  return out
}

const range = (n) => [...Array(n).keys()]

// Emblems, each drawn about a centre (0, 0) within roughly +-42
const EMBLEMS = {
  1: ['Seed', `<ellipse rx="15" ry="24" fill="${GOLD}" ${L} transform="rotate(-25)"/><path d="M-4 -18 Q4 0 -2 18" fill="none" ${L}/>`],
  2: ['Sprout', `<path d="M0 34 V-6" fill="none" ${L}/><path d="M0 4 Q-30 -2 -32 -26 Q-6 -24 0 4Z" fill="#6cbf4a" ${L}/><path d="M0 -6 Q26 -14 30 -38 Q4 -36 0 -6Z" fill="#6cbf4a" ${L}/><path d="M-26 34 H26" fill="none" ${L}/>`],
  3: ['Leaf', `<path d="M-30 32 Q-38 -20 30 -36 Q34 20 -30 32Z" fill="#6cbf4a" ${L}/><path d="M-30 32 L22 -26 M-10 10 L-2 -10 M2 -4 L14 -8 M-18 20 L-20 6" fill="none" ${L}/>`],
  4: ['Flower', [[0, -20], [19, -6], [12, 16], [-12, 16], [-19, -6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="${RED}" ${L}/>`).join('') + `<circle r="10" fill="${GOLD}" ${L}/>`],
  5: ['Tree', `<rect x="-6" y="4" width="12" height="32" fill="#9a6232" ${L}/><circle cy="-12" r="28" fill="#6cbf4a" ${L}/><circle cx="-10" cy="-18" r="4" fill="${RED}"/><circle cx="12" cy="-6" r="4" fill="${RED}"/><circle cx="4" cy="-28" r="4" fill="${RED}"/>`],
  6: ['Bird', `<path d="M-26 0 L-46 -14 L-42 6 Z" fill="${BLUE}" ${L}/><ellipse cx="0" cy="4" rx="30" ry="16" fill="${BLUE}" ${L}/><circle cx="26" cy="-10" r="12" fill="${BLUE}" ${L}/><polygon points="36,-14 50,-9 36,-5" fill="${GOLD}" ${L}/><circle cx="29" cy="-13" r="2.6" fill="white"/><path d="M-14 -2 Q2 -24 16 -2 Q2 8 -14 -2Z" fill="${SKY}" ${L}/><path d="M-6 20 V30 M6 20 V30" ${L}/>`],
  7: ['Fish', `<path d="M-30 0 Q0 -26 28 0 Q0 26 -30 0Z" fill="${GOLD}" ${L}/><path d="M-30 0 L-44 -16 L-42 0 L-44 16 Z" fill="${RED}" ${L}/><circle cx="14" cy="-4" r="3" fill="${INK}"/><path d="M-6 -10 Q0 0 -6 10" fill="none" ${L}/>`],
  8: ['Wave', [-18, 0, 18].map(y => `<path d="M-40 ${y} Q-30 ${y - 12} -20 ${y} T0 ${y} T20 ${y} T40 ${y}" fill="none" stroke="${BLUE}" stroke-width="6" stroke-linecap="round"/>`).join('')],
  9: ['Mountain', `<path d="M-42 30 L-10 -30 L8 2 L20 -14 L42 30Z" fill="#8a8fa8" ${L}/><path d="M-10 -30 L-20 -11 L-12 -15 L-4 -9 L0 -13Z" fill="white" ${L}/>`],
  10: ['Cloud', `<path d="M-30 16 A14 14 0 0 1 -26 -10 A18 18 0 0 1 4 -22 A16 16 0 0 1 32 -6 A12 12 0 0 1 30 16 Z" fill="white" ${L}/>`],
  11: ['Rain', `<path d="M-30 4 A12 12 0 0 1 -26 -18 A16 16 0 0 1 2 -28 A14 14 0 0 1 28 -14 A10 10 0 0 1 28 4 Z" fill="#c9d3ea" ${L}/>` + [-18, -4, 10, 24].map(x => `<path d="M${x} 14 L${x - 6} 32" stroke="${BLUE}" stroke-width="4" stroke-linecap="round"/>`).join('')],
  12: ['Lightning', `<polygon points="6,-40 -20,4 -2,4 -10,40 22,-8 4,-8 14,-40" fill="${GOLD}" ${L}/>`],
  13: ['Snowflake', snow()],
  14: ['Crescent', `<path d="M6 -34 A34 34 0 0 0 6 34 A18 34 0 0 1 6 -34Z" fill="${GOLD}" ${L}/>`],
  15: ['Half moon', `<path d="M0 -34 A34 34 0 0 1 0 34 Z" fill="${GOLD}" ${L}/><path d="M0 -34 A34 34 0 0 0 0 34" fill="none" stroke="${INK}" stroke-width="2.2" stroke-dasharray="4 4"/>`],
  16: ['Full moon', `<circle r="34" fill="${GOLD}" ${L}/><circle cx="-10" cy="-8" r="7" fill="#e0ad2f"/><circle cx="12" cy="10" r="5" fill="#e0ad2f"/><circle cx="8" cy="-16" r="3.5" fill="#e0ad2f"/>`],
  17: ['Star', star(38, 15)],
  18: ['Comet', `<path d="M14 -14 Q-10 6 -40 34 Q-6 4 6 -24 Z" fill="#c9d3ea" ${L}/><g transform="translate(18 -18)">${star(16, 7)}</g>`],
  19: ['Sun', rays(12, 26, 40) + `<circle r="22" fill="${GOLD}" ${L}/><circle cx="-7" cy="-4" r="2.5" fill="${INK}"/><circle cx="7" cy="-4" r="2.5" fill="${INK}"/><path d="M-8 7 Q0 13 8 7" fill="none" ${L}/>`],
  20: ['Eclipse', rays(16, 30, 42, RED, 3) + `<circle r="27" fill="${GOLD}" ${L}/><circle cx="5" r="25" fill="${INK}"/>`],
  21: ['World', `<circle r="34" fill="#7fb6f0" ${L}/><path d="M-14 -24 Q-4 -18 -8 -8 Q-20 -2 -16 10 Q-6 14 -10 26 M10 -28 Q22 -18 14 -6 Q26 2 24 14" fill="none" stroke="#3f8f3a" stroke-width="5" stroke-linecap="round"/><ellipse rx="34" ry="11" fill="none" ${L}/><ellipse rx="12" ry="34" fill="none" ${L}/>`],
}

const CARD = '<rect width="239" height="335" x="-119.5" y="-167.5" rx="12" ry="12" fill="white" stroke="black"/>'
const FRAME = `<rect x="-88" y="-136" width="176" height="272" fill="${PAPER}" stroke="${BLUE}" stroke-width="1.5"/>`

function svg(face, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="card" face="${face}" height="3.5in" width="2.5in" ` +
    `preserveAspectRatio="none" viewBox="-120 -168 240 336">${CARD}${FRAME}${body}</svg>\n`
}

// Corner index, top-left and (turned) bottom-right, as letele places its own.
function index(label, colour = INK, suit = null) {
  let one = `<text x="-104" y="-132" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="25" font-weight="bold" fill="${colour}">${label}</text>`
  if (suit) one += pip(suit, -104, -110, 22)
  return one + `<g transform="rotate(180)">${one}</g>`
}

function roman(n) {
  let out = ''
  for (const [v, s] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) {
    while (n >= v) { out += s; n -= v }
  }
  return out
}

// One end of a double-ended card: the top half; the bottom is the same turned.
function half(content, bottom = -14) {
  const top = `<rect x="-86" y="-134" width="172" height="${134 + bottom}" fill="${SKY}"/>${content}`
  return top + `<g transform="rotate(180)">${top}</g>`
}

function trump(n) {
  const art = EMBLEMS[n][1]
  const body = half(`<g transform="translate(0 -74) scale(1.38)">${art}</g>`)
  const band = `<rect x="-88" y="-14" width="176" height="28" fill="${RED}"/>` +
    `<text y="7.5" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="white" letter-spacing="2">${roman(n)}</text>`
  return svg(`T${n}`, body + band + index(String(n)))
}

function excuse() {
  const cap = `<path d="M-36 30 Q-34 -6 -40 -30 Q-14 -10 0 -38 Q14 -10 40 -30 Q34 -6 36 30 Z" fill="${RED}" ${L}/>` +
    `<path d="M0 -38 Q6 -6 0 30" fill="none" ${L}/><path d="M-40 -30 Q-20 0 -36 30 M40 -30 Q20 0 36 30" fill="none" stroke="${GOLD}" stroke-width="4"/>` +
    `<rect x="-40" y="26" width="80" height="12" rx="3" fill="${GOLD}" ${L}/>` +
    [[-40, -32], [0, -40], [40, -32]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${GOLD}" ${L}/>`).join('')
  const body = half(`<g transform="translate(0 -74) scale(1.38)">${cap}</g>`)
  const band = `<rect x="-88" y="-14" width="176" height="28" fill="${BLUE}"/>` +
    `<g transform="translate(0 0)">${star(9, 4, 5, GOLD)}</g>`
  const corner = `<g transform="translate(-104 -140)">${star(10, 4.2)}</g>`
  return svg('EX', body + band + corner + `<g transform="rotate(180)">${corner}</g>`)
}

function cavalier(suit) {
  const colour = 'HD'.includes(suit) ? RED : BLUE
  const horse = `<path d="M-6 44 L-8 12 Q-12 -10 2 -26 L-2 -42 L10 -32 Q30 -40 44 -18 L58 2 Q62 12 52 16 L36 12 Q26 14 22 24 L26 44 Z" fill="white" ${L}/>` +
    `<path d="M-2 -40 Q-16 -20 -12 0 Q-16 20 -8 42" fill="none" stroke="${GOLD}" stroke-width="7" stroke-linecap="round"/>` +
    `<circle cx="30" cy="-16" r="3" fill="${INK}"/><circle cx="52" cy="6" r="2" fill="${INK}"/>` +
    `<path d="M14 -30 Q40 -10 52 0" fill="none" stroke="${colour}" stroke-width="3"/>`
  const rider = `<path d="M-58 44 L-50 -6 L-30 -6 L-24 44 Z" fill="${colour}" ${L}/>` +
    `<circle cx="-40" cy="-18" r="11" fill="#f3d9b5" ${L}/>` +
    `<path d="M-52 -22 Q-40 -40 -28 -22 Z" fill="${GOLD}" ${L}/><path d="M-40 -34 Q-28 -48 -18 -40" fill="none" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M-62 30 L30 -56" stroke="#9a6232" stroke-width="4" stroke-linecap="round"/><polygon points="30,-56 20,-46 34,-48" fill="${GOLD}" ${L}/>` +
    `<path d="M-72 4 Q-72 30 -58 38 Q-44 30 -44 4 Z" fill="white" ${L}/>` + pip(suit, -58, 18, 20)
  const body = half(`<g transform="translate(8 -58) scale(0.95)">${horse}${rider}</g>`, -2)
  return svg(`C${suit}`, body + `<rect x="-88" y="-2" width="176" height="4" fill="${colour}"/>` + index('C', 'HD'.includes(suit) ? RED : INK, suit))
}

// ---- Our own suit cards: ace to 10 and four courts, so the Cavalier is never the odd one out ----

const FLESH = '#f3d9b5'
const WOOD = '#9a6232'
const HAIR = '#9a6232'

const grid = (ys) => ys.flatMap(y => [-46, 46].map(x => [x, y]))
const PIP_LAYOUTS = {
  2: [[0, -92], [0, 92]],
  3: [[0, -92], [0, 0], [0, 92]],
  4: [[-46, -92], [46, -92], [-46, 92], [46, 92]],
  5: [[-46, -92], [46, -92], [0, 0], [-46, 92], [46, 92]],
  6: grid([-92, 0, 92]),
  7: [...grid([-92, 0, 92]), [0, -46]],
  8: [...grid([-92, 0, 92]), [0, -46], [0, 46]],
  9: [...grid([-92, -31, 31, 92]), [0, 0]],
  10: [...grid([-92, -31, 31, 92]), [0, -62], [0, 62]],
}

const suitColour = (suit) => 'HD'.includes(suit) ? RED : BLUE
const indexColour = (suit) => 'HD'.includes(suit) ? RED : INK

function pipCard(suit, n) {
  let body = ''
  for (const [x, y] of PIP_LAYOUTS[n]) {
    const p = pip(suit, x, y, 40)
    body += y > 0 ? `<g transform="rotate(180 ${x} ${y})">${p}</g>` : p
  }
  return svg(`${n}${suit}`, body + index(String(n), indexColour(suit), suit))
}

function ace(suit) {
  const ring = `<circle r="62" fill="${SKY}" stroke="${suitColour(suit)}" stroke-width="3"/>` +
    `<circle r="70" fill="none" stroke="${GOLD}" stroke-width="5"/>`
  return svg(`1${suit}`, ring + pip(suit, 0, 0, 84) + index('A', indexColour(suit), suit))
}

// A half-length court figure in the Cavalier's style, drawn in the top half of the card.
function figure(suit, kind) {
  const c = suitColour(suit)
  let behind = ''
  let headExtra = ''
  let hand = ''
  if (kind === 'Q') {
    behind = `<path d="M-17 -88 Q-22 -60 -26 -46 L26 -46 Q22 -60 17 -88 Z" fill="${HAIR}" ${L}/>`
    headExtra = `<path d="M-13 -97 L-13 -106 L-6 -100 L0 -109 L6 -100 L13 -106 L13 -97 Z" fill="${GOLD}" ${L}/>` +
      `<circle cy="-104" r="2.6" fill="${RED}"/>`
    hand = `<path d="M34 -24 L44 -78" stroke="#3f8f3a" stroke-width="3" stroke-linecap="round"/>` +
      [[0, -7], [7, 0], [0, 7], [-7, 0]].map(([dx, dy]) => `<circle cx="${44 + dx}" cy="${-82 + dy}" r="6" fill="${RED}" ${L}/>`).join('') +
      `<circle cx="44" cy="-82" r="4.5" fill="${GOLD}" ${L}/>`
  } else if (kind === 'K') {
    headExtra = `<path d="M-11 -82 Q0 -56 11 -82 Q0 -74 -11 -82 Z" fill="white" ${L}/>` +
      `<path d="M-15 -98 L-15 -114 L-7 -105 L0 -118 L7 -105 L15 -114 L15 -98 Z" fill="${GOLD}" ${L}/>` +
      `<circle cy="-108" r="3" fill="${RED}"/>`
    hand = `<path d="M34 -22 L48 -104" stroke="${GOLD}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M34 -22 L48 -104" stroke="${INK}" stroke-width="1" stroke-linecap="round" fill="none"/>` +
      `<circle cx="48.5" cy="-108" r="8" fill="${GOLD}" ${L}/><path d="M48.5 -116 V-122 M45 -119 H52" ${L}/>`
  } else {
    headExtra = `<path d="M-15 -94 Q0 -114 15 -94 Z" fill="${GOLD}" ${L}/>` +
      `<path d="M-2 -106 Q12 -124 24 -114" fill="none" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>`
    hand = `<path d="M36 -16 L42 -116" stroke="${WOOD}" stroke-width="4" stroke-linecap="round"/>` +
      `<path d="M42 -116 L46 -126 L49 -114 Z" fill="${GOLD}" ${L}/>` +
      `<path d="M41 -104 Q58 -108 56 -92 Q48 -96 41 -94 Z" fill="${GOLD}" ${L}/>`
  }
  const robe = `<path d="M-37 -2 L-28 -62 Q0 -74 28 -62 L37 -2 Z" fill="${c}" ${L}/>` +
    `<path d="M-30 -48 Q0 -40 30 -48" fill="none" stroke="${GOLD}" stroke-width="5"/>` +
    `<path d="M0 -70 V-2" fill="none" stroke="${GOLD}" stroke-width="3"/>`
  const head = `<circle cy="-86" r="13" fill="${FLESH}" ${L}/><circle cx="-4.5" cy="-88" r="1.6" fill="${INK}"/><circle cx="4.5" cy="-88" r="1.6" fill="${INK}"/>`
  const shield = `<path d="M-62 -66 Q-62 -38 -48 -28 Q-34 -38 -34 -66 Z" fill="white" ${L}/>` + pip(suit, -48, -50, 20)
  return behind + robe + hand + head + headExtra + shield
}

function court(suit, kind) {
  const body = half(figure(suit, kind), -2)
  const band = `<rect x="-88" y="-2" width="176" height="4" fill="${suitColour(suit)}"/>`
  return svg(`${kind}${suit}`, body + band + index(kind, indexColour(suit), suit))
}

// The back: the faces' frame and palette, a gold lattice of small stars on
// royal blue, and the Excuse's star in a medallion. Symmetric, so a held card
// shows nothing of which way up it is.
function back() {
  let lattice = ''
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 6; col++) {
      const x = -70 + col * 28 + (row % 2) * 14
      const y = -120 + row * 30
      if (x > 80) continue
      lattice += `<g transform="translate(${x} ${y})">${star(5, 2.2, 4, GOLD)}</g>`
    }
  }
  const panel = `<rect x="-88" y="-136" width="176" height="272" fill="${BLUE}" stroke="${GOLD}" stroke-width="3"/>` +
    `<rect x="-80" y="-128" width="160" height="256" fill="none" stroke="${GOLD}" stroke-width="1.2"/>`
  const medallion = `<ellipse rx="44" ry="58" fill="${BLUE}" stroke="${GOLD}" stroke-width="4"/>` +
    `<ellipse rx="36" ry="50" fill="${PAPER}" stroke="${RED}" stroke-width="2"/>` +
    star(24, 10, 5, GOLD)
  return `<svg xmlns="http://www.w3.org/2000/svg" class="card" face="back" height="3.5in" width="2.5in" ` +
    `preserveAspectRatio="none" viewBox="-120 -168 240 336">${CARD}${panel}${lattice}${medallion}</svg>\n`
}

// Every card, by the gallery key it is filed under.
function cards() {
  const out = {}
  for (let n = 1; n <= 21; n++) out[`T-${n}`] = trump(n)
  out['T-EX'] = excuse()
  for (const s of 'SHDC') {
    out[`${s}-A`] = ace(s)
    for (let n = 2; n <= 10; n++) out[`${s}-${n}`] = pipCard(s, n)
    out[`${s}-J`] = court(s, 'J')
    out[`${s}-C`] = cavalier(s)
    out[`${s}-Q`] = court(s, 'Q')
    out[`${s}-K`] = court(s, 'K')
  }
  out.back = back()
  return out
}

// `--out <folder>` writes the cards there and leaves the gallery alone (the
// check against the reference drawing uses it).
const outArg = process.argv.indexOf('--out')
const outDir = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : OUT
fs.mkdirSync(outDir, { recursive: true })
const pieces = {}
for (const [key, text] of Object.entries(cards())) {
  fs.writeFileSync(path.join(outDir, `${key}.svg`), text)
  pieces[key] = `${key}.svg`
}

if (outArg < 0) {
  const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))
  const entry = {
    id: SET_ID,
    name: 'MCE Tarot',
    family: 'playing-cards',
    author: 'Mark Smalley',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    source: 'https://github.com/Moddable-Games/moddable-engine',
    format: 'svg',
    playable: false,
    recolorable: false,
    pieces,
  }
  const at = index.findIndex(s => s.id === SET_ID)
  if (at >= 0) index[at] = entry
  else index.push(entry)
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
}
console.log(`${Object.keys(pieces).length} cards in ${path.relative(ROOT, outDir) || outDir}`)
