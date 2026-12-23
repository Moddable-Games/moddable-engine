import { resolveOrder } from './resolve-dependencies.js'

export function composeRules(rules, ruleConfigs = {}) {
  const ordered = resolveOrder(rules)

  const providesMap = new Map()
  for (const rule of ordered) {
    if (rule.provides) {
      providesMap.set(rule.id, rule.provides)
    }
  }

  function buildContext(baseCtx, rule) {
    return {
      ...baseCtx,
      config: ruleConfigs[rule.id] || {},
      rules: providesMap,
    }
  }

  // A rule writes only the state it declares it owns (`owns: [...]`), so two
  // writers of one key are an error at the first move rather than a silent
  // winner (engine#88: "if declared there it should not be in the plugin").
  function owned(rule, fragment) {
    if (!fragment) return fragment
    const mine = rule.owns || []
    const stray = Object.keys(fragment).filter(key => !mine.includes(key))
    if (stray.length) {
      throw new Error(`Rule "${rule.id}" wrote ${stray.map(k => `"${k}"`).join(', ')}, which it does not declare in owns (${mine.join(', ') || 'none'})`)
    }
    return fragment
  }

  const ownerOf = new Map()
  for (const rule of ordered) {
    for (const key of rule.owns || []) {
      if (ownerOf.has(key)) throw new Error(`Rules "${ownerOf.get(key)}" and "${rule.id}" both own "${key}"`)
      ownerOf.set(key, rule.id)
    }
  }

  const composed = {}

  composed.init = function initComposed(baseCtx) {
    let merged = {}
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.init) continue
      const ctx = buildContext(baseCtx, rule)
      const fragment = owned(rule, rule.hooks.init(ctx.config, ctx))
      if (fragment) Object.assign(merged, fragment)
    }
    return merged
  }

  composed.validateMove = function validateMoveComposed(move, state, baseCtx) {
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.validateMove) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      const result = rule.hooks.validateMove(move, state, ctx)
      if (result === false) return false
    }
    return true
  }

  composed.beforeMove = function beforeMoveComposed(move, state, baseCtx) {
    let current = state
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.beforeMove) continue
      const ctx = buildContext({ ...baseCtx, sliceState: current }, rule)
      const fragment = owned(rule, rule.hooks.beforeMove(move, current, ctx))
      if (fragment) current = { ...current, ...fragment }
    }
    return current
  }

  // Returns null when no rule contributed, rather than the state it was
  // handed. The caller MERGES this over the plugin's own applyMove result, so
  // returning the untouched input meant a rule set with no applyMove hook
  // spread the entire pre-move slice back over the post-move one and undid the
  // move. A `win.threshold` rule, which only implements checkWin, was enough to
  // trigger it (engine#88).
  composed.applyMove = function applyMoveComposed(move, state, baseCtx) {
    let current = state
    let contributed = false
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.applyMove) continue
      const ctx = buildContext({ ...baseCtx, sliceState: current }, rule)
      const fragment = owned(rule, rule.hooks.applyMove(move, current, ctx))
      if (fragment) {
        current = { ...current, ...fragment }
        contributed = true
      }
    }
    return contributed ? current : null
  }

  composed.afterMove = function afterMoveComposed(move, state, baseCtx) {
    let current = state
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.afterMove) continue
      const ctx = buildContext({ ...baseCtx, sliceState: current }, rule)
      const fragment = owned(rule, rule.hooks.afterMove(move, current, ctx))
      if (fragment) current = { ...current, ...fragment }
    }
    return current
  }

  composed.captureEffect = function captureEffectComposed(target, state, baseCtx) {
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.captureEffect) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      const result = rule.hooks.captureEffect(target, state, ctx)
      if (result !== null && result !== undefined) return result
    }
    return null
  }

  composed.moveFilter = function moveFilterComposed(moves, state, baseCtx) {
    let current = moves
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.moveFilter) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      current = rule.hooks.moveFilter(current, state, ctx)
    }
    return current
  }

  composed.getLegalMoves = function getLegalMovesComposed(state, baseCtx) {
    const allMoves = []
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.getLegalMoves) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      const moves = rule.hooks.getLegalMoves(state, ctx)
      if (moves) allMoves.push(...moves)
    }
    return allMoves
  }

  composed.checkWin = function checkWinComposed(state, baseCtx) {
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.checkWin) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      const result = rule.hooks.checkWin(state, ctx)
      if (result !== null && result !== undefined) return result
    }
    return null
  }

  composed.continueTurn = function continueTurnComposed(move, state, baseCtx) {
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.continueTurn) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      if (rule.hooks.continueTurn(move, state, ctx)) return true
    }
    return false
  }

  composed.turnAdvancement = function turnAdvancementComposed(state, baseCtx) {
    for (const rule of ordered) {
      if (!rule.hooks || !rule.hooks.turnAdvancement) continue
      const ctx = buildContext({ ...baseCtx, sliceState: state }, rule)
      const result = rule.hooks.turnAdvancement(state, ctx)
      if (result !== null && result !== undefined) return result
    }
    return null
  }

  // How the rules' endings read a position for the AI: each rule that has a
  // view scores it for ctx.playerIndex, and the scores add. null when no rule
  // has one, so a game without them keeps the evaluator it had.
  const evaluators = ordered.filter(rule => rule.hooks && rule.hooks.evaluate)
  composed.evaluate = evaluators.length
    ? function evaluateComposed(state, baseCtx) {
      let total = 0
      for (const rule of evaluators) total += rule.hooks.evaluate(state, buildContext({ ...baseCtx, sliceState: state }, rule)) || 0
      return total
    }
    : null

  return composed
}
