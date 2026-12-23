// Browser consumers: js/game-play.js, js/play.js, js/create.js
import { createGameFromDefinition } from '../../game/index.js'
import { RULES } from './rules.js'
import { produce } from '../../schema/index.js'
import { getVariantConfig, hasVariant, getSlugForKey, setVariantSources as _setVariantSources } from './variant-registry.js'
import { definitionFromVariant, STRUCTURAL_KEYS } from './variant-definition.js'
import { parseVariantKey, applyFlags, familySupportsFlag, registerPluginFlags } from './variant-flags.js'
import { registerSearchPolicies } from './search-policy-registry.js'
import { findFamilyPlugin } from './find-plugin.js'
import { registerFamilyInteraction } from './interaction.js'
import { registerMctsDefault } from './mcts-registry.js'
import { resolveVariantSync } from './resolve-frontmatter.js'
import { createGridTopology } from '../../topologies/grid/index.js'
import { createHexTopology } from '../../topologies/hex/index.js'
import { createTrackTopology } from '../../topologies/track/index.js'
import { createPitTopology } from '../../topologies/pit/index.js'
import { createGraphTopology } from '../../topologies/graph/index.js'
import { createTableauTopology } from '../../topologies/tableau/index.js'
import { createTrisectionTopology } from '../../topologies/trisection/index.js'
import { createTriangularTopology } from '../../topologies/triangular/index.js'
import { createGoPlugin } from '../../plugins/go/index.js'
import { createReversiPlugin } from '../../plugins/reversi/index.js'
import { createDraughtsPlugin } from '../../plugins/draughts/index.js'
import { createShogiPlugin } from '../../plugins/shogi/index.js'
import { createXiangqiPlugin } from '../../plugins/xiangqi/index.js'
import { createMancalaPlugin } from '../../plugins/mancala/index.js'
import { createMorrisPlugin } from '../../plugins/morris/index.js'
import { createHexPlugin } from '../../plugins/hex/index.js'
import { createLandlordsPlugin } from '../../plugins/landlords-game/index.js'
import { createBackgammonPlugin } from '../../plugins/backgammon/index.js'
import { createChessPlugin } from '../../plugins/chess/index.js'
import { createTableauPluginFor } from '../../plugins/tableau/index.js'
import { createRacePlugin } from '../../plugins/race/index.js'
import { createHopPlugin } from '../../plugins/hop/index.js'
import { createCombatPlugin } from '../../plugins/combat/index.js'
import { createCampaignPlugin } from '../../plugins/campaign/index.js'
import { createStandard52Deck } from '../../component-deck/index.js'
import GENERATED_DEFAULTS from '../../../play/family-defaults.json' with { type: 'json' }
import { applySettings } from './game-settings.js'
import { getEvaluator, registerEvaluator } from '../../ai/index.js'
// The composition root: every family's variant modules and evaluators. Loaded
// here, by the module that builds games, so every way of building one gets
// them. Only the play page and the test helper loaded it, so the SDK and every
// script built variants without their modules: Gomoku could not be won, and
// the puzzle generator proved chess variants' puzzles under standard rules.
import './bootstrap-plugins.js'

const TOPOLOGIES = {
  grid: (config) => createGridTopology(config),
  hex: (config) => createHexTopology(config),
  track: (config) => createTrackTopology(config),
  pit: (config) => createPitTopology(config),
  graph: (config) => createGraphTopology(config),
  tableau: (config) => createTableauTopology(config),
  'hexagonal-trisection': (config) => createTrisectionTopology(config),
  triangular: (config) => createTriangularTopology(config),
}

const COMPONENT_FAMILIES = ['standard-52', 'bavarian-32', 'flower-48', 'double-six-dominoes', 'mahjong', 'standard-dice', 'italian-40', 'russian-36', 'french-32', 'tarot-78']

const PLUGIN_FACTORIES = {
  chess: createChessPlugin,
  draughts: createDraughtsPlugin,
  go: createGoPlugin,
  reversi: createReversiPlugin,
  shogi: createShogiPlugin,
  xiangqi: createXiangqiPlugin,
  mancala: createMancalaPlugin,
  morris: createMorrisPlugin,
  hex: createHexPlugin,
  'landlords-game': createLandlordsPlugin,
  backgammon: createBackgammonPlugin,
  // The component families: decks, dice, dominoes and tiles. One plugin plays
  // them all, and each game's frontmatter names the shape it takes (engine#176).
  ...Object.fromEntries(COMPONENT_FAMILIES.map(family => [family, createTableauPluginFor(family)])),
}

