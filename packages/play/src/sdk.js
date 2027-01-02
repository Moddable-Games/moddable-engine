import { createGameForFamily, getFamilies, hasFamily, defaultPlayersFor, defaultTopologyFor } from './play.js'
import { createSimulatorForFamily } from './simulator-helper.js'
import { renderStateAsSvg } from './render-helper.js'
import {
  listVariants as listRegisteredVariants,
  getVariantConfig,
  getVariantGroups,
  hasVariant,
} from './variant-registry.js'
import { createMinimax, DIFFICULTIES, createMCTS, MCTS_DIFFICULTIES, getEvaluator } from '../../ai/index.js'
import { interactionModelFor } from './interaction.js'
import { definitionFromVariant } from './variant-definition.js'
import { createRng } from '../../core/index.js'
import { usesMctsDefault } from './mcts-registry.js'
import { searchPoliciesFor } from './search-policy-registry.js'

export { getFamilies, hasFamily, getVariantGroups, hasVariant, getVariantConfig }
export { DIFFICULTIES as AI_DIFFICULTIES }

export function listVariants(family, group) {
  const registered = listRegisteredVariants(family, group)
  if (registered.length > 0) return registered
  return []
}

export function createGame(family, variant, opts = {}) {
  if (!hasFamily(family)) {
    throw new Error(`Unknown game family: "${family}". Available: ${getFamilies().join(', ')}`)
  }
  const config = variant ? getVariantConfig(family, variant) : null
  return createGameForFamily(family, {
    variant,
    definition: opts.definition || (config && config.definition) || undefined,
    rngSeed: opts.rngSeed,
  })
}

export function getLegalMoves(family, variant, state, opts = {}) {
  const game = createGame(family, variant, opts)
  if (state) game.loadState(state)
  return game.getLegalMoves()
}

export function getGameStatus(family, variant, state, opts = {}) {
  const game = createGame(family, variant, opts)
  if (state) game.loadState(state)

  const outcome = game.checkWin()
  if (outcome !== null && outcome !== undefined && outcome !== 'active') {
    return { status: String(outcome), gameOver: outcome !== 'scoring', family, variant: variant || null }
  }

  const moves = game.getLegalMoves()
  return {
    status: 'active',
    gameOver: false,
    family,
    variant: variant || null,
    turn: game.currentPlayer(),
    legalMoveCount: moves.length,
  }
}

export function createAI(family, variant, opts = {}) {
  const difficulty = opts.difficulty || 'medium'

  const simulator = createSimulatorForFamily(family, opts.state || null, {
    variant,
    definition: opts.definition || searchDefinition(family, variant),
    rngSeed: opts.rngSeed,
    evaluate: opts.evaluate || variantEvaluator(family, variant),
  })

  // The search a variant's page declares, read from the plugin the simulator
  // built from that page. Only a caller passing the whole definition had it
  // read before, so Renju's page could not ask for minimax over its
  // family's MCTS.
  const searchMethod = opts.search || variantSearchMethod(family, variant, opts.definition) || simulator.plugin?.config?.search
  const pluginDeclaresMcts = usesMctsDefault(family)
  if (!searchMethod && pluginDeclaresMcts) {
    console.warn(`[sdk] Family "${family}" uses MCTS but frontmatter does not declare search: mcts.`)
  }
  const useMcts = searchMethod === 'mcts' || (!searchMethod && pluginDeclaresMcts)

  // Policies come from the plugin, not from a family name test here.
  const policyRng = opts.rngSeed !== undefined ? createRng(opts.rngSeed) : null
  const searchContext = { random: policyRng ? () => policyRng.next() : undefined }
  const mctsOpts = { difficulty, ...searchPoliciesFor(family, searchContext), ...opts.searchOpts }

  // A game of hidden hands is not searched: a search plays out futures, and
  // every future it plays out holds the other seats' cards. A plugin for such
  // a game offers a policy instead, and is asked with nothing but what its own
  // seat can see (engine#176).
  const plugin = simulator.plugin
  const policy = plugin && typeof plugin.policy === 'function' ? plugin.policy : null
  const engine = policy
    ? {
        search(slice, seat) {
          const moves = simulator.getLegalMoves(slice, seat)
          if (!moves.length) return null
          const view = plugin.projectForSeat ? plugin.projectForSeat(slice, seat) : slice
          return policy(view, seat, moves, { difficulty, random: policyRng ? () => policyRng.next() : Math.random })
        },
      }
    : useMcts
      ? createMCTS(simulator, mctsOpts)
      : createMinimax(simulator, {
          difficulty,
          openingBook: variantOpeningBook(family, variant, opts.definition),
          // The choice among the best few moves, drawn from the seed when
          // there is one. It was drawn from Math.random, so an AI given a seed
          // still played differently each time: a test of what it does
          // passed or failed by chance, and an arena run could not be
          // repeated.
          random: searchContext.random,
          ...opts.searchOpts,
        })

  // A game in which a seat tries moves on its own board and a referee rules
  // (Phantom Go, Kriegspiel, Dark Chess, Fog of War). The search is handed a
  // belief built from the seat's view alone, never the master board, and the
  // AI then tries its moves in the order it prefers them; the first the
  // referee allows is played, as it would be for a person (engine#225).
  const triesGame = plugin && typeof plugin.legalMovesForSeat === 'function' && typeof plugin.matchMove === 'function'

  function beliefOf(slice, seat) {
    if (typeof plugin.beliefForSeat === 'function') return plugin.beliefForSeat(slice, seat)
    return plugin.projectForSeat ? plugin.projectForSeat(slice, seat) : slice
  }

  // The seat's tries, best first: the search's choice, then the others by how
  // the position looks after each on the seat's belief. Nothing here reads the
  // master board.
  function triesFor(slice, seat) {
    const belief = beliefOf(slice, seat)
    const tries = plugin.legalMovesForSeat(slice, seat, { __players: { currentIndex: seat } }) || []
    if (!tries.length) return []
    let best = null
    try { best = engine.search(belief, seat) } catch { best = null }
    const beliefMoves = simulator.getLegalMoves(belief, seat) || []
    const scored = tries.map((tried, order) => {
      const asBelieved = plugin.matchMove(tried, beliefMoves)
      let score = -Infinity
      if (asBelieved) {
        try { score = simulator.evaluatePosition(simulator.applyMove(belief, asBelieved, seat).state, seat) } catch { score = -Infinity }
      }
      const first = best && plugin.matchMove(tried, [best]) ? 1 : 0
      return { tried, first, score, order }
    })
    scored.sort((a, b) => (b.first - a.first) || (b.score - a.score) || (a.order - b.order))
    // Tries the referee can allow only as captures go first: refused, they
    // cost nothing, and allowed, they take a piece. Ranked by the belief
    // alone they came last, since the belief rarely puts a piece on the
    // square, and Kriegspiel's AI drew 25 games in 30 against a random mover.
    const probes = typeof plugin.probesForSeat === 'function' ? plugin.probesForSeat(slice, seat) || [] : []
    const isProbe = (tried) => probes.length > 0 && plugin.matchMove(tried, probes) != null
    return [...scored.filter(e => isProbe(e.tried)), ...scored.filter(e => !isProbe(e.tried))].map(entry => entry.tried)
  }

  function pickByTrying(slice, seat) {
    // The referee's list: consulted one try at a time, to rule on it.
    const legal = simulator.getLegalMoves(slice, seat)
    for (const tried of triesFor(slice, seat)) {
      const allowed = plugin.matchMove(tried, legal)
      if (allowed) return allowed
    }
    return null
  }

  return {
    search: policy ? 'policy' : (useMcts ? 'mcts' : 'minimax'),
    difficulty,
    simulator,
    // `players`, the game's player state (`game.getState().players`), where
    // a seat may command another's army: the search moves those pieces too.
    pickMove(sliceState, playerIndex, players = null) {
      simulator.setPlayers?.(players)
      if (triesGame) return pickByTrying(sliceState, playerIndex)
      return engine.search(sliceState, playerIndex)
    },
    // The order this seat would try its moves in, worked out from its own
    // view. Only for a game of tries; null otherwise.
    triesFor: triesGame ? (sliceState, playerIndex) => triesFor(sliceState, playerIndex) : null,
    // Forget what earlier searches learned, so the next is searched as if first.
    clear() {
      engine.clearTT?.()
    },
    // What the last search cost, where the engine counts it.
    stats() {
      return engine.getStats ? engine.getStats() : null
    },
  }
}

