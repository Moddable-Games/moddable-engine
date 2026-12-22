// The shared rule registry the games compose (engine#88).
//
// A rule is written once in packages/rule and composed into any game:
//
//   - a plugin declares the rules it composes (`rules: [...]`) and how its
//     moves read to each (`ruleDefaults`), and stops doing what they do
//   - a variant switches rules on, off or reconfigures them in frontmatter
//     (`engine.rules`), which reaches the game as `definition.rules`
//
// A rule joins WIRED_IDS when the family that uses it has been migrated and
// its own tests prove it - not because the rule exists. Draughts is why: it
// once declared `capture.replacement`, which is chess's capture (the mover
// replaces what stood on the destination); a draughts capture is a jump, and
// wiring it left captured pieces on the board while all 42 draughts tests
// passed. Each migration is proved by replaying the family's variants before
// and after, and by a test that fails when the rule is unwired.
import {
  createCaptureReplacementRule,
  createChainCaptureRule,
  createForcedCaptureRule,
  createPromotionRankReachRule,
  createRepetitionRule,
  createThresholdWinRule,
  createNoPiecesWinRule,
  createZoneWinRule,
  createTurnContinuationRule,
} from '../../rule/index.js'
import { createRuleRegistry, wrapPluginWithRules } from '../../game/index.js'

export const RULES = {
  'capture.replacement': createCaptureReplacementRule,
  'chain-capture': createChainCaptureRule,
  'forced-capture': createForcedCaptureRule,
  'promotion.rank-reach': createPromotionRankReachRule,
  'repetition': createRepetitionRule,
  'turn.continuation': createTurnContinuationRule,
  'win.threshold': createThresholdWinRule,
  'win.no-pieces': createNoPiecesWinRule,
  'win.zone': createZoneWinRule,
}

// The subset passed to the game factory: see the head of this file.
const WIRED_IDS = ['win.threshold', 'win.no-pieces', 'win.zone', 'forced-capture']

export const WIRED_RULES = Object.fromEntries(
  Object.entries(RULES).filter(([id]) => WIRED_IDS.includes(id))
)

// A plugin built on its own, outside a game, composed with the shared rules it
// declares and any a variant switches on - the same composition a game gives
// it. A plugin used bare plays without its shared rules: draughts would let a
// man step past a capture it is obliged to make.
//
//   const plugin = composeSharedRules(createDraughtsPlugin(config))
//   composeSharedRules(createChessPlugin(config), { rules: ['forced-capture'] })
export function composeSharedRules(plugin, { rules = [], playerCount = 2 } = {}) {
  const registry = createRuleRegistry()
  for (const [id, factory] of Object.entries(WIRED_RULES)) registry.register(id, factory)
  wrapPluginWithRules(plugin, registry, rules, { playerCount })
  return plugin
}
