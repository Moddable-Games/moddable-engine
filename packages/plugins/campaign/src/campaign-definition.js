import { rulesDataStore, readManifest, loadChargenTables } from '../../../rpg/index.js'
import { loadHexcrawl } from '../../../hex-generators/index.js'

// A campaign's definition, for startGame / applyMove / seatView: the hub's
// hexcrawl and character generation, read from the rules site once, before
// the session starts. A session never fetches: the server keeps this
// definition and hands it in with every call, as it does a variant's.
//
//   const definition = await campaignDefinition('mausritter', { seats: 3 })
//   const snapshot = startGame('mausritter', null, { definition })
//
// A hub with no hexcrawl plays with no map; one with no chargen block, with
// no sheets.
export async function campaignDefinition(gameKey, { seats = 1, names = null, rulesBase, fetcher } = {}) {
  const store = rulesDataStore({ rulesBase, fetcher })
  const manifest = await readManifest(store, gameKey)
  if (!manifest) throw new Error(`No rpg-manifest.json for ${gameKey}`)
  const hexcrawl = manifest.generators?.hexcrawl ? await loadHexcrawl(store, gameKey, manifest) : null
  const chargen = manifest.chargen
    ? { block: manifest.chargen, loaded: await loadChargenTables(gameKey, manifest.chargen.tables || {}, { manifest, store }) }
    : null
  const seatNames = names || Array.from({ length: seats }, (_, i) => `Player ${i + 1}`)
  return {
    title: manifest.title || gameKey,
    // The plugin that plays it: the family has none of its own
    plugin: 'campaign',
    topology: null,
    players: { names: seatNames },
    plugins: {
      [gameKey]: {
        game: gameKey,
        hexcrawl: hexcrawl && { recipe: hexcrawl.recipe, tables: hexcrawl.tables },
        attribution: hexcrawl?.attribution || null,
        chargen,
      },
    },
  }
}
