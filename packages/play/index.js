export { createGameController } from './src/game-controller.js'
export { createGameForFamily, getPlugin, getFamilies, getConfigKeys, hasFamily, setRulesReader, registerTopology, createTopology, registerPluginFactory, STRUCTURAL_KEYS, resolveFromDisk } from './src/play.js'
export { resolveVariantAsync, variantFilePath } from './src/resolve-frontmatter.js'
export { defaultSeatFor } from './src/default-seat.js'
export { boardToSetup } from './src/serialise.js'
// Full FENs, every field: side to move, castling, en passant, clocks, hands,
// hex boards. `setup` in createGameForFamily reads only the board (engine#245).
export { loadFen, toFen, fenAfterMove, findLegalMove, writeMove, loadPuzzle } from './src/fen.js'
export { findFamilyPlugin, familySliceKey } from './src/find-plugin.js'
export { createSimulatorForFamily } from './src/simulator-helper.js'
export { renderStateAsSvg, cardArtwork, recolouredArtwork, seatTurn } from './src/render-helper.js'

export {
  registerVariant,
  registerVariants,
  getVariantConfig,
  getVariantKeys,
  getVariantGroups,
  getRegisteredFamilies,
  getManifest,
  hasVariant,
  clearVariants,
  listVariants,
  invalidateManifest,
  setVariantSources,
} from './src/variant-registry.js'

export {
  registerInteractionModel,
  registerFamilyInteraction,
  getInteractionModel,
  listInteractionModels,
  interactionModelFor,
  availableActions,
  clickCellOf,
} from './src/interaction.js'

export {
  createEmbedBridge,
  parseEmbedParams,
  buildEmbedUrl,
  normaliseOutcome,
  EMBED_COMMANDS,
  EMBED_EVENTS,
} from './src/embed.js'

export {
  createGame,
  createAI,
  analyzePosition,
  getGameStatus,
  getLegalMoves,
  renderSvg,
  AI_DIFFICULTIES,
} from './src/sdk.js'

// Sessions across a network boundary, with a server holding authority (engine#177).
export {
  startGame,
  applyMove,
  seatView,
  hashView,
  SNAPSHOT_SCHEMA,
  SessionError,
} from './src/session.js'
export { registerMctsDefault } from './src/mcts-registry.js'

export {
  renderInteractiveBoard,
  hitTargetLayer,
  overlayLayer,
  marksForState,
} from './src/board-view.js'

export {
  parseVariantKey,
  serializeVariantKey,
  parseUrlFlags,
  deriveCompatibleFlags,
  familySupportsFlag,
  applyFlags,
  flagPositionKeySuffix,
} from './src/variant-flags.js'
export { definitionFromResolved } from './src/variant-definition.js'
export { composeSharedRules, RULES, availableRules, ruleKeys } from './src/rules.js'
export { settingsFor, applySettings } from './src/game-settings.js'
