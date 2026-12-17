import { registerGame } from './game-registry.js'
import { runHexcrawl, squareOfHexes } from './hexcrawl.js'

// Mausritter's hexcrawl (engine#237), run as its SRD gives it: "Start with a
// 5x5 map of one-mile hexes. Place a friendly settlement in the centre. Fill
// the remaining hexes. Roll on the hex contents tables ... Write a one-line
// description for each hex."
//
// The tables are the Mausritter hub's, read from the rules site when the map
// is first made, so a re-transcription there reaches every map. A page given
// another rules root (a checkout beside the engine, as the play page uses off
// production) reads the same path there, so a table changed on rules dev can
// be seen before it is published.

export const MAUSRITTER_TABLES_PATH = 'games/mausritter/data/hexcrawl-tables.json'
const MAUSRITTER_RULES_BASE = 'https://rules.moddable.games/'
export const MAUSRITTER_TABLES_URL = MAUSRITTER_RULES_BASE + MAUSRITTER_TABLES_PATH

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
let failure = null

// The tables, fetched once. A caller with its own copy (a test, a page
// working offline) hands it over with `useTables`.
export function useMausritterTables(data) {
  tables = Array.isArray(data) ? data : data?.tables || null
  failure = null
}

// Why the tables could not be read, once a load has failed.
export function mausritterLoadError() {
  return failure
}

function mausritterTablesLoaded() {
  return !!tables
}

export function loadMausritterTables({ fetch: fetchImpl = globalThis.fetch, rulesBase = MAUSRITTER_RULES_BASE } = {}) {
  if (tables) return Promise.resolve(tables)
  if (!loading) {
    const url = rulesBase + MAUSRITTER_TABLES_PATH
    loading = fetchImpl(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`)
        return res.json()
      })
      .then(data => { useMausritterTables(data); return tables })
      .catch(err => { failure = err.message; throw err })
      .finally(() => { loading = null })
  }
  return loading
}

// A map: before the tables have arrived, the blank 5x5 square.
export function generateMausritter(seed) {
  if (!tables) {
    const hexes = squareOfHexes(MAUSRITTER_HEXCRAWL.size).map(h => ({ q: h.q, r: h.r, id: h.id, type: 'unknown' }))
    const caption = failure
      ? `The hex contents tables could not be loaded (${failure}), so no hex has been rolled.`
      : 'Loading the hex contents tables…'
    return { hexes, annotations: { caption } }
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
  description: "A 5×5 hexcrawl of one-mile hexes: terrain, landmarks and mouse settlements rolled on Mausritter's own tables.",
  orientation: 'pointy',
  sizes: [{ value: 5, label: '5×5 one-mile hexes' }],
  defaultSize: 5,
  defaultPlayers: 0,
  styles: ['classic'],
  attribution: MAUSRITTER_ATTRIBUTION,
  isLoaded: mausritterTablesLoaded,
  loadError: mausritterLoadError,
  load: (opts = {}) => loadMausritterTables({ fetch: opts.fetch, rulesBase: opts.rulesBase }),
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
