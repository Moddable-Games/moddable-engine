import { runHexcrawl, HexMath } from '../../../hex-generators/index.js'
import { rollCharacter } from '../../../rpg/index.js'

// A roleplaying campaign as session state (engine#256): one map the table
// shares and a character for each seat that only that seat sees.
//
// Everything the campaign rolls on arrives in its config, already read from
// the rules site (campaignDefinition): the hub's hexcrawl recipe and tables
// and its chargen block with the tables it names. Nothing is fetched here,
// and nothing about any one game is written here: the map is whatever the
// hub's generators.hexcrawl makes, the sheet whatever its chargen draws.
//
// The slice:
//   game        the hub
//   hexes       the map; the hexes the party has not reached are hidden
//               from every seat until it does
//   hook        the first session's hook, from the hub's table
//   party       the hex the party stands in
//   explored    the hexes the party has reached, in order
//   characters  one per seat (rollCharacter): each seat sees only its own
//
// A seat moves the party to a neighbouring hex; the turn then passes, so
// the table takes turns choosing the way. A campaign has no end.

const SEED_RANGE = 0x7fffffff

export function createCampaignPlugin(config = {}, { definition } = {}) {
  const seats = definition?.players?.names?.length || 1
  const neighbours = (slice, id) => {
    const at = slice.hexes.find(h => h.id === id)
    const byCoord = new Map(slice.hexes.map(h => [`${h.q},${h.r}`, h.id]))
    return HexMath.getNeighbors(at.q, at.r).map(n => byCoord.get(`${n.q},${n.r}`)).filter(Boolean)
  }

  const plugin = {
    sliceName: 'campaign',
    pureApplyMove: true,

    init(pluginConfig, { request }) {
      const rng = request('core.rng')
      const crawl = config.hexcrawl
        ? runHexcrawl(config.hexcrawl.recipe, config.hexcrawl.tables, rng.nextInt(1, SEED_RANGE))
        : { hexes: [], hook: null }
      const centre = crawl.hexes[Math.floor(crawl.hexes.length / 2)]?.id ?? null
      const characters = []
      for (let seat = 0; seat < seats; seat++) {
        characters.push(config.chargen ? rollCharacter(config.chargen.block, config.chargen.loaded, rng) : null)
      }
      return {
        game: config.game || null,
        hexes: crawl.hexes,
        hook: crawl.hook,
        party: centre,
        explored: centre ? [centre] : [],
        characters,
      }
    },

    getLegalMoves(slice) {
      if (!slice.party) return []
      return neighbours(slice, slice.party).map(to => ({ type: 'travel', to }))
    },

    applyMove(move, slice) {
      if (move.type !== 'travel') return slice
      const explored = slice.explored.includes(move.to) ? slice.explored : [...slice.explored, move.to]
      return { ...slice, party: move.to, explored }
    },

    checkWin() {
      return null
    },

    // A seat sees the map as far as the party has gone, and its own sheet.
    projectForSeat(slice, seat) {
      const reached = new Set(slice.explored)
      return {
        ...slice,
        hexes: slice.hexes.map(h => (reached.has(h.id) ? h : { q: h.q, r: h.r, id: h.id, type: 'unknown' })),
        characters: slice.characters.map((c, i) => (i === seat ? c : null)),
      }
    },

    // Where the party went is told to the whole table.
    describeMoveForSeat() {
      return null
    },
  }
  return plugin
}
