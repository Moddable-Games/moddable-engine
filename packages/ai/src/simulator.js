export function createSimulator(plugin, opts = {}) {
  const playerCount = opts.playerCount || 2
  // A plugin may know how to score its own positions. Go, chess and the rest
  // register an evaluator by family name in the composition root; a family that
  // needs its own board geometry to evaluate at all - which is every connection
  // game - cannot, because the geometry lives in the plugin instance. Reading it
  // off the plugin costs nothing and closes that gap.
  const seatEvaluate = opts.evaluate
    || (typeof plugin?.evaluate === 'function' ? (state, playerIndex) => plugin.evaluate(state, playerIndex) : null)
  const playerNames = opts.playerNames || null
  // The seats' order of play, where the game declares one: Gygax Chess for
  // Four plays South, West, North, East, which is seats 0, 3, 1, 2. A search
  // that took seat numbers for the order played the wrong seat next at three
  // plies in four (engine#266).
  const cycle = Array.isArray(opts.turnOrder?.cycle) && opts.turnOrder.cycle.length ? opts.turnOrder.cycle : null
  // Partners, where seats play in teams: [[0, 3], [1, 2]].
  const teams = Array.isArray(opts.teams) && opts.teams.length ? opts.teams : null

  // A position scored for a seat's team, own team less the others. The
  // evaluators score a seat as "mine less everyone else's", e(p) = 2m(p) - M
  // over the seats' values m and their total M, so a partner's pieces counted
  // against the seat, and its score rose when its partner lost a piece
  // (engine#271). Asking each seat gives M back, since the e(q) sum to
  // (2 - N)M, and with it every m(q).
  function teamEvaluate(state, playerIndex) {
    const scores = []
    for (let seat = 0; seat < playerCount; seat++) scores.push(seatEvaluate(state, seat))
    const total = scores.reduce((sum, value) => sum + value, 0) / (2 - playerCount)
    const team = teamIn(state, playerIndex)
    let score = 0
    for (let seat = 0; seat < playerCount; seat++) {
      const value = (scores[seat] + total) / 2
      score += team.includes(seat) ? value : -value
    }
    return score
  }
  const evaluate = seatEvaluate && teams && playerCount > 2 ? teamEvaluate : seatEvaluate

  // A seat's partners, while a seat of another side stands. Once every other
  // side is out of `state`, partners are rivals: the only wins left are a
  // seat's own (Chaturaji: "If you still keep your own King, and take the
  // other Kings", the ally's among them). Still played as one side, allies
  // left alone on the board never took each other's King, and the game ran
  // to its move limit.
  function teamIn(state, seat) {
    const team = teams ? teams.find(members => members.includes(seat)) : null
    if (!team) return [seat]
    if (!state || typeof plugin?.seatOut !== 'function') return team
    for (let other = 0; other < playerCount; other++) {
      if (!team.includes(other) && !plugin.seatOut(state, other)) return team
    }
    // The move that put the last of them out may have won the game for the
    // side (Los Alamos Vierschach): partners share that win. Read as rivals
    // there, the search scored its own side's win as a loss.
    return gameOverAt(state, seat) ? team : [seat]
  }
  // Whether a position is a game the side has just won, not one played on.
  function gameOverAt(state, seat) {
    const result = checkWinOnly(state, seat)
    return result !== null && result !== undefined && !(typeof result === 'object' && 'eliminate' in result && !Array.isArray(result.team))
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state))
  }

  // Who commands whose army, and who is out, as the game stood when the
  // search began (`setPlayers`). A seat the game has handed another's army
  // (Chaturaji's throne, Djambi's chief) moves those pieces too; without this
  // the search saw none of them and, with no army of its own, no move at all.
  let rootPlayers = null
  function setPlayers(players) {
    rootPlayers = players && (players.controlledBy || players.eliminated)
      ? { controlledBy: players.controlledBy || undefined, eliminated: players.eliminated || [] }
      : null
  }
  function getFullState(slice, currentIndex) {
    return { __players: { currentIndex, count: playerCount, ...rootPlayers }, [plugin.sliceName]: slice }
  }

  function getLegalMoves(state, playerIndex) {
    const full = getFullState(state, playerIndex)
    return plugin.getLegalMoves(state, full)
  }

  // The moves a search looks at below its root. A plugin may offer them
  // before they are tested for leaving its own royal piece attacked
  // (`pseudoLegalMoves`), where that testing costs more than the search it
  // serves: a move that loses the royal is then lost on the next ply, when
  // the royal is taken. The root is always searched from the legal moves.
  const searchMoves = typeof plugin?.pseudoLegalMoves === 'function'
    ? (state, playerIndex) => plugin.pseudoLegalMoves(state, getFullState(state, playerIndex))
    : getLegalMoves

  // A move whose result is left to chance (a throw of the dice) and what can
  // come of it, as the plugin says (`chanceOutcomes(move, slice, full)`: each
  // outcome as a move that plays it, with its `probability`). null for a move
  // the player decides alone, or where the plugin does not say.
  const chanceOutcomes = typeof plugin?.chanceOutcomes === 'function'
    ? (state, move, playerIndex) => {
      const outcomes = plugin.chanceOutcomes(move, state, getFullState(state, playerIndex))
      return outcomes && outcomes.length ? outcomes : null
    }
    : null

  // The search used to deep-copy the whole slice before every simulated move,
  // defending against a plugin that writes to the state it is handed. None of
  // them do: `applymove-is-pure.test.js` plays every playable variant and fails
  // if the slice a plugin was given comes back changed. A plugin that has been
  // held to that says so with `pureApplyMove`, and one that has not keeps the
  // copy.
  //
  // `structuredClone` was measured as a replacement and is SLOWER than the JSON
  // round trip on slices this small, between 0.3x and 1.8x depending on the
  // family. The saving is in not copying at all.
  const clonesDefensively = plugin?.pureApplyMove !== true

  function applyMove(state, move, playerIndex) {
    const working = clonesDefensively ? cloneState(state) : state
    const full = getFullState(working, playerIndex)
    const result = plugin.applyMove(move, working, full)

    if (result && typeof result === 'object' && 'state' in result) {
      return {
        state: result.state,
        continueTurn: !!result.continueTurn,
      }
    }

    return {
      state: result,
      continueTurn: false,
    }
  }

  const hasMakeUnmake = false

  function makeMove(state, move, playerIndex) {
    return plugin.searchMakeMove(state, move, playerIndex)
  }

  function unmakeMove(state, move, undo) {
    plugin.searchUnmakeMove(state, move, undo)
  }

  // Whether the game is won, asked the way the game asks it: the move pipeline
  // calls checkWin before the turn passes, so `currentIndex` is the player who
  // just moved, and a plugin answers from that side - draughts asks whether the
  // mover's opponent has a move left. Asked from the side about to move, the
  // question was about the wrong player: a draughts position won by leaving the
  // opponent no move read as a draw, and the search walked past it.
  //
  // `scoring` means the game ends by counting the board. The evaluator counts
  // it where there is one; otherwise it is scored as a draw, not as a win for
  // seat 0, which is what reading a seat number out of the word gave.
  function winnerAfter(state, mover) {
    if (!plugin.checkWin || mover === undefined || mover === null) return null
    const result = plugin.checkWin(state, getFullState(state, mover))
    if (result === null || result === undefined) return null
    if (result === 'scoring') {
      if (!evaluate) return 'draw'
      const score = evaluate(state, mover)
      if (!Number.isFinite(score) || score === 0) return 'draw'
      return score > 0 ? mover : nextPlayer(mover, false)
    }
    return result
  }

  // `mover` is who made the move that reached `state`; without it, the player
  // before `playerIndex` in turn order.
  function checkTerminal(state, playerIndex, mover = previousPlayer(playerIndex)) {
    const winner = winnerAfter(state, mover)

    if (winner !== null && winner !== undefined) {
      const winnerIndex = winner === 'draw' ? null : parseWinnerIndex(winner)
      return { over: true, winner, winnerIndex, score: scoreFromWinner(winner, playerIndex) }
    }

    const moves = getLegalMoves(state, playerIndex)
    if (moves.length === 0) {
      return { over: true, winner: null, score: 0 }
    }

    return { over: false, winner: null, score: null }
  }

  // What it means for `playerIndex` to have no move, asked of the game the way
  // the move pipeline asks it, from the side that just moved: 1 if the seat
  // wins by it, -1 if it loses, 0 for a draw, null if the game does not say.
  // Without this the search read every position without a move as checkmate
  // or a drawn stalemate, and a game where a side left without a move has lost
  // (Surakarta, a side whose last piece is taken) read as a draw.
  function noMovesOutcome(state, playerIndex) {
    const winner = winnerAfter(state, previousPlayer(playerIndex))
    if (winner === null || winner === undefined) return null
    return scoreFromWinner(winner, playerIndex)
  }

  function checkWinOnly(state, playerIndex) {
    if (!plugin.checkWin) return null
    const full = getFullState(state, playerIndex)
    return plugin.checkWin(state, full)
  }

  function evaluatePosition(state, playerIndex) {
    let score = 0
    if (evaluate) {
      score = evaluate(state, playerIndex)
    } else {
      const terminal = checkTerminal(state, playerIndex)
      if (terminal.over) return terminal.score
    }
    score += pseudoMobility(state, playerIndex)
    return score
  }

  function pseudoMobility(state, playerIndex) {
    const board = state.board
    if (!board || !Array.isArray(board)) return 0
    const size = board.length
    const cols = state._cols || state.cols || Math.round(Math.sqrt(size))
    const rows = size / cols
    let myMobility = 0
    let oppMobility = 0
    for (let i = 0; i < size; i++) {
      const piece = board[i]
      if (!piece) continue
      const r = Math.floor(i / cols), c = i % cols
      const count = pseudoReach(piece.type, r, c, rows, cols, board, piece.owner)
      if (piece.owner === playerIndex) myMobility += count
      else oppMobility += count
    }
    return (myMobility - oppMobility) * 3
  }

  function pseudoReach(type, r, c, rows, cols, board, owner) {
    switch (type) {
      case 'pawn': return 2
      case 'knight': {
        let n = 0
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
          const nr = r + dr, nc = c + dc
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) n++
        }
        return n
      }
      case 'king': return 8
      case 'rook': case 'chariot': case 'lance':
        return slideCount(r, c, rows, cols, board, [[0,1],[0,-1],[1,0],[-1,0]])
      case 'bishop': case 'fil':
        return slideCount(r, c, rows, cols, board, [[1,1],[1,-1],[-1,1],[-1,-1]])
      case 'queen': case 'chancellor': case 'archbishop': case 'amazon':
        return slideCount(r, c, rows, cols, board, [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]])
      case 'gold': case 'silver': return 6
      default: return 4
    }
  }

  function slideCount(r, c, rows, cols, board, dirs) {
    let count = 0
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc
      while (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        count++
        if (board[nr * cols + nc]) break
        nr += dr; nc += dc
      }
    }
    return count
  }

  // A seat the game has put out (`seatOut(slice, seat)`: a chess army that
  // has left the board) has no turn, and the game passes over it. Without
  // this the search gave such a seat its turn: it had no move, the position
  // scored as a draw, and in Los Alamos Vierschach, once one army was gone,
  // every line the other side could play read as drawn.
  const seatOut = typeof plugin?.seatOut === 'function' ? plugin.seatOut : null
  const stepAfter = (playerIndex) => (cycle && cycle.includes(playerIndex)
    ? cycle[(cycle.indexOf(playerIndex) + 1) % cycle.length]
    : (playerIndex + 1) % playerCount)
  const stepBefore = (playerIndex) => (cycle && cycle.includes(playerIndex)
    ? cycle[(cycle.indexOf(playerIndex) + cycle.length - 1) % cycle.length]
    : (playerIndex + playerCount - 1) % playerCount)
  const skippingOut = (step, playerIndex, state) => {
    let seat = step(playerIndex)
    if (!seatOut || !state) return seat
    for (let i = 0; i < playerCount && seat !== playerIndex && seatOut(state, seat); i++) seat = step(seat)
    return seat
  }

  function nextPlayer(playerIndex, continueTurn, state) {
    if (continueTurn) return playerIndex
    return skippingOut(stepAfter, playerIndex, state)
  }

  function previousPlayer(playerIndex, state) {
    return skippingOut(stepBefore, playerIndex, state)
  }

  // Whether two seats play for one side: the same seat, or partners.
  function sameSide(a, b, state) {
    return a === b || teamIn(state, a).includes(b)
  }

  // What the game says has happened after `mover`'s move, as the game says
  // it: a seat, a seat's name, 'draw', `{ eliminate }` for seats knocked out
  // of a game that goes on, or `{ team }` for partners who have won. A score
  // from the mover's side cannot carry the difference between a seat
  // eliminated and the game ended, which a game of more than two needs.
  function outcomeAfter(state, mover) {
    const result = plugin.checkWinConditionOnly
      ? plugin.checkWinConditionOnly(state, mover)
      : winnerAfter(state, mover)
    if (result === null || result === undefined) return null
    if (result === 'draw' || typeof result === 'object') return result
    return parseWinnerIndex(result)
  }

  function scoreFromWinner(winner, playerIndex) {
    if (winner === 'draw') return 0
    const winnerIdx = parseWinnerIndex(winner)
    if (winnerIdx === playerIndex) return 1
    return -1
  }

  function parseWinnerIndex(winner) {
    if (typeof winner === 'number') return winner

    const name = String(winner)
    if (playerNames) {
      const named = playerNames.indexOf(name)
      if (named !== -1) return named
    }

    const match = name.match(/(\d+)/)
    if (match) return parseInt(match[1], 10) - 1
    return 0
  }

  const positionKey = plugin.positionKey
    ? (state, playerIndex) => plugin.positionKey(state, playerIndex)
    : null

  const isInCheck = plugin.isInCheck
    ? (state, playerIndex) => plugin.isInCheck(state.board, playerIndex)
    : null

  // A plugin with a cheap win test of its own (chess) is asked that; any other
  // is asked its checkWin from the mover's side. Only chess had the former, so
  // minimax saw a win in chess and nowhere else.
  const checkWinConditionOnly = plugin.checkWinConditionOnly
    ? (state, playerIndex) => {
        const result = plugin.checkWinConditionOnly(state, playerIndex)
        if (result === null || result === undefined) return null
        return { over: true, score: scoreFromWinner(result, playerIndex) }
      }
    : plugin.checkWin
      ? (state, mover) => {
          const result = winnerAfter(state, mover)
          if (result === null || result === undefined) return null
          return { over: true, score: scoreFromWinner(result, mover) }
        }
      : null

  return {
    getLegalMoves,
    searchMoves,
    chanceOutcomes,
    applyMove,
    checkTerminal,
    noMovesOutcome,
    evaluatePosition,
    nextPlayer,
    previousPlayer,
    setPlayers,
    sameSide,
    outcomeAfter,
    teams,
    cloneState,
    positionKey,
    isInCheck,
    checkWinConditionOnly,
    hasMakeUnmake,
    makeMove: hasMakeUnmake ? makeMove : null,
    unmakeMove: hasMakeUnmake ? unmakeMove : null,
    playerCount,
    playerNames,
    plugin,
  }
}
