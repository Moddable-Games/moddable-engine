import { registerGame } from './game-registry.js'
import { runHexcrawl, squareOfHexes } from './hexcrawl.js'
import { rulesDataStore, readManifest, resolveTableRef, readPath } from '../../rpg/index.js'

// A hexcrawl whose procedure an RPG's manifest declares (engine#255). The
// manifest's `generators.hexcrawl` block names the category holding the hex
// tables, the recipe runHexcrawl follows, and each terrain's name and colour;
// the tables file carries the credit its licence asks for. All of it is read
// from the rules site when the first map is made, through the same store the
// reference browser and character generation read through, so a change
// there reaches every map and nothing about the game is written here.

const DEFAULT_RULES_BASE = 'https://rules.moddable.games/'

// A hub's hexcrawl as its manifest declares it: the recipe, the tables of the
// category it names, and the credit the tables file carries. A campaign
// reads it here too (plugins/campaign).
export async function loadHexcrawl(store, gameKey, manifest = null) {
  const declared = manifest || await readManifest(store, gameKey)
  const recipe = declared?.generators?.hexcrawl
  if (!recipe) throw new Error(`${gameKey} declares no hexcrawl`)
  const { path, arrayKey } = await resolveTableRef(store, gameKey, declared, recipe)
  const data = await store.json(path)
  return { recipe, tables: arrayKey ? readPath(data, arrayKey) : data, attribution: data.attribution || null }
}
const NOT_ROLLED = { name: 'Not yet rolled', colour: '#37474F' }

export function registerHexcrawl(gameKey, { label, description, size = 5, sizeLabel = `${size}×${size} hexes` }) {
  let crawl = null      // { recipe, tables, attribution }
  let loading = null
  let failure = null

  // The recipe, tables and credit, handed over whole: by load(), or by a
  // caller with its own copy (a test, a page working offline).
  function use(data) {
    crawl = data ? { recipe: data.recipe, tables: data.tables, attribution: data.attribution || null } : null
    failure = null
  }

  function load({ fetch: fetcher = globalThis.fetch, rulesBase = DEFAULT_RULES_BASE } = {}) {
    if (crawl) return Promise.resolve(crawl)
    if (!loading) {
      const store = rulesDataStore({ rulesBase: rulesBase.replace(/\/$/, ''), fetcher })
      loading = loadHexcrawl(store, gameKey)
        .then(data => { use(data); return crawl })
        .catch(err => { failure = err.message; throw err })
        .finally(() => { loading = null })
    }
    return loading
  }

  const terrain = () => ({ ...(crawl?.recipe?.terrain || {}), unknown: NOT_ROLLED })

  // A map: before the tables have arrived, the blank square.
  function generate(seed) {
    if (!crawl) {
      const hexes = squareOfHexes(size).map(h => ({ q: h.q, r: h.r, id: h.id, type: 'unknown' }))
      const caption = failure
        ? `The hex contents tables could not be loaded (${failure}), so no hex has been rolled.`
        : 'Loading the hex contents tables…'
      return { hexes, annotations: { caption } }
    }
    const { hexes, hook } = runHexcrawl(crawl.recipe, crawl.tables, seed)
    const settlements = hexes.filter(h => h.settlement)
    return {
      hexes,
      hook,
      annotations: {
        labels: hexes.map(h => ({ q: h.q, r: h.r, text: h.label })),
        tokens: settlements.map(h => ({ q: h.q, r: h.r, color: '#5D4037', label: 'S' })),
        caption: [hook ? `First session: ${hook}.` : null, crawl.attribution].filter(Boolean).join(' '),
      },
    }
  }

  const config = {
    label,
    description,
    orientation: 'pointy',
    sizes: [{ value: size, label: sizeLabel }],
    defaultSize: size,
    defaultPlayers: 0,
    styles: ['classic'],
    // The tables file's own credit, once it has been read
    get attribution() { return crawl?.attribution || null },
    isLoaded: () => !!crawl,
    loadError: () => failure,
    load,
    use,
    getColors: () => Object.fromEntries(Object.entries(terrain()).map(([k, t]) => [k, t.colour])),
    getDescriptions: () => Object.fromEntries(Object.entries(terrain()).map(([k, t]) => [k, { name: t.name }])),
    generate: (size, players, seed) => generate(seed),
  }
  registerGame(gameKey, config)
  return config
}
