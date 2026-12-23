// A seat wins when a counter it owns reaches a threshold.
//
// Three chess variants implemented this as three JavaScript modules that were
// identical apart from one integer - and that integer, `checkThreshold`, was
// already declared in each variant's frontmatter. So the JS existed to restate
// a value the corpus already carried (engine#88).
//
// The counter itself is not this rule's business. Something else increments it
// (the chess plugin counts checks in its own applyMove, gated on
// `checkThreshold` being configured); this rule only reads it and decides.
// That split is deliberate: counting a check needs to know what a check is,
// which is a chess question, while "first to N wins" is not.
//
// Which is why it generalises: any count a game keeps, in either direction.
//
// It tells the AI how far each seat has come (`evaluate`): reaching the
// threshold is worth REACHED, so each count is worth REACHED / threshold
// (400 a check in Three-check).
const REACHED = 1200
export function createThresholdWinRule(config = {}) {
  const counterKey = config.counter || 'checkCount'
  const threshold = config.threshold
  const direction = config.direction === 'below' ? 'below' : 'above'

  return {
    id: 'win.threshold',
    description: 'A counter the game keeps reaching a figure ends the game.',
    category: 'terminal',
    requires: [],
    topologyNeeds: [],
    // The count is the game's: it says which one (chess: checks, Go: captures).
    gameSupplies: ['counter'],

    configSchema: {
      counter: { type: 'string', default: 'checkCount' },
      threshold: { type: 'number', default: null },
      direction: { type: 'string', default: 'above' },
    },

    hooks: {
      evaluate(state, ctx) {
        const counts = state && state[counterKey]
        if (!counts || !threshold) return 0
        const sign = direction === 'below' ? -1 : 1
        let score = 0
        for (const [seat, value] of Object.entries(counts)) {
          if (typeof value !== 'number') continue
          score += (Number(seat) === ctx.playerIndex ? 1 : -1) * sign * value * (REACHED / threshold)
        }
        return score
      },

      checkWin(state, ctx) {
        if (threshold === undefined || threshold === null) return null
        const counts = state && state[counterKey]
        if (!counts) return null

        // Seats are the counter's own keys rather than a player count, so a
        // three-seat game needs no extra configuration and a counter that only
        // tracks one seat does not report the others as being at zero.
        for (const [seat, value] of Object.entries(counts)) {
          if (typeof value !== 'number') continue
          const reached = direction === 'below' ? value <= threshold : value >= threshold
          if (reached) return Number(seat)
        }
        return null
      },
    },
  }
}
