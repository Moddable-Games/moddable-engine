import { registerGame } from './game-registry.js'
import { runHexcrawl, squareOfHexes } from './hexcrawl.js'

// Mausritter's hexcrawl (engine#237), run as its SRD gives it: "Start with a
// 5x5 map of one-mile hexes. Place a friendly settlement in the centre. Fill
// the remaining hexes. Roll on the hex contents tables ... Write a one-line
// description for each hex."
//
// The tables are the Mausritter hub's, read from the rules site when the map
// is first made, so a re-transcription there reaches every map.

export const MAUSRITTER_TABLES_URL = 'https://rules.moddable.games/games/mausritter/data/hexcrawl-tables.json'

export const MAUSRITTER_ATTRIBUTION = 'This work is based on Mausritter (https://mausritter.com), a product of Losing Games and Isaac Williams, and is licensed for use under the Creative Commons Attribution 4.0 International (CC BY 4.0) licence.'

export const MAUSRITTER_HEXCRAWL = {
  size: 5,
  centre: 'settlement',
  hexType: 'hex-type',
  landmark: 'landmarks',
  // A detail of "Mouse settlement..." puts a settlement on the hex.
  detail: { table: 'landmark-details', settlement: /^Mouse settlement/ },
  settlement: {
    // "Roll 2d6 and use the lowest value."
    size: { table: 'settlement-size', dice: '2d6kl1' },
    // "Roll d6 + Settlement size (1 for Farm, 6 for City)"
    governance: 'governance',
    details: ['settlement-details-inhabitants', 'settlement-details-notable-feature', 'settlement-details-industry', 'settlement-details-event'],
    name: 'settlement-name-seeds',
    // "Hamlets and larger settlements will furnish a friendly tavern or inn."
    tavern: { table: 'taverns-and-inns', fromSize: 3 },
  },
  hook: 'first-session',
}

const COLOURS = {
  countryside: '#9CCC65',
  forest: '#2E7D32',
  river: '#1E88E5',
  human_town: '#78909C',
  settlement: '#F9A825',
  unknown: '#37474F',
}

let tables = null
let loading = null

// The tables, fetched once. A caller with its own copy (a test, a page
// working offline) hands it over with `useTables`.
export function useMausritterTables(data) {
  tables = Array.isArray(data) ? data : data?.tables || null
}

export function mausritterTablesLoaded() {
  return !!tables
}

export function loadMausritterTables(fetchImpl = globalThis.fetch) {
  if (tables) return Promise.resolve(tables)
  if (!loading) {
    loading = fetchImpl(MAUSRITTER_TABLES_URL)
      .then(res => {
        if (!res.ok) throw new Error(`Mausritter tables: HTTP ${res.status}`)
        return res.json()
      })
      .then(data => { useMausritterTables(data); return tables })
      .finally(() => { loading = null })
  }
  return loading
}

// A map: before the tables have arrived, the blank 5x5 square.
export function generateMausritter(seed) {
  if (!tables) {
    const hexes = squareOfHexes(MAUSRITTER_HEXCRAWL.size).map(h => ({ q: h.q, r: h.r, id: h.id, type: 'unknown' }))
    return { hexes, annotations: { caption: 'Loading the hex contents tables from rules.moddable.games…' } }
  }
  const { hexes, hook } = runHexcrawl(MAUSRITTER_HEXCRAWL, tables, seed)
  const settlements = hexes.filter(h => h.settlement)
  return {
    hexes,
    hook,
    annotations: {
      labels: hexes.map(h => ({ q: h.q, r: h.r, text: h.label })),
      tokens: settlements.map(h => ({ q: h.q, r: h.r, color: '#5D4037', label: 'S' })),
      caption: [hook ? `First session: ${hook}.` : null, MAUSRITTER_ATTRIBUTION].filter(Boolean).join(' '),
    },
  }
}

registerGame('mausritter', {
  label: 'Mausritter hexcrawl',
  orientation: 'pointy',
  sizes: [{ value: 5, label: '5×5 one-mile hexes' }],
  defaultSize: 5,
  defaultPlayers: 0,
  styles: ['classic'],
  attribution: MAUSRITTER_ATTRIBUTION,
  isLoaded: mausritterTablesLoaded,
  load: () => loadMausritterTables(),
  getColors: () => COLOURS,
  getDescriptions: () => ({
    countryside: { name: 'Countryside' },
    forest: { name: 'Forest' },
    river: { name: 'River' },
    human_town: { name: 'Human town' },
    settlement: { name: 'Mouse settlement' },
    unknown: { name: 'Not yet rolled' },
  }),
  generate: (size, players, seed) => generateMausritter(seed),
})
