#!/usr/bin/env node
/**
 * Fetches the two card packs taken from Wikimedia Commons (engine#238) into
 * the piece gallery, checking every file's licence and author as it goes.
 *
 *   zzandro-brescia   Brescia Italian 40: coins, cups, swords and batons, ace
 *                     to 7 with fante, cavallo and re. CC BY-SA 4.0, ZZandro.
 *                     No corner indices; the artist's name is printed on three
 *                     cards as part of the art.
 *   fomin-atlas       Atlas Russian 36: 6 to ace in four suits, Russian corner
 *                     indices. CC0, Dmitry Fomin; the 9 of diamonds by Jonatan
 *                     Svensson Glad.
 *
 * Each file's licence and author are read from the Commons API and the run
 * stops if either is not the one recorded here: a file relicensed or replaced
 * upstream is not copied in under the old terms. Commons throttles anonymous
 * bulk downloads, so requests carry a descriptive User-Agent and are spaced.
 *
 * Usage: node scripts/fetch-commons-cards.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const UA = 'ModdableEngine/1.0 (https://moddable.games; contact@moddable.games)'
const API = 'https://commons.wikimedia.org/w/api.php'

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

async function get(url, as) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    if (res.status === 429) { await sleep(5000 * attempt); continue }
    if (!res.ok) throw new Error(`${res.status} for ${url}`)
    return as === 'json' ? res.json() : Buffer.from(await res.arrayBuffer())
  }
  throw new Error(`throttled: ${url}`)
}

const BRESCIA_SUITS = { Denari: 'coins', Coppe: 'cups', Spade: 'swords', Bastoni: 'batons' }
const BRESCIA_RANKS = { Asso: '1', '02': '2', '03': '3', '04': '4', '05': '5', '06': '6', '07': '7', Fante: 'F', Cavallo: 'C', Re: 'R' }
const ATLAS_SUITS = ['clubs', 'diamonds', 'hearts', 'spades']
const ATLAS_RANKS = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', jack: 'J', queen: 'Q', king: 'K', ace: 'A' }

const SETS = [
  {
    entry: {
      id: 'zzandro-brescia',
      name: 'Brescia Italian 40 (ZZandro)',
      family: 'playing-cards',
      author: 'ZZandro',
      license: 'CC-BY-SA-4.0',
      source: 'https://commons.wikimedia.org/wiki/Category:Brescia_deck',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      playable: false,
      recolorable: false,
    },
    license: 'CC BY-SA 4.0',
    files: Object.entries(BRESCIA_SUITS).flatMap(([suit, key]) =>
      Object.entries(BRESCIA_RANKS).map(([rank, r]) => ({ file: `${rank}-${suit}.svg`, key: `${key}-${r}`, artist: 'ZZandro' }))),
  },
  {
    entry: {
      id: 'fomin-atlas',
      name: 'Atlas Russian 36 (Dmitry Fomin)',
      family: 'playing-cards',
      author: 'Dmitry Fomin; 9 of diamonds by Jonatan Svensson Glad',
      license: 'CC0-1.0',
      source: 'https://commons.wikimedia.org/wiki/Category:SVG_Atlasnye_playing_cards',
      authorUrl: 'https://commons.wikimedia.org/wiki/User:Dmitry_Fomin',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      playable: false,
      recolorable: false,
    },
    license: 'CC0',
    files: ATLAS_SUITS.flatMap(suit =>
      Object.entries(ATLAS_RANKS).map(([rank, r]) => ({
        file: `Atlas_deck_${rank}_of_${suit}.svg`,
        key: `${suit}-${r}`,
        artist: rank === '9' && suit === 'diamonds' ? 'Jonatan Svensson Glad' : 'Dmitry Fomin',
      }))),
  },
]

const INDEX = path.join(ROOT, 'pieces', 'gallery-index.json')
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'))

for (const set of SETS) {
  const dir = path.join(ROOT, 'pieces', 'sets', set.entry.id)
  fs.mkdirSync(dir, { recursive: true })
  const pieces = {}
  for (const { file, key, artist } of set.files) {
    const params = new URLSearchParams({ action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|extmetadata', format: 'json' })
    const page = Object.values((await get(`${API}?${params}`, 'json')).query.pages)[0]
    const info = page.imageinfo && page.imageinfo[0]
    if (!info) throw new Error(`${file}: not on Commons`)
    const licence = info.extmetadata.LicenseShortName?.value
    const author = (info.extmetadata.Artist?.value || '').replace(/<[^>]+>/g, '')
    if (licence !== set.license) throw new Error(`${file}: licence is ${licence}, not ${set.license}`)
    if (!author.includes(artist)) throw new Error(`${file}: author is ${author}, not ${artist}`)
    fs.writeFileSync(path.join(dir, file), await get(info.url))
    pieces[key] = file
    await sleep(600)
  }
  const entry = { ...set.entry, pieces }
  const at = index.findIndex(s => s.id === entry.id)
  if (at >= 0) index[at] = entry
  else index.push(entry)
  console.log(`${Object.keys(pieces).length} cards in pieces/sets/${entry.id} (${set.license}, authors checked)`)
}

fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
