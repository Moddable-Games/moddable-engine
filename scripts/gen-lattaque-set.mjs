#!/usr/bin/env node
/**
 * Draws our own pieces for L'Attaque and its three sister games (engine#222).
 *
 * L'Attaque's pieces are standing cardboard tokens, each showing its owner the
 * rank it fights at and showing the other side only its back. No set in the
 * gallery draws them, so this one is ours: a token in the side's colour with
 * the rank and a short name, and a covered back for a piece the viewer may not
 * see. The Flag and the Mine have no rank to fight at and carry an emblem.
 *
 * One set per game. Keys are the side's prefix (`w` for the first seat, Blue;
 * `b` for Red) and the type: wCommander, bHidden.
 *
 * Usage: node scripts/gen-lattaque-set.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SIDES = {
  w: { fill: '#1f4e8c', shade: '#0f2c54', panel: '#e8eef7' },
  b: { fill: '#a8322a', shade: '#5e1712', panel: '#f7eae8' },
}

// One set per game, since a type's rank is the game's own (a Destroyer is 4
// in Dover Patrol and 1 in Tri-Tactics). Each piece: the mark printed large
// (its rank, a short code, or null for an emblem), then the name under it.
const SETS = {
  'mce-lattaque': {
    name: "MCE L'Attaque",
    pieces: {
      Commander: ['10', 'C-in-C'], Brigadier: ['9', 'Brigadier'], Colonel: ['8', 'Colonel'],
      Commandant: ['7', 'Cmdt'], Captain: ['6', 'Captain'], Lieutenant: ['5', 'Lieut'],
      Sergeant: ['4', 'Sergeant'], Sapper: ['3', 'Sapper'], Scout: ['2', 'Scout'], Spy: ['1', 'Spy'],
      Flag: [null, 'Flag'], Mine: [null, 'Mine'],
    },
  },
  'mce-dover-patrol': {
    name: 'MCE Dover Patrol',
    pieces: {
      Flagship: ['10', 'Flagship'], ViceFlagship: ['9', 'Vice-Flag'], BattleSquadron: ['8', 'Battle Sqn'],
      Battleship: ['7', 'Battleship'], BattleCruiser: ['6', 'B. Cruiser'], LightCruiser: ['5', 'L. Cruiser'],
      Destroyer: ['4', 'Destroyer'], AuxiliaryCruiser: ['3', 'Aux. Cruiser'], MotorTorpedoBoat: ['2', 'M.T.B.'],
      PatrolVessel: ['1', 'Patrol'], MineLayer: ['ML', 'Mine Layer'], MineSweeper: ['MS', 'Sweeper'],
      Submarine: ['SM', 'Submarine'], FlyingBoat: ['FB', 'Flying Boat'], Mine: [null, 'Mine'],
    },
  },
  'mce-aviation': {
    name: 'MCE Aviation',
    pieces: {
      TsfSquadron: ['10', 'T.S.F. Sqn'], SsfSquadron: ['9', 'S.S.F. Sqn'], BomberSquadron: ['8', 'Bomber Sqn'],
      TsfFlight: ['7', 'T.S. Flight'], SsfFlight: ['6', 'S.S. Flight'], Airship: ['5', 'Airship'],
      TroopCarrier: ['4½', 'Troops'], TwoSeater: ['4', 'Two-Seater'], SingleSeater: ['3', 'Single-Seat'],
      Bomber: ['2', 'Bomber'], Reconnaissance: ['1', 'Recon'], Searchlight: ['SL', 'Searchlight'],
      Balloon: ['OB', 'Balloon'], AaGun3: ['AA3', 'A.A. 3 mile'], AaGun4: ['AA4', 'A.A. 4 mile'], AaGun5: ['AA5', 'A.A. 5 mile'],
    },
  },
  'mce-tri-tactics': {
    name: 'MCE Tri-Tactics',
    pieces: {
      Battalion: ['1', 'Battalion'], Brigade: ['2', 'Brigade'], Division: ['3', 'Division'],
      ArmyCorps: ['4', 'Army Corps'], Army: ['5', 'Army'], AaGun: ['AA', 'A.A. Gun'],
      FieldArtillery: ['FA', 'Field Art.'], HeavyArtillery: ['HA', 'Heavy Art.'], Recon: ['1', 'Recon'],
      Bomber: ['2', 'Bomber'], TwoSeatFighter: ['3', 'Two-Seat'], FlyingBoat: ['FB', 'Flying Boat'],
      Submarine: ['SM', 'Submarine'], Destroyer: ['1', 'Destroyer'], Cruiser: ['2', 'Cruiser'],
      Battleship: ['3', 'Battleship'], AircraftCarrier: ['4', 'Carrier'], Searchlight: ['SL', 'Searchlight'],
    },
  },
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
  else {
    // One character large, two a little smaller, three smaller again.
    const big = rank.length > 2 ? 26 : rank.length > 1 ? 34 : 40
    mark = `<text x="50" y="${rank.length > 2 ? 52 : rank.length > 1 ? 54 : 56}" ${FONT} font-size="${big}" font-weight="700" fill="${colours.shade}">${rank}</text>`
  }
  const size = label.length > 10 ? 8.5 : label.length > 8 ? 9.5 : 11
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

const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))

for (const [id, set] of Object.entries(SETS)) {
  const out = path.join(ROOT, 'pieces', 'sets', id)
  fs.mkdirSync(out, { recursive: true })
  const pieces = {}
  for (const side of Object.keys(SIDES)) {
    for (const [type, [rank, label]] of Object.entries(set.pieces)) {
      const key = `${side}${type}`
      fs.writeFileSync(path.join(out, `${key}.svg`), face(side, rank, label, type))
      pieces[key] = `${key}.svg`
    }
    fs.writeFileSync(path.join(out, `${side}Hidden.svg`), back(side))
    pieces[`${side}Hidden`] = `${side}Hidden.svg`
  }
  // The gallery entry, kept in step with what was drawn.
  const entry = {
    id,
    name: set.name,
    family: 'lattaque',
    author: 'Mark Smalley',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    source: 'https://github.com/Moddable-Games/moddable-engine',
    format: 'svg',
    pieces,
  }
  const at = index.findIndex(s => s.id === id)
  if (at >= 0) index[at] = entry
  else index.push(entry)
  console.log(`${Object.keys(pieces).length} pieces in pieces/sets/${id}`)
}
fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
