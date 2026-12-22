import { composeRules, createRuleRegistry } from '../../rule/index.js'
import { resolveOrder, validateTopologyNeeds } from '../../rule/index.js'

export { createRuleRegistry }

// `defaults` are the plugin's own settings for each rule (its ruleDefaults):
// how that family's moves are read. A variant switching a rule on gets them,
// and its own settings are laid over them.
export function resolveRuleOverrides(baseRules, overrides, registry, defaults = {}) {
  const active = [...baseRules]
  // A rule a variant names that the registry does not hold would otherwise be
  // skipped in silence, and the variant would play without it.
  const create = (id, config = {}) => {
    if (!registry.has(id)) throw new Error(`Rule "${id}" is switched on but not registered. Registered: ${registry.getAll().join(', ') || 'none'}`)
    return registry.create(id, { ...(defaults[id] || {}), ...config })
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
  const baseRules = (plugin.rules || [])
    .filter(id => registry.has(id))
    .map(id => {
      const config = (plugin.ruleDefaults && plugin.ruleDefaults[id]) || {}
      return registry.create(id, config)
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

  const originalGetLegalMoves = plugin.getLegalMoves
  const originalApplyMove = plugin.applyMove
  const originalCheckWin = plugin.checkWin
  const originalInit = plugin.init

  if (composed.init) {
    plugin.init = function wrappedInit(pluginConfig, context) {
      const baseState = originalInit.call(plugin, pluginConfig, context)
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

  if (composed.applyMove) {
    plugin.applyMove = function wrappedApplyMove(move, slice, full) {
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

      let current = slice
      if (composed.beforeMove) {
        current = composed.beforeMove(move, current, ctx)
      }

      const baseResult = originalApplyMove.call(plugin, move, current, full)
      let result = baseResult

      const ruleResult = composed.applyMove(move, current, ctx)
      if (ruleResult) {
        result = { ...result, ...ruleResult }
      }

      if (composed.afterMove) {
        result = composed.afterMove(move, result, ctx)
      }

      return result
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
