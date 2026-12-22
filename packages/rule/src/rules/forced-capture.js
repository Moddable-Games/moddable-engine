// Captures are compulsory: when any legal move captures, only captures may be
// played. Draughts, Fanorona and the antichess family all play it; each says
// how its moves are read:
//
//   captureDetector(move, state, ctx)  whether a move captures (default: it
//                                      lists `captures`)
//   maximalCapture                     only the most valuable captures may be
//                                      played
//   captureValue(move, state, ctx)     what a capture is worth for that
//                                      (default: `captureCount`, else 1)
//   tiebreaks                          functions (captures, state, ctx) applied
//                                      in order after the maximal rule, each
//                                      narrowing the captures left
//   appliesWhen(state, ctx)            when the duty holds at all (default:
//                                      always); draughts lifts it mid-chain,
//                                      where the chain's own rules decide
export function createForcedCaptureRule(config = {}) {
  const isCapture = config.captureDetector || defaultCaptureDetector
  const valueOf = config.captureValue || ((move) => move.captureCount || 1)
  const applies = config.appliesWhen || (() => true)
  const tiebreaks = config.tiebreaks || []

  return {
    id: 'forced-capture',
    description: 'When a capture can be made, one must be; optionally the one that takes the most.',
    category: 'constraint',
    requires: [],
    topologyNeeds: [],

    configSchema: {
      captureDetector: { type: 'function', default: null },
      maximalCapture: { type: 'boolean', default: false },
      captureValue: { type: 'function', default: null },
      tiebreaks: { type: 'functions', default: [] },
      appliesWhen: { type: 'function', default: null },
    },

    hooks: {
      moveFilter(moves, state, ctx) {
        if (!applies(state, ctx)) return moves
        let captures = moves.filter(m => isCapture(m, state, ctx))
        if (captures.length === 0) return moves

        if (config.maximalCapture) {
          const best = Math.max(...captures.map(m => valueOf(m, state, ctx)))
          captures = captures.filter(m => valueOf(m, state, ctx) >= best)
        }
        for (const tiebreak of tiebreaks) captures = tiebreak(captures, state, ctx)

        return captures
      },
    },
  }
}

function defaultCaptureDetector(move) {
  return move.captures && move.captures.length > 0
}
