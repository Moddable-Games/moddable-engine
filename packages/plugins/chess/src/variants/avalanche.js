// Avalanche Chess (Ralph Betza, 1977). Each turn is a chess move and then a
// push: one of the opponent's pawns goes one square forward, toward the player
// pushing it. The push is obligatory unless no opponent pawn has a clear square
// ahead of it. A push that leaves the pusher's own king in check loses at
// once, as does a push whose promotion checks the pusher.
// Source: chessvariants.com/mvopponent.dir/avalanche.html

// "The pawn's owner chooses what piece it promotes to." The owner is not the
// player on move, so the choice is made for them, as they would make it: a
// piece that checks the pusher, if one does, since that wins outright, and
// otherwise a Queen.
const PROMOTION_CHOICES = ['queen', 'knight', 'rook', 'bishop']

function pushes(board, pusher, { topology, getCell, allPositions, pawnConfig }) {
  if (!pawnConfig) return []
  const owner = 1 - pusher
  const out = []
  for (const from of allPositions()) {
    const cell = getCell(board, from)
    if (!cell || cell.type !== 'pawn' || cell.owner !== owner) continue
    const to = topology.step(from, pawnConfig.forwardDir[owner])
    if (to === null || to === undefined || to < 0) continue
    if (getCell(board, to) !== null) continue
    out.push({ action: 'push', from, to })
  }
  return out
}

export const avalanche = {
  key: 'avalanche',
  slug: 'avalanche',

  // The push is the pusher's alone. Asked for the other side's moves while a
  // push was pending (the win check asks whether the opponent can move), the
  // filter offered it pushes too, found none, and the game was called a
  // stalemate and drawn with moves still to play.
  moveFilter(moves, state, ctx) {
    const pushing = state._pushPhase && (state._pusher === undefined || state._pusher === null || ctx?.currentPlayer === state._pusher)
    if (pushing) return moves.filter(m => m.action === 'push')
    return moves.filter(m => m.action !== 'push')
  },

  // Hold the turn open for the push, unless there is nothing to push.
  turnLogic(ctx) {
    if (ctx.slice._pushPhase) return false
    if (!pushes(ctx.slice.board, ctx.playerIdx, ctx).length) return false
    ctx.slice._pushPhase = true
    ctx.slice._pusher = ctx.playerIdx
    return true
  },

  actions: {
    push: {
      // A push may expose the pusher's king; that is legal, and it loses.
      skipsCheckFilter: true,
      continuesTurn: false,
      generate(slice, playerIdx, ctx) {
        if (!slice._pushPhase) return []
        return pushes(slice.board, playerIdx, ctx)
      },
      apply(move, { board, playerIdx, getCell, setCell, pawnConfig, isInCheck }) {
        const pawn = getCell(board, move.from)
        setCell(board, move.from, null)
        setCell(board, move.to, pawn)
        const promotes = pawnConfig?.promotionCells?.[pawn.owner]?.has(move.to)
        if (promotes) {
          const checking = PROMOTION_CHOICES.find(type => {
            setCell(board, move.to, { ...pawn, type, wasPromoted: true })
            return isInCheck(board, playerIdx)
          })
          setCell(board, move.to, { ...pawn, type: checking || 'queen', wasPromoted: true })
        }
        const sliceKeys = { _pushPhase: false, _pusher: null }
        if (isInCheck(board, playerIdx)) sliceKeys._pushLost = playerIdx
        return { board, sliceKeys }
      },
    },
  },

  winCondition(slice) {
    if (slice._pushLost === undefined) return null
    return 1 - slice._pushLost
  },
}
