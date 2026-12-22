export { createRuleRegistry } from './src/rule-registry.js'
export { composeRules } from './src/compose.js'
export { resolveOrder, validateTopologyNeeds } from './src/resolve-dependencies.js'

export { createTurnContinuationRule } from './src/rules/turn-continuation.js'
export { createForcedCaptureRule } from './src/rules/forced-capture.js'
export { createThresholdWinRule } from './src/rules/win-threshold.js'
export { createNoPiecesWinRule, piecesOutcome } from './src/rules/win-no-pieces.js'
export { createZoneWinRule, reachedZone } from './src/rules/win-zone.js'