// A family whose rulebook names the plugin that plays it (`engine.plugin:
// chess`) is played by that plugin, with its own frontmatter as the config.
// Dou Shou Qi is ranked pieces on terrain, which the chess plugin already
// reads; a second plugin would be the chess plugin twice. The name comes from
// the rulebook through the generated defaults, so no family is listed here.
//
// Some plugins play only the families that name them and are no family of
// their own: the race games share one, and the hopping games (Halma,
// Stern-Halma) another, and the hidden-rank combat games (L'Attaque) a third.
// A roleplaying campaign is a fourth, named by the definition a server builds
// for it (campaignDefinition) rather than by a rulebook.
const HOSTED_PLUGINS = { race: createRacePlugin, hop: createHopPlugin, combat: createCombatPlugin, campaign: createCampaignPlugin }
for (const [family, entry] of Object.entries(GENERATED_DEFAULTS)) {
  const host = PLUGIN_FACTORIES[entry.plugin] || HOSTED_PLUGINS[entry.plugin]
  if (!entry.plugin || PLUGIN_FACTORIES[family] || !host) continue
  PLUGIN_FACTORIES[family] = host
  const evaluate = getEvaluator(entry.plugin)
  if (evaluate && !getEvaluator(family)) registerEvaluator(family, evaluate)
}

export function registerTopology(type, factory) {
  TOPOLOGIES[type] = factory
}

// A topology instance for a topology block, from whichever provider registered
// its type. For tools that need the real geometry without a game: the create
// page's move preview walks the same rays a game would.
export function createTopology(config) {
  const factory = TOPOLOGIES[config?.type]
  return factory ? factory(config) : null
}

export function registerPluginFactory(family, factory) {
  PLUGIN_FACTORIES[family] = factory
  if (factory.flags) registerPluginFlags(family, factory.flags)
  if (factory.interaction) registerFamilyInteraction(family, factory.interaction)
  if (factory.mcts) registerMctsDefault(family)
  if (factory.searchPolicies) registerSearchPolicies(family, factory.searchPolicies)
}

// Register plugin-declared flags, interaction models, and MCTS defaults (static properties on factory functions)
for (const [family, factory] of Object.entries(PLUGIN_FACTORIES)) {
  if (factory.flags) registerPluginFlags(family, factory.flags)
  if (factory.interaction) registerFamilyInteraction(family, factory.interaction)
  if (factory.mcts) registerMctsDefault(family)
  if (factory.searchPolicies) registerSearchPolicies(family, factory.searchPolicies)
}

const COMPONENT_FACTORIES = {
  'deck.standard-52': () => createStandard52Deck(),
}

export function defaultPlayersFor(family) {
  const defaults = DEFAULT_DEFINITIONS[family]
  if (!defaults) return null
  const engine = defaults.default.engine || {}
  return engine.players || null
}

export function defaultTopologyFor(family) {
  const defaults = DEFAULT_DEFINITIONS[family]
  if (!defaults) return null
  const engine = defaults.default.engine || {}
  return engine.topology || null
}

export function getPlugin(family) {
  const factory = PLUGIN_FACTORIES[family]
  if (!factory) return null
  return { factory }
}

// Every config key a family's plugin reads, as the plugin declares it.
export function getConfigKeys(family) {
  const factory = PLUGIN_FACTORIES[family]
  return factory?.configKeys ? [...factory.configKeys] : []
}

export function getFamilies() {
  return Object.keys(PLUGIN_FACTORIES)
}

export function hasFamily(family) {
  return family in PLUGIN_FACTORIES
}

// A variant's frontmatter with the players' choices applied: how many seat
// themselves, how many rounds (engine#184).
function withSettings(meta, family, settings) {
  if (!settings || !meta?.engine) return meta
  return { ...meta, engine: applySettings(meta.engine, family, settings) }
}

