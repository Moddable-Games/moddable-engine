// How many moves make a turn.
//
// One rule for every game where a player moves more than once before passing
// the turn: Progressive chess (1, 2, 3, ... moves, growing every turn at the
// table), Marseillais (two a turn, White's first turn one), Progressive
// Italian, and any game of the same shape on any board.
//
//   moves       a number; a list with one number per seat (Monster chess:
//               [2, 1], White two, Black one); or 'grows': the first turn of
//               the game is one move, the next two, and so on, counting every
//               turn at the table
//   firstTurn   the number of moves in the game's opening turn, where it
//               differs (Marseillais: 1)
//   early       what a move that the game says ends a turn does before the
//               turn's last move:
//                 'ends'       it ends the turn there (Progressive: a check)
//                 'forbidden'  it may only be the last move (Italian: no
//                              check until the final move of the turn)
//                 'none'       nothing (the default)
//
// What the game supplies:
//
//   endsTurn(move, state, ctx)   whether a move, from `state`, is one that ends
//                                a turn early (chess: it gives check)
//
// The rule keeps its count in `_turn` ({ number, moves }: the turns completed
// at the table, and the moves made in the turn under way), and owns it: a
// plugin composing this rule must not write it.
export function createTurnContinuationRule(config = {}) {
  const early = config.early || 'none'
  if (!['ends', 'forbidden', 'none'].includes(early)) throw new Error(`turn.continuation: early must be "ends", "forbidden" or "none", not "${early}"`)
  const count = (n) => Number.isInteger(n) && n > 0
  const moves = config.moves
  if (moves !== undefined && moves !== 'grows' && !count(moves) && !(Array.isArray(moves) && moves.length && moves.every(count))) {
    throw new Error(`turn.continuation: moves must be a whole number, one per seat, or "grows", not "${moves}"`)
  }

  const turnOf = (state) => (state && state._turn) || { number: 0, moves: 0 }
  // The number of moves `seat` makes in turn `number` (0 is the game's first).
  function allowed(number, seat) {
    if (number === 0 && config.firstTurn) return config.firstTurn
    if (moves === 'grows') return number + 1
    if (Array.isArray(moves)) return moves[seat] ?? 1
    return moves || 1
  }
  const ends = (move, state, ctx) => Boolean(config.endsTurn && config.endsTurn(move, state, ctx))

  return {
    id: 'turn.continuation',
    description: 'A turn is several moves: a fixed number, or one more each turn.',
    category: 'turn',
    requires: [],
    topologyNeeds: [],
    owns: ['_turn'],

    configSchema: {
      moves: { type: 'number', default: 1 },  // or one per seat, or 'grows'
      firstTurn: { type: 'number', default: null },
      early: { type: 'string', default: 'none', enum: ['ends', 'forbidden', 'none'] },
      endsTurn: { type: 'function', default: null },
    },

    hooks: {
      init() {
        return { _turn: { number: 0, moves: 0 } }
      },

      moveFilter(legal, state, ctx) {
        if (early !== 'forbidden') return legal
        const turn = turnOf(state)
        if (turn.moves + 1 >= allowed(turn.number, ctx.playerIndex)) return legal
        return legal.filter(move => !ends(move, state, ctx))
      },

      // `ctx.before` is the state the move was made from.
      afterMove(move, state, ctx) {
        const turn = turnOf(ctx.before)
        const made = turn.moves + 1
        const endedEarly = early === 'ends' && ends(move, ctx.before, ctx)
        if (made < allowed(turn.number, ctx.playerIndex) && !endedEarly) return { _turn: { number: turn.number, moves: made } }
        return { _turn: { number: turn.number + 1, moves: 0 } }
      },

      continueTurn(move, state) {
        return turnOf(state).moves > 0
      },
    },
  }
}
