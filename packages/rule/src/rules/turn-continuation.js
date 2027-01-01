// How many moves make a turn.
//
// One rule for every game where a player moves more than once before passing
// the turn: Progressive chess (1, 2, 3, ... moves, growing every turn at the
// table), Marseillais (two a turn, White's first turn one), Progressive
// Italian, Berserk (a check earns one more move), and any game of the same
// shape on any board.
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
//   earns       how many more moves a marked move earns (Berserk: 1). An
//               earned move earns nothing itself, and when no earned move can
//               be made the turn ends (the earned moves are forfeited)
//   earnedBy    'other': an earned move must be made by a piece that did not
//               earn it; 'any' (the default)
//   earnedMarked 'forbidden': an earned move may not itself be marked;
//               'allowed' (the default)
//   stuck       what happens when the seat to move, partway through its
//               turn, has no move it may make: 'draw' (Progressive: "If,
//               during their turn, a player has no legal moves but is not in
//               check, the game is a draw by progressive stalemate"). Unset,
//               the rule says nothing and the game's own endings decide
//
// What the game supplies:
//
//   marked(move, state, ctx)     whether a move, from `state`, is the kind the
//                                settings speak of (chess: it gives a check
//                                the opponent was not already under)
//   earners(state, earning, ctx) for earnedBy: where the pieces that earned the
//                                moves stand, after `earning` was made
//                                (chess: the piece that moved and every piece
//                                giving check)
//   mover(move)                  for earnedBy: where a move's piece stands
//   movesFor(state, seat, ctx)   for earns: the seat's moves before this rule
//                                filters them, to see whether any earned move
//                                is possible
//
// The rule keeps its count in `_turn` ({ number, moves }: the turns completed
// at the table, and the moves made in the turn under way; with `extra` and
// `earning` while earned moves are owed), and owns it: a plugin composing this
// rule must not write it.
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
  const earns = config.earns || 0
  if (!Number.isInteger(earns) || earns < 0) throw new Error(`turn.continuation: earns must be a whole number, not "${config.earns}"`)
  const earnedBy = config.earnedBy || 'any'
  if (earnedBy !== 'any' && earnedBy !== 'other') throw new Error(`turn.continuation: earnedBy must be "any" or "other", not "${earnedBy}"`)
  const earnedMarked = config.earnedMarked || 'allowed'
  if (earnedMarked !== 'allowed' && earnedMarked !== 'forbidden') throw new Error(`turn.continuation: earnedMarked must be "allowed" or "forbidden", not "${earnedMarked}"`)

  const stuck = config.stuck || null
  if (stuck !== null && stuck !== 'draw') throw new Error(`turn.continuation: stuck must be "draw", not "${stuck}"`)

  const isMarked = (move, state, ctx) => Boolean(config.marked && config.marked(move, state, ctx))
  // Whether the turn under way is in its earned moves.
  const earning = (turn, seat) => Boolean(turn.extra) && turn.moves >= allowed(turn.number, seat)
  function mayBeEarned(move, state, ctx, turn) {
    if (earnedMarked === 'forbidden' && isMarked(move, state, ctx)) return false
    if (earnedBy === 'other' && config.earners(state, turn.earning, ctx).includes(config.mover(move))) return false
    return true
  }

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
      earns: { type: 'number', default: 0 },
      earnedBy: { type: 'string', default: 'any', enum: ['any', 'other'] },
      earnedMarked: { type: 'string', default: 'allowed', enum: ['allowed', 'forbidden'] },
      stuck: { type: 'string', default: null, enum: ['draw'] },
      marked: { type: 'function', default: null },
      earners: { type: 'function', default: null },
      mover: { type: 'function', default: null },
      movesFor: { type: 'function', default: null },
    },

    hooks: {
      init() {
        return { _turn: { number: 0, moves: 0 } }
      },

      // Asked after a move, of the seat that made it: partway through its
      // turn that seat moves again, and a seat with nothing it may move is
      // stuck. A turn's first move is the game's own stalemate to judge.
      // The AI's quick test has no full state to list moves from, and leaves
      // the position to the search's own reading of a seat with no move.
      checkWin(state, ctx) {
        if (!stuck || !config.movesFor || !ctx.fullState) return null
        if (turnOf(state).moves === 0) return null
        const moves = this.moveFilter(config.movesFor(state, ctx.playerIndex, ctx), state, ctx)
        return moves.length ? null : stuck
      },

      moveFilter(legal, state, ctx) {
        const turn = turnOf(state)
        if (earning(turn, ctx.playerIndex)) return legal.filter(move => mayBeEarned(move, state, ctx, turn))
        if (early !== 'forbidden') return legal
        if (turn.moves + 1 >= allowed(turn.number, ctx.playerIndex)) return legal
        return legal.filter(move => !isMarked(move, state, ctx))
      },

      // `ctx.before` is the state the move was made from.
      afterMove(move, state, ctx) {
        const seat = ctx.playerIndex
        const turn = turnOf(ctx.before)
        const made = turn.moves + 1
        const marked = (early === 'ends' || earns) && isMarked(move, ctx.before, ctx)
        const ended = { _turn: { number: turn.number + 1, moves: 0 } }
        if (early === 'ends' && marked) return ended
        const earned = earns && marked && !earning(turn, seat) ? earns : 0
        const extra = (turn.extra || 0) + earned
        if (made >= allowed(turn.number, seat) + extra) return ended
        const next = { number: turn.number, moves: made }
        if (!extra) return { _turn: next }
        Object.assign(next, { extra, earning: earned ? move : turn.earning })
        // Earned moves no move can take are forfeited.
        if (earning(next, seat) && !config.movesFor(state, seat, ctx).some(m => mayBeEarned(m, state, ctx, next))) return ended
        return { _turn: next }
      },

      continueTurn(move, state) {
        return turnOf(state).moves > 0
      },
    },
  }
}