// The whole state with the turn set to the seat that made the last move: the
// side the pipeline asks `checkWin` from.
// `loadedAt` is the history entry that was current when a position was loaded
// over the game; while it still is, the history says nothing about this one.
export function asMover(game, turn, loadedAt = null) {
  const full = game.store.getAll()
  const entry = game.history?.getCurrent?.() || null
  const fromHistory = entry && entry !== loadedAt ? entry.stateBefore?.__players?.currentIndex : undefined
  const mover = Number.isInteger(turn) ? turn : fromHistory
  if (!Number.isInteger(mover) || !full.__players) return full
  return { ...full, __players: { ...full.__players, currentIndex: mover } }
}

export function createGameForFamily(family, opts = {}) {
  const { variant, definition: userDefinition, rngSeed, settings } = opts

  // A definition handed in may name the plugin that plays it, as a rulebook's
  // `engine.plugin` does for a family with none of its own.
  const factory = PLUGIN_FACTORIES[family] || HOSTED_PLUGINS[userDefinition?.plugin]
  if (!factory) {
    throw new Error(`Unknown game family: "${family}". Available: ${Object.keys(PLUGIN_FACTORIES).join(', ')}`)
  }

  const { base, flags } = variant ? parseVariantKey(variant) : { base: variant, flags: [] }
  let definition = userDefinition
    ? (userDefinition.topology !== undefined ? userDefinition : produce(userDefinition))
    : produce(withSettings(resolveMeta(family, base || variant), family, settings))
  const usableFlags = flags.filter(f => familySupportsFlag(family, f))
  if (usableFlags.length) definition = applyFlags(definition, usableFlags)

  const effectiveSeed = rngSeed !== undefined ? rngSeed : Date.now() ^ (Math.random() * 0x7fffffff | 0)

  const gameOpts = {
    topologies: TOPOLOGIES,
    pluginFactories: { [family]: factory },
    components: COMPONENT_FACTORIES,
    rules: RULES,
    rngSeed: effectiveSeed,
  }

  const game = createGameFromDefinition(definition, gameOpts)

  // The store keys a plugin's state by the plugin's own `sliceName`, not by the
  // family. All six shipped plugins happen to set the two equal, which hid the
  // fact that everything below assumed it. A plugin that names its slice
  // anything else kept working through getLegalMoves and applyMove while
  // getState returned undefined and loadState wrote where nothing reads - a
  // game that looks fine until someone tries to save it.
  const familyPlugin = findFamilyPlugin(game.registry.getPlugins(), family)
  const sliceKey = familyPlugin?.sliceName || family
  // See `asMover`: a loaded position has no last mover the history knows.
  let loadedAt = null

  return {
    getLegalMoves() {
      return game.getLegalMoves()
    },

    applyMove(move) {
      return game.execute(move)
    },

    // Asked the way the move pipeline asks it: from the side of the seat that
    // made the last move, before the turn passed on. Asked from the next
    // seat's side, "has the opponent a move?" is asked of the seat that just
    // moved, and Dobutsu's 3x4 board often leaves that seat none (engine#244).
    // `turn` names the mover where the history cannot (a game restored from a
    // session snapshot); with neither, the current seat's side, as before.
    checkWin(turn) {
      const slice = game.getState(sliceKey)
      const plugin = familyPlugin
      if (plugin && plugin.checkWin) {
        return plugin.checkWin(slice, asMover(game, turn, loadedAt))
      }
      return null
    },

    getState() {
      return {
        family,
        currentPlayer: game.currentPlayer(),
        slice: game.getState(sliceKey),
        players: game.store.get('__players'),
      }
    },

    loadState(state) {
      loadedAt = game.history?.getCurrent?.() || null
      if (state.slice) {
        game.store.set(sliceKey, state.slice, sliceKey)
      }
      if (state.players) {
        // Merge, do not replace. Callers routinely pass `{ currentIndex: 0 }`
        // to set whose turn it is, and a wholesale write silently discarded
        // `eliminated`, and now `controlledBy`, `interleavedIndex` and
        // `lastNormalIndex` with it - leaving a player state whose fields the
        // turn logic then reads as undefined. Same shape as an inline surface
        // that replaced the palette instead of extending it.
        const existing = game.store.get('__players') || {}
        game.store.set('__players', { ...existing, ...state.players }, '__players')
      }
    },

    currentPlayer() {
      return game.currentPlayer()
    },

    undo() {
      return game.undo()
    },

    getVisibility(viewerIndex) {
      const slice = game.getState(sliceKey)
      const plugin = familyPlugin
      if (plugin && plugin.getVisibility) {
        return plugin.getVisibility(slice, game.store.getAll(), viewerIndex)
      }
      return null
    },

    get topology() {
      return game.topology
    },

    // What a seat MAY SEE, as opposed to what is true.
    //
    // `getVisibility` above annotates: it is handed the whole state and returns
    // advice about what to draw, which is why the caller ends up holding the
    // opponent's position and being trusted not to look at it. That is a
    // rendering rule in one process and a leak the moment a seat is a remote
    // client. This withholds instead, and is the only shape meant to cross a
    // boundary. engine#155.
    viewForSeat(seat) {
      return game.store.viewFor(seat)
    },

    hasHiddenState() {
      return game.store.hasSecrets()
    },

    get raw() {
      return game
    },
  }
}

