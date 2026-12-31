import { composeRules, createRuleRegistry } from '../../rule/index.js'
import { resolveOrder, validateTopologyNeeds } from '../../rule/index.js'

export { createRuleRegistry }

// A rule names what only the game can say (`gameSupplies`: where a zone is,
// how a line runs). A game that does not say it cannot play the rule, and is
// told so here rather than playing it wrong.
function supplied(rule, settings) {
  const missing = (rule.gameSupplies || []).filter(key => settings[key] === undefined || settings[key] === null)
  if (missing.length) throw new Error(`Rule "${rule.id}" needs the game to supply ${missing.join(', ')}, and this one does not.`)
  return rule
}

// `defaults` are the plugin's own settings for each rule (its ruleDefaults):
// how that family's moves are read. A variant switching a rule on gets them,
// and its own settings are laid over them.
export function resolveRuleOverrides(baseRules, overrides, registry, defaults = {}) {
  const active = [...baseRules]
  // A rule a variant names that the registry does not hold would otherwise be
  // skipped in silence, and the variant would play without it.
  const create = (id, config = {}) => {
    if (!registry.has(id)) throw new Error(`Rule "${id}" is switched on but not registered. Registered: ${registry.getAll().join(', ') || 'none'}`)
    return supplied(registry.create(id, { ...(defaults[id] || {}), ...config }), { ...(defaults[id] || {}), ...config })
  }

  for (const override of overrides) {
    if (typeof override === 'string') {
      if (!active.find(r => r.id === override)) active.push(create(override))
    } else if (typeof override === 'object') {
      for (const [id, config] of Object.entries(override)) {
        if (config === false || (config && config.enabled === false)) {
          const idx = active.findIndex(r => r.id === id)
          if (idx !== -1) active.splice(idx, 1)
        } else if (typeof config === 'object') {
          const idx = active.findIndex(r => r.id === id)
          if (idx !== -1) active[idx] = create(id, config)
          else active.push(create(id, config))
        }
      }
    }
  }

  return active
}