export function analyzePosition(family, variant, state, opts = {}) {
  const ai = createAI(family, variant, { ...opts, state, difficulty: opts.difficulty || 'expert' })
  const game = createGame(family, variant, opts)
  if (state) game.loadState(state)

  const playerIndex = playerIndexOf(game)
  const slice = state && state.slice ? state.slice : game.getState().slice
  const move = ai.pickMove(slice, playerIndex, state && state.players)
  if (!move) return { bestMove: null, evaluation: 0, search: ai.search }
  return {
    bestMove: move,
    evaluation: move.score !== undefined ? move.score : 0,
    search: ai.search,
  }
}

export function renderSvg(family, variant, state, opts = {}) {
  return renderStateAsSvg(family, state, { ...opts, variant })
}

export function getInteractionModel(family) {
  const model = interactionModelFor(family)
  return {
    family,
    model: model.name || 'move',
    needsSelection: model.needsSelection,
  }
}

export { MCTS_DIFFICULTIES }

// Search needs a terminal position to resolve to a concrete winner. Go's
// checkWin deliberately reports 'scoring' after two passes so the interface can
// run a dead-stone marking phase, which a rollout cannot do, so the simulated
// copy of the game is told to settle the score itself.
function searchDefinition(family, variant) {
  if (!variant || !hasVariant(family, variant)) return undefined
  const config = getVariantConfig(family, variant)
  if (!config || config.autoScore !== undefined) return undefined
  if (config.scoring !== 'territory' && config.scoring !== 'area') return undefined
  return definitionFromVariant(family, { ...config, autoScore: true }, {
    players: defaultPlayersFor(family),
    topology: defaultTopologyFor(family) || {},
  })
}

function variantEvaluator(family, variant) {
  const config = variant ? getVariantConfig(family, variant) : null
  if (!config || !config.evaluate) return undefined
  const baseEval = getEvaluator(family)
  const variantEval = config.evaluate
  return (state, playerIndex) => {
    const ctx = { currentPlayer: playerIndex, config }
    const bonus = variantEval(state, ctx) || 0
    const base = baseEval ? baseEval(state, playerIndex) : 0
    return base + bonus
  }
}

function variantOpeningBook(family, variant, definition) {
  if (!variant) return undefined
  const book = definition?.engine?.plugins?.[family]?.openingBook
  if (book) return book
  const config = getVariantConfig(family, variant)
  return (config && config.openingBook) || undefined
}

function variantSearchMethod(family, variant, definition) {
  const search = definition?.engine?.plugins?.[family]?.search
  if (search) return search
  if (!variant) return undefined
  const config = getVariantConfig(family, variant)
  return (config && config.search) || undefined
}

function playerIndexOf(game) {
  const state = game.getState()
  const players = state.players
  if (players && typeof players.currentIndex === 'number') return players.currentIndex
  return 0
}