let _readFile = null

export function setRulesReader(readFn, listFn) {
  _readFile = readFn
  if (listFn) {
    _setVariantSources(listFn, readFn)
  }
}

export { STRUCTURAL_KEYS }

export function resolveFromDisk(family, variant) {
  if (!_readFile) return null
  const slug = getSlugForKey(family, variant)
  return resolveVariantSync(family, slug, _readFile)
}

function resolveMeta(family, variant) {
  const registryConfig = variant && hasVariant(family, variant) ? getVariantConfig(family, variant) : null

  if (registryConfig) {
    const resolved = resolveFromDisk(family, variant)
    if (resolved) {
      const topo = resolved.topology || {}
      const players = resolved.players || ['white', 'black']
      const pluginConfig = {}
      if (resolved.plugins && resolved.plugins[family]) {
        Object.assign(pluginConfig, resolved.plugins[family])
      }
      for (const [k, v] of Object.entries(resolved)) {
        if (STRUCTURAL_KEYS.has(k)) continue
        if (v !== undefined) pluginConfig[k] = v
      }
      for (const [k, v] of Object.entries(registryConfig)) {
        if (k === 'key' || STRUCTURAL_KEYS.has(k)) continue
        pluginConfig[k] = v
      }
      const def = {
        title: resolved.meta?.label || variant,
        slug: variant,
        parent: family,
        engine: { players, firstPlayer: resolved.firstPlayer, turnOrder: resolved.turnOrder, rules: resolved.rules, plugins: { [family]: pluginConfig } },
      }
      if (topo.type) def.engine.topology = { ...topo }
      return def
    }
    const defaults = DEFAULT_DEFINITIONS[family]
    const base = defaults ? (defaults.default.engine || {}) : {}
    return definitionFromVariant(family, registryConfig, {
      topology: base.topology || {},
      players: base.players,
    })
  }

  const resolved = variant ? resolveFromDisk(family, variant) : null
  if (resolved) {
    const topo = resolved.topology || {}
    const players = resolved.players || ['white', 'black']
    const pluginConfig = {}
    if (resolved.plugins && resolved.plugins[family]) {
      Object.assign(pluginConfig, resolved.plugins[family])
    }
    for (const [k, v] of Object.entries(resolved)) {
      if (STRUCTURAL_KEYS.has(k)) continue
      if (v !== undefined) pluginConfig[k] = v
    }
    const def = {
      title: resolved.meta?.label || variant,
      slug: variant,
      parent: family,
      engine: { players, firstPlayer: resolved.firstPlayer, turnOrder: resolved.turnOrder, rules: resolved.rules, plugins: { [family]: pluginConfig } },
    }
    if (topo.type) def.engine.topology = { ...topo }
    if (resolved.render) def.engine.render = resolved.render
    if (resolved.pieces) def.engine.pieces = resolved.pieces
    if (resolved.components) def.engine.components = resolved.components
    if (resolved.surface) def.engine.surface = resolved.surface
    return def
  }

  if (variant) {
    throw new Error(`Unknown variant "${variant}" for family "${family}". Not in registry and not found on disk.`)
  }

  return getDefaultMeta(family, variant)
}

function getDefaultMeta(family, variant) {
  const defaults = DEFAULT_DEFINITIONS[family]
  if (!defaults) {
    throw new Error(`No default definition for family: "${family}". Provide a definition via opts.definition.`)
  }
  if (variant && defaults.variants && defaults.variants[variant]) {
    return defaults.variants[variant]
  }
  return defaults.default
}

const DEFAULT_DEFINITIONS = GENERATED_DEFAULTS