// `playerCount` is the number of seats at the table, passed to every rule.
export function wrapPluginWithRules(plugin, registry, overrides = [], { playerCount = 2 } = {}) {
  // A rule a plugin declares and the registry does not hold is an error, as
  // one a variant switches on is: skipped, the game plays without it.
  const baseRules = (plugin.rules || [])
    .map(id => {
      if (!registry.has(id)) throw new Error(`Plugin "${plugin.sliceName || plugin.name}" declares rule "${id}", which is not registered. Registered: ${registry.getAll().join(', ') || 'none'}`)
      const config = (plugin.ruleDefaults && plugin.ruleDefaults[id]) || {}
      return supplied(registry.create(id, config), config)
    })

  if (baseRules.length === 0 && overrides.length === 0) return

  const finalRules = resolveRuleOverrides(baseRules, overrides, registry, plugin.ruleDefaults || {})
  const ruleConfigs = {}
  for (const rule of finalRules) {
    const id = rule.id
    if (plugin.ruleDefaults && plugin.ruleDefaults[id]) {
      ruleConfigs[id] = plugin.ruleDefaults[id]
    }
  }

  const composed = composeRules(finalRules, ruleConfigs)
  plugin._composedRules = composed
  plugin._rules = finalRules

  // The rules' own reading of a position, for the AI to add to the family's
  // evaluator: a rule that ends the game knows what getting closer looks like.
  if (composed.evaluate) {
    plugin.ruleEvaluate = (slice, playerIndex) => composed.evaluate(slice, {
      topology: plugin._topology, playerIndex, playerCount, sliceState: slice, config: plugin._ruleConfig || {},
    })
    // A rule under which the family's own reading points the wrong way (a
    // material count, where giving everything away wins) says so, and its
    // reading is then used instead of the family's, not added to it.
    plugin.ruleEvaluateReplaces = finalRules.some(rule => rule.hooks && rule.hooks.evaluate && rule.replacesEvaluator)
  }

  // A rule that says which cells a seat sees switches hidden information on.
  // What a seat is then shown and offered is the family's to say (each hides
  // more than cells), so the plugin offers it as `withVisibility`, handed the
  // rule's answer and settings, and returns the seat methods everything else
  // reads: projectForSeat, legalMovesForSeat, matchMove, ... A plugin without
  // it cannot play such a variant, and says so rather than showing the board.
  const seeing = finalRules.find(rule => rule.hooks && rule.hooks.knowledge)
  if (seeing) {
    if (typeof plugin.withVisibility !== 'function') {
      throw new Error(`Rule "${seeing.id}" is switched on, but plugin "${plugin.sliceName || plugin.name}" cannot hide information (it has no withVisibility).`)
    }
    const knowledge = (slice, seat) => seeing.hooks.knowledge(slice, seat)
    Object.assign(plugin, plugin.withVisibility(knowledge, seeing.settings || {}))
  }

  const originalGetLegalMoves = plugin.getLegalMoves
  const originalApplyMove = plugin.applyMove
  const originalCheckWin = plugin.checkWin
  const originalInit = plugin.init

  // The state keys the composed rules own, and which rule owns each. The
  // plugin must not write them: a key with two writers fails at the move that
  // writes it, naming both, rather than one silently winning.
  // (composeRules has already refused two rules owning one key.)
  const ownerOf = new Map(finalRules.flatMap(rule => (rule.owns || []).map(key => [key, rule.id])))
  const pluginName = plugin.sliceName || plugin.name || 'plugin'
  function assertPluginLeft(before, after) {
    for (const [key, ruleId] of ownerOf) {
      if (before?.[key] !== after?.[key]) {
        throw new Error(`Plugin "${pluginName}" wrote "${key}", which rule "${ruleId}" owns. A plugin composing a rule leaves its state to the rule.`)
      }
    }
  }

  if (composed.init) {
    plugin.init = function wrappedInit(pluginConfig, context) {
      const baseState = originalInit.call(plugin, pluginConfig, context)
      assertPluginLeft({}, Object.fromEntries([...ownerOf.keys()].map(key => [key, baseState?.[key]])))
      const topology = context.request('core.topology')
      const ruleState = composed.init({ topology, playerCount })
      return { ...baseState, ...ruleState }
    }
  }

  if (composed.getLegalMoves) {
    plugin.getLegalMoves = function wrappedGetLegalMoves(slice, full) {
      const baseMoves = originalGetLegalMoves.call(plugin, slice, full)
      const playerIndex = full.__players.currentIndex
      const topology = plugin._topology
      const ctx = {
        topology,
        playerIndex,
        playerCount,
        fullState: full,
        sliceState: slice,
        config: plugin._ruleConfig || {},
      }
      const ruleMoves = composed.getLegalMoves(slice, ctx) || []
      const allMoves = [...baseMoves, ...ruleMoves]

      if (composed.moveFilter) {
        return composed.moveFilter(allMoves, slice, ctx)
      }
      return allMoves
    }
  }

  // A plugin's applyMove returns the next state, or { state, continueTurn,
  // ... } when it has more to say; both are read, and the same shape goes
  // back. Rules see the state the move was made from as `ctx.before`.
  if (composed.applyMove) {
    plugin.applyMove = function wrappedApplyMove(move, slice, full) {
      const ctx = {
        topology: plugin._topology,
        playerIndex: full.__players.currentIndex,
        playerCount,
        fullState: full,
        sliceState: slice,
        before: slice,
        config: plugin._ruleConfig || {},
      }

      const current = composed.beforeMove ? composed.beforeMove(move, slice, ctx) : slice
      const baseResult = originalApplyMove.call(plugin, move, current, full)
      const wrapped = Boolean(baseResult && baseResult.state && typeof baseResult === 'object' && 'state' in baseResult)
      let next = wrapped ? baseResult.state : baseResult
      if (!next) return baseResult
      assertPluginLeft(current, next)

      const ruleResult = composed.applyMove(move, current, ctx)
      if (ruleResult) next = { ...next, ...ruleResult }
      if (composed.afterMove) next = composed.afterMove(move, next, ctx)

      const continues = (wrapped && baseResult.continueTurn) || (composed.continueTurn && composed.continueTurn(move, next, ctx))
      if (!wrapped && !continues) return next
      return { ...(wrapped ? baseResult : {}), state: next, ...(continues ? { continueTurn: true } : {}) }
    }
  }

  // The AI does not call checkWin. `minimax.js` calls `checkWinConditionOnly`,
  // a cheap terminal test that skips the checkmate search, so a terminal rule
  // wired only into checkWin is invisible to the search that has to play for
  // it: three-check would end correctly and the AI would never aim for the
  // third check. Both are wrapped, or neither is any use.
  if (composed.checkWin && typeof plugin.checkWinConditionOnly === 'function') {
    const originalConditionOnly = plugin.checkWinConditionOnly
    plugin.checkWinConditionOnly = function wrappedConditionOnly(slice, playerIndex) {
      const ruleResult = composed.checkWin(slice, {
        topology: plugin._topology,
        playerIndex,
        playerCount,
        sliceState: slice,
        config: plugin._ruleConfig || {},
      })
      if (ruleResult !== null && ruleResult !== undefined) return ruleResult
      return originalConditionOnly.call(plugin, slice, playerIndex)
    }
  }

  if (composed.checkWin) {
    // A variant's own endings come before the family's defaults, as its
    // frontmatter overrides the family's: Giveaway's player who has lost every
    // piece has also run out of moves, and the family's stalemate rule must
    // not decide that game.
    plugin.checkWin = function wrappedCheckWin(slice, full) {
      const ctx = {
        topology: plugin._topology,
        playerIndex: full.__players.currentIndex,
        playerCount,
        fullState: full,
        sliceState: slice,
        config: plugin._ruleConfig || {},
      }
      const ruleResult = composed.checkWin(slice, ctx)
      if (ruleResult !== null && ruleResult !== undefined) return ruleResult
      return originalCheckWin.call(plugin, slice, full)
    }
  }
}
