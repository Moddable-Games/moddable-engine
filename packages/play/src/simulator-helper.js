import { createSimulator, getEvaluator } from '../../ai/index.js'
import { createGameForFamily } from './play.js'
import { findFamilyPlugin } from './find-plugin.js'

export function createSimulatorForFamily(family, state, opts = {}) {
  const game = createGameForFamily(family, {
    variant: opts.variant,
    definition: opts.definition,
    rngSeed: opts.rngSeed || 42,
  })

  if (state) {
    game.loadState(state)
  }

  const rawGame = game.raw
  const plugin = findFamilyPlugin(rawGame.registry.getPlugins(), family)
  if (!plugin) {
    throw new Error(`Plugin "${family}" not found after game creation`)
  }

  const playerNames = rawGame.definition.players.names || null
  const playerCount = playerNames
    ? playerNames.length
    : (rawGame.definition.players.length || 2)

  // The family's evaluator, or the one asked for, plus what the variant's
  // shared rules make of the position (how near each seat is to the ending
  // they decide), so a variant gets a search that chases its ending without
  // writing an evaluator.
  // A rule whose reading the family's would contradict replaces it. A plugin
  // may add what it knows of the position (`positionEvaluate`: pieces the
  // family's count has no value for, where they stand, how an ending is won)
  // to the family's.
  const familyEvaluate = opts.evaluate || getEvaluator(family)
  const base = familyEvaluate && typeof plugin.positionEvaluate === 'function'
    ? (state, playerIndex) => familyEvaluate(state, playerIndex) + plugin.positionEvaluate(state, playerIndex)
    : familyEvaluate
  const evaluate = plugin.ruleEvaluate
    ? plugin.ruleEvaluateReplaces
      ? (state, playerIndex) => plugin.ruleEvaluate(state, playerIndex)
      : (state, playerIndex) => (base ? base(state, playerIndex) : 0) + plugin.ruleEvaluate(state, playerIndex)
    : base

  // The order seats play in and who partners whom, where the game says.
  const turnOrder = rawGame.definition.players.turnOrder || null
  const teams = plugin.config?.teams || null
  return createSimulator(plugin, { playerCount, playerNames, evaluate, turnOrder, teams })
}
