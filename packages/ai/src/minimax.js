import { algebraicToIndex } from '../../topologies/grid/index.js'

const TT_EXACT = 0
const TT_LOWER = 1
const TT_UPPER = 2
const TT_SIZE = 1 << 18

const PIECE_ORDER = { pawn: 100, knight: 320, bishop: 330, rook: 500, queen: 900, king: 20000, archbishop: 650, chancellor: 830 }

function historyIndex(move) {
  const from = (move.from !== undefined ? move.from : 0) & 63
  const to = (move.to !== undefined ? move.to : 0) & 63
  return (from << 6) | to
}

// `nodes` is each level's budget when the search runs `deterministic`: the
// same position, seed and budget give the same move on any machine, where a
// time budget gives whatever that machine had time for. A puzzle's measured
// difficulty (engine#178) is only a measurement if it can be taken again.
const DIFFICULTIES = {
  beginner: { timeMs: 200, maxDepth: 2, topN: 5, spread: 0.5, nodes: 2000 },
  easy: { timeMs: 400, maxDepth: 3, topN: 4, spread: 1.0, nodes: 8000 },
  medium: { timeMs: 800, maxDepth: 5, topN: 3, spread: 1.0, nodes: 30000 },
  hard: { timeMs: 1500, maxDepth: 7, topN: 2, spread: 0, nodes: 100000 },
  expert: { timeMs: 3000, maxDepth: 50, topN: 1, spread: 0, nodes: 300000 },
}

export function createMinimax(simulator, opts = {}) {
  const difficulty = opts.difficulty || 'medium'
  const config = DIFFICULTIES[difficulty] || opts
  const maxDepth = opts.depth || config.maxDepth || 5
  const timeMs = opts.timeLimit || config.timeMs || 800
  const topN = opts.topN !== undefined ? opts.topN : config.topN || 1
  const spread = opts.spread !== undefined ? opts.spread : config.spread || 0
  // How big a small mistake is, in the game's own evaluation: the spread
  // weighs moves this far apart as a pawn's difference is weighed in chess.
  // A game that counts in other units says so (`evaluationScale`); the
  // Landlord's Game counts money, and at 100 easy turned down a lot worth
  // buying a third of the time.
  const mistakeScale = simulator.plugin?.evaluationScale > 0 ? simulator.plugin.evaluationScale : 100
  const boardSizeLimit = opts.boardSizeLimit !== undefined ? opts.boardSizeLimit : true
  const deterministic = !!opts.deterministic
  const nodeBudget = opts.nodes || config.nodes || 30000
  const random = opts.random || Math.random

  const orderMoves = opts.orderMoves || null
  // A game whose moves take pieces other than the one they land on says
  // which moves capture (`isCapture(move, board)` on its plugin): Tenjiku's
  // Fire Demon burns its neighbours from an empty square, and a Lion takes
  // on the square it steps through. Quiescence reads only captures, and it
  // had read neither.
  const pluginIsCapture = simulator.plugin && typeof simulator.plugin.isCapture === 'function'
    ? (move, board) => simulator.plugin.isCapture(move, board)
    : null
  const isCapture = opts.isCapture || pluginIsCapture || defaultIsCapture
  const openingBook = opts.openingBook || null

  let tt = new Array(TT_SIZE).fill(null)
  let ttGeneration = 0
  let deadline = 0
  let nodesSearched = 0
  // What the last search did, for anyone measuring it (engine#265): the
  // deepest iteration it finished, the deepest it started, how many of the
  // root moves the deepest started one scored, how long it took, and how the
  // move was chosen: 'book', 'only' (a single legal move), 'search',
  // 'partial' when the first iteration scored only some of the moves, or
  // 'unscored' when it scored none.
  let lastSearch = null

  // Whether the search has spent its budget: wall-clock time in play, nodes
  // when deterministic.
  function outOfBudget() {
    return deterministic ? nodesSearched >= nodeBudget : Date.now() >= deadline
  }

  // Whether a search below the root stopped short for want of budget, which
  // leaves the score it returned half-made. Asked inside the search, where
  // stopping is what the answer leads to; a search that finished just as the
  // budget ran out is complete and is not marked.
  let cutShort = false
  function spent() {
    if (!outOfBudget()) return false
    cutShort = true
    return true
  }

  const killers = new Array(64).fill(null).map(() => [null, null])
  const history = new Int32Array(4096)

  function resetSearchState() {
    for (let i = 0; i < 64; i++) { killers[i][0] = null; killers[i][1] = null }
    history.fill(0)
  }

  function probeBook(state, playerIndex, moves) {
    if (!openingBook || !simulator.positionKey) return null
    const key = simulator.positionKey(state, playerIndex)
    const entries = openingBook[key]
    if (!entries || entries.length === 0) return null
    const notation = entries[Math.floor(random() * entries.length)]
    const cols = simulator.cols || 8
    const rows = simulator.rows || 8
    const from = algebraicToIndex(notation.slice(0, 2), rows, cols)
    const to = algebraicToIndex(notation.slice(2, 4), rows, cols)
    const promo = notation.length > 4 ? notation[4] : null
    for (const m of moves) {
      if (m.from === from && m.to === to) {
        if (promo && m.promotion !== promo) continue
        return m
      }
    }
    return null
  }

  function search(state, playerIndex) {
    ttGeneration++
    const started = Date.now()
    deadline = started + timeMs
    nodesSearched = 0
    resetSearchState()
    lastSearch = { depthCompleted: 0, depthStarted: 0, rootMoves: 0, rootScored: 0, elapsedMs: 0, chosenBy: null }
    const finish = (move, chosenBy) => {
      lastSearch.elapsedMs = Date.now() - started
      lastSearch.chosenBy = chosenBy
      return move
    }

    const useMakeUnmake = simulator.hasMakeUnmake
    const scratch = useMakeUnmake ? simulator.cloneState(state) : state

    let moves
    try {
      moves = simulator.getLegalMoves(scratch, playerIndex)
    } catch (e) {
      return null
    }
    if (!moves || moves.length === 0) return null
    lastSearch.rootMoves = moves.length
    if (moves.length === 1) return finish(moves[0], 'only')

    const bookMove = probeBook(scratch, playerIndex, moves)
    if (bookMove) return finish(bookMove, 'book')

    const effectiveMaxDepth = getEffectiveDepth(scratch, maxDepth)
    let bestResults = moves.map(m => ({ move: m, score: -Infinity }))
    // Where the move is drawn from the best few, each of them needs its true
    // score, not alpha-beta's bound. Searched against the best so far, every
    // move worse than it came back scored level with it, a lost line
    // included, and the draw among "equals" played it: the deeper the search
    // the more lines ended decided and tied, so reading Shax's placements to
    // the end made the AI lose more. A move more than `margin` below the best
    // is weighed at under e^-10, so only that far below does a bound do.
    // A search of more than two seats has its own guard against a move that
    // loses (guardedSelect, below); given true scores, a Gygax seat's many
    // Dragon moves all ranked first and used up its scans.
    const drawing = topN > 1 && spread > 0 && !paranoid
    const margin = drawing ? 10 * spread * mistakeScale : 0

    function rootScore(move, depth, floor) {
      if (paranoid) return paranoidMoveScore(scratch, move, playerIndex, playerIndex, depth - 1, floor, Infinity, 1)
      if (useMakeUnmake && !chanceOf(scratch, move, playerIndex)) {
        const undo = simulator.makeMove(scratch, move, playerIndex)
        const nextPlayer = simulator.nextPlayer(playerIndex, false, scratch)
        const score = childScore(scratch, nextPlayer, playerIndex, playerIndex, depth - 1, floor, Infinity, 1)
        simulator.unmakeMove(scratch, move, undo)
        return score
      }
      return moveScore(scratch, move, playerIndex, playerIndex, depth - 1, floor, Infinity, 1)
    }

    for (let depth = 1; depth <= effectiveMaxDepth; depth++) {
      if (outOfBudget()) break

      const depthResults = []
      let aborted = false
      lastSearch.depthStarted = depth
      let alpha = -Infinity
      const beta = Infinity

      for (const move of orderedMoves(moves, bestResults)) {
        if (outOfBudget()) { aborted = true; break }
        cutShort = false

        // Only a move that could still be drawn needs its true score: one
        // within `margin` of the best and above the topN-th true score found
        // so far. Searched wide regardless, the opening's many near-equal
        // moves were each searched in full, and Taikyoku at easy no longer
        // finished its second depth in the time (engine#267's test). A move
        // that comes back at or below the floor is a bound; the sort is
        // stable, so it ranks after the true score it ties with.
        const drawnFrom = margin ? depthResults.map(r => r.score).sort((x, y) => y - x) : []
        const nth = drawnFrom.length >= topN ? drawnFrom[topN - 1] : -Infinity
        const score = rootScore(move, depth, margin ? Math.max(alpha - margin, nth) : alpha)
        // A budget that ran out inside this move's search left its score
        // half-made: the search returns whatever it had, 0 or the position as
        // it stands, from wherever it stopped. Kept, it was weighed against
        // scores searched to the end, and when it was the last move the whole
        // depth counted as finished.
        if (cutShort) { aborted = true; break }
        depthResults.push({ move, score })
        if (score > alpha) alpha = score
      }

      lastSearch.rootScored = depthResults.length
      if (!aborted && depthResults.length === moves.length) {
        bestResults = depthResults.sort((a, b) => b.score - a.score)
        lastSearch.depthCompleted = depth
      } else if (depth === 1 && depthResults.length) {
        // The first iteration ran out of budget part way. The moves it scored
        // are known to be as good as their scores, the rest are not known at
        // all, so the scored ones come first. Discarding them left every move
        // unscored, and the move played was whichever the list held at the
        // edge of the pool: on the largest boards the same piece shuttled
        // back and forth for thousands of plies (engine#268).
        const scored = new Set(depthResults.map(r => r.move))
        bestResults = depthResults.sort((a, b) => b.score - a.score)
          .concat(moves.filter(m => !scored.has(m)).map(m => ({ move: m, score: -Infinity })))
      }

      if (bestResults[0].score >= 90000) break
    }

    const result = paranoid
      ? guardedSelect(scratch, playerIndex, bestResults)
      : selectMove(bestResults, topN, spread)
    const chosenBy = lastSearch.depthCompleted ? 'search' : lastSearch.rootScored ? 'partial' : 'unscored'
    return finish(result || moves[0], chosenBy)
  }

  // With four seats a search two plies deep ends before the seat that moves
  // three turns on has played, so a move that lets that seat knock the
  // searcher out in one is as good as any other to it (engine#272). In Gygax
  // Chess for Four, any early move of a seat's Dragon let the seat three
  // turns on mate it at once, and four AIs lost an army in the first round.
  //
  // The move chosen is tried against every other seat's replies, each as if
  // that seat moved next: a reply after which the searcher is out, or in
  // check with no move, rules the move out and the choice is made again
  // without it. A reply found to knock the searcher out is remembered and
  // tried first against every later choice, since one threat usually answers
  // most of them; a full round of replies is tried for at most GUARD_SCANS
  // choices, and after that a choice needs only to survive the threats
  // already found. A safe first choice costs one round of replies. Where
  // nothing survives, the first choice stands.
  const GUARD_SCANS = 6
  const moveKey = (move) => JSON.stringify(move)
  function knockedOutBy(state, searcher) {
    if (!ownsPieces(state, searcher)) return true
    if (typeof simulator.isInCheck !== 'function' || !simulator.isInCheck(state, searcher)) return false
    return simulator.getLegalMoves(state, searcher).length === 0
  }
  function knocksOut(state, reply, seat, searcher) {
    const { state: next } = simulator.applyMove(state, reply, seat)
    return paranoidOutcome(next, seat, searcher) === -WIN || knockedOutBy(next, searcher)
  }
  function threatAfter(state, move, searcher, threats, scan) {
    const { state: after } = simulator.applyMove(state, move, searcher)
    for (const threat of threats) {
      if (!ownsPieces(after, threat.seat)) continue
      const reply = searchMoves(after, threat.seat).find(m => moveKey(m) === threat.key)
      if (reply && knocksOut(after, reply, threat.seat, searcher)) return threat
    }
    if (!scan) return null
    for (let seat = 0; seat < simulator.playerCount; seat++) {
      if (seat === searcher || !ownsPieces(after, seat)) continue
      for (const reply of searchMoves(after, seat)) {
        if (knocksOut(after, reply, seat, searcher)) return { seat, key: moveKey(reply) }
      }
    }
    return null
  }
  function guardedSelect(state, searcher, ranked) {
    const first = selectMove(ranked, topN, spread)
    const threats = []
    let scans = 0
    let pool = ranked
    let choice = first
    while (choice) {
      const scan = scans < GUARD_SCANS
      const threat = threatAfter(state, choice, searcher, threats, scan)
      if (!threat) return choice
      // A threat not already known was found by a full round of replies.
      if (!threats.includes(threat)) {
        threats.push(threat)
        scans++
      }
      pool = pool.filter(entry => entry.move !== choice)
      if (!pool.length) break
      choice = selectMove(pool, topN, spread)
    }
    return first
  }

  // A game of more than two seats, every seat for itself, is searched as
  // "paranoid": every other seat is taken to play against the searching seat,
  // so the search is two-sided again (the searcher against the rest) and
  // alpha-beta still prunes. Negamax flipped the score's sign at every ply,
  // which with four seats made the seat opposite an ally and scored every
  // position from whichever seat was to move (engine#266). Scores here are
  // always the searching seat's.
  //
  // A game of partners keeps negamax: their declared orders alternate the
  // sides, so its sign flips fall between partners and opponents.
  const paranoid = simulator.playerCount > 2 && !simulator.teams && typeof simulator.outcomeAfter === 'function'
  const WIN = 100000

  function ownsPieces(state, seat) {
    const board = state && state.board
    if (!board) return true
    const cells = Array.isArray(board) ? board : Object.values(board)
    return cells.some(cell => cell && cell.owner === seat)
  }

  // What a drawn end is worth to the searching seat: what it would be worth
  // were every seat still playing level. A seat's score is its own count less
  // everyone else's, so with more than two seats even a level position scores
  // below nothing, and the level score is the mean of every standing seat's
  // own (0 between two, as in negamax). A draw was scored as the position it
  // ended in, so a seat far ahead saw a stalemate as good as playing on, and
  // Gygax Chess for Four's last two armies drew at ply 1,007 with one of them
  // down to its King and a handful of pieces.
  function drawValue(state) {
    let total = 0, standing = 0
    for (let seat = 0; seat < simulator.playerCount; seat++) {
      if (!ownsPieces(state, seat)) continue
      total += simulator.evaluatePosition(state, seat)
      standing++
    }
    return standing ? total / standing : 0
  }

  // What the game's own verdict is worth to the searching seat, or null where
  // the game goes on: a seat knocked out is the end only if it is the
  // searcher.
  function paranoidOutcome(state, mover, searcher) {
    const outcome = simulator.outcomeAfter(state, mover)
    if (outcome === null || outcome === undefined) return null
    if (outcome === 'draw') return drawValue(state)
    if (typeof outcome === 'number') return outcome === searcher ? WIN : -WIN
    if (Array.isArray(outcome.team)) return outcome.team.includes(searcher) ? WIN : -WIN
    if (outcome.eliminate !== undefined) {
      const out = [].concat(outcome.eliminate)
      return out.includes(searcher) ? -WIN : null
    }
    return null
  }

  function paranoidSearch(state, current, searcher, mover, depth, alpha, beta, ply) {
    nodesSearched++
    if (spent()) return simulator.evaluatePosition(state, searcher)

    const verdict = paranoidOutcome(state, mover, searcher)
    if (verdict !== null) return verdict
    if (depth <= 0) return paranoidQuiesce(state, current, searcher, alpha, beta, 2)

    const moves = searchMoves(state, current)
    if (moves.length === 0) {
      if (current === searcher) {
        const lost = !ownsPieces(state, searcher) || (simulator.isInCheck && simulator.isInCheck(state, current))
        return lost ? -WIN : drawValue(state)
      }
      // A seat with nothing to move - knocked out, its army gone - is passed.
      return paranoidSearch(state, simulator.nextPlayer(current, false, state), searcher, mover, depth - 1, alpha, beta, ply + 1)
    }

    const safePly = ply < 64 ? ply : 63
    const maximizing = current === searcher
    let best = maximizing ? -Infinity : Infinity
    for (const move of orderMovesForSearch(moves, null, state, current, safePly)) {
      if (spent()) break
      const score = paranoidMoveScore(state, move, current, searcher, depth - 1, alpha, beta, ply + 1)
      if (maximizing) {
        if (score > best) best = score
        if (score > alpha) alpha = score
      } else {
        if (score < best) best = score
        if (score < beta) beta = score
      }
      if (alpha >= beta) {
        if (!isCapture(move, state.board)) {
          if (!movesEqual(move, killers[safePly][0])) {
            killers[safePly][1] = killers[safePly][0]
            killers[safePly][0] = move
          }
          history[historyIndex(move)] += depth * depth
        }
        break
      }
    }
    return Number.isFinite(best) ? best : simulator.evaluatePosition(state, searcher)
  }

  // Captures played out until the position is quiet, the searcher choosing
  // the best of them and every other seat the worst for the searcher; either
  // may decline to capture and stand on the position as it is.
  // A move in a paranoid search, a move left to chance averaged over its
  // outcomes as `moveScore` does.
  function paranoidMoveScore(state, move, mover, searcher, depth, alpha, beta, ply) {
    const scoreOf = (played, lo, hi) => {
      const { state: next, continueTurn } = simulator.applyMove(state, played, mover)
      return paranoidSearch(next, simulator.nextPlayer(mover, continueTurn, next), searcher, mover, depth, lo, hi, ply)
    }
    const outcomes = chanceOf(state, move, mover)
    if (!outcomes) return scoreOf(move, alpha, beta)
    return averaged(outcomes, played => scoreOf(played, -Infinity, Infinity))
  }

  function paranoidQuiesce(state, current, searcher, alpha, beta, maxQuiesce) {
    nodesSearched++
    const standPat = simulator.evaluatePosition(state, searcher)
    const maximizing = current === searcher
    if (maximizing ? standPat >= beta : standPat <= alpha) return standPat
    if (maxQuiesce <= 0 || spent()) return standPat
    if (maximizing && standPat > alpha) alpha = standPat
    if (!maximizing && standPat < beta) beta = standPat

    const board = state && state.board ? state.board : null
    const captures = searchMoves(state, current).filter(m => isCapture(m, board))
    let best = standPat
    for (const move of captures) {
      if (spent()) break
      const { state: next, continueTurn } = simulator.applyMove(state, move, current)
      const score = paranoidQuiesce(next, simulator.nextPlayer(current, continueTurn, next), searcher, alpha, beta, maxQuiesce - 1)
      if (maximizing) {
        if (score > best) best = score
        if (score > alpha) alpha = score
      } else {
        if (score < best) best = score
        if (score < beta) beta = score
      }
      if (alpha >= beta) break
    }
    return best
  }

  function negamax(state, currentPlayer, maximizingPlayer, depth, alpha, beta, ply) {
    nodesSearched++
    if (spent()) return 0

    if (simulator.checkWinConditionOnly) {
      const prevPlayer = simulator.previousPlayer
        ? simulator.previousPlayer(currentPlayer, state)
        : (currentPlayer + simulator.playerCount - 1) % simulator.playerCount
      const win = simulator.checkWinConditionOnly(state, prevPlayer)
      if (win) {
        // Scored from the player to move: the mover winning is their loss. A
        // drawn end is worth nothing to either side, where it was scored as the
        // player to move having won.
        if (win.score === 0) return 0
        // The mover's win is the seat to move's too where they are partners.
        return (win.score > 0) === onOneSide(prevPlayer, currentPlayer) ? 100000 : -100000
      }
    }

    if (depth <= 0) {
      return quiesce(state, currentPlayer, maximizingPlayer, alpha, beta, 2)
    }

    const hash = hashState(state, currentPlayer)
    const ttIdx = hash & (TT_SIZE - 1)
    const ttEntry = tt[ttIdx]
    let ttBestMove = null

    if (ttEntry && ttEntry.key === hash && ttEntry.gen === ttGeneration) {
      if (ttEntry.depth >= depth) {
        if (ttEntry.flag === TT_EXACT) return ttEntry.score
        if (ttEntry.flag === TT_LOWER && ttEntry.score >= beta) return ttEntry.score
        if (ttEntry.flag === TT_UPPER && ttEntry.score <= alpha) return ttEntry.score
      }
      ttBestMove = ttEntry.bestMove
    }

    const moves = searchMoves(state, currentPlayer)
    if (moves.length === 0) return noMovesScore(state, currentPlayer)

    const safePly = ply < 64 ? ply : 63
    const ordered = orderMovesForSearch(moves, ttBestMove, state, currentPlayer, safePly)
    let best = -Infinity
    let bestMove = ordered[0]
    let flag = TT_UPPER

    if (simulator.hasMakeUnmake) {
      for (const move of ordered) {
        if (spent()) break
        let score
        if (chanceOf(state, move, currentPlayer)) {
          score = moveScore(state, move, currentPlayer, maximizingPlayer, depth - 1, alpha, beta, ply + 1)
        } else {
          const undo = simulator.makeMove(state, move, currentPlayer)
          const nextPlayer = simulator.nextPlayer(currentPlayer, false, state)
          score = childScore(state, nextPlayer, currentPlayer, maximizingPlayer, depth - 1, alpha, beta, ply + 1)
          simulator.unmakeMove(state, move, undo)
        }

        if (score > best) { best = score; bestMove = move }
        if (score > alpha) { alpha = score; flag = TT_EXACT }
        if (alpha >= beta) {
          flag = TT_LOWER
          if (!isCapture(move, state.board)) {
            if (!movesEqual(move, killers[safePly][0])) {
              killers[safePly][1] = killers[safePly][0]
              killers[safePly][0] = move
            }
            history[historyIndex(move)] += depth * depth
          }
          break
        }
      }
    } else {
      for (const move of ordered) {
        if (spent()) break
        const score = moveScore(state, move, currentPlayer, maximizingPlayer, depth - 1, alpha, beta, ply + 1)

        if (score > best) { best = score; bestMove = move }
        if (score > alpha) { alpha = score; flag = TT_EXACT }
        if (alpha >= beta) {
          flag = TT_LOWER
          if (!isCapture(move, state && state.board)) {
            if (!movesEqual(move, killers[safePly][0])) {
              killers[safePly][1] = killers[safePly][0]
              killers[safePly][0] = move
            }
            history[historyIndex(move)] += depth * depth
          }
          break
        }
      }
    }

    tt[ttIdx] = { key: hash, depth, score: best, flag, bestMove, gen: ttGeneration }
    return best
  }

  // A child's score from the side of the seat that moved into it. A move that
  // leaves the same seat to move (Monster Chess's second move, a chain of
  // draughts captures, a mill's removal, Kalah's extra sow, a throw before the
  // move it allows) is that seat's still, so its score is not negated and the
  // window is not flipped. Negated, the search played the rest of its own
  // turn as if for the other side: Monster Chess's White, moving twice, lost
  // its army to a random mover.
  //
  // The same holds for a partner moving next. Partners' declared orders
  // alternate the sides, until a seat is out: in Los Alamos Vierschach, with
  // one army gone, the two partners of the other side move one after the
  // other, and negated, each read the other's best move as an opponent's.
  function childScore(state, next, mover, maximizingPlayer, depth, alpha, beta, ply) {
    if (onOneSide(next, mover, state)) return negamax(state, next, maximizingPlayer, depth, alpha, beta, ply)
    return -negamax(state, next, maximizingPlayer, depth, -beta, -alpha, ply)
  }
  function onOneSide(a, b, state) {
    return simulator.sameSide ? simulator.sameSide(a, b, state) : a === b
  }

  // A move left to chance is worth what its outcomes are worth on average,
  // each by its odds (engine#276). The search had rolled the dice from its own
  // copy of the game's generator and planned around that one future, which
  // is not the one that comes. Each outcome is searched with the full window:
  // a cut-off earned against one roll says nothing of another.
  const chanceOf = (state, move, player) => (simulator.chanceOutcomes ? simulator.chanceOutcomes(state, move, player) : null)
  // Outcomes the budget ran out before are left out, and the average is over
  // the odds of those searched: a sum of some outcomes' shares reads as a
  // position nearer level than any of them.
  function averaged(outcomes, scoreOf) {
    let total = 0
    let covered = 0
    for (const { move, probability } of outcomes) {
      if (spent()) break
      total += probability * scoreOf(move)
      covered += probability
    }
    return covered > 0 ? total / covered : 0
  }
  function moveScore(state, move, mover, maximizingPlayer, depth, alpha, beta, ply) {
    const scoreOf = (played, lo, hi) => {
      const { state: next, continueTurn } = simulator.applyMove(state, played, mover)
      return childScore(next, simulator.nextPlayer(mover, continueTurn, next), mover, maximizingPlayer, depth, lo, hi, ply)
    }
    const outcomes = chanceOf(state, move, mover)
    if (!outcomes) return scoreOf(move, alpha, beta)
    return averaged(outcomes, played => scoreOf(played, -Infinity, Infinity))
  }

  // Below the root, the moves the simulator offers a search: the legal ones,
  // or, where a plugin says testing them costs more than it is worth, every
  // move before that test (a move that loses the royal loses it next ply).
  const searchMoves = simulator.searchMoves || simulator.getLegalMoves

  // A side with no move: what the game says that means, where it says;
  // otherwise checkmate if in check and a drawn stalemate if not.
  function noMovesScore(state, player) {
    const outcome = simulator.noMovesOutcome ? simulator.noMovesOutcome(state, player) : null
    if (outcome !== null && outcome !== undefined) return outcome * 100000
    return simulator.isInCheck && simulator.isInCheck(state, player) ? -100000 : 0
  }

  function quiesce(state, currentPlayer, maximizingPlayer, alpha, beta, maxQuiesce) {
    nodesSearched++
    const standPat = simulator.evaluatePosition(state, currentPlayer)

    if (standPat >= beta) return standPat
    if (standPat > alpha) alpha = standPat
    if (maxQuiesce <= 0) return standPat
    if (spent()) return standPat
    if (standPat + 1000 < alpha) return standPat

    const moves = searchMoves(state, currentPlayer)
    if (moves.length === 0) return noMovesScore(state, currentPlayer)
    const board = state && state.board ? state.board : null
    const captures = moves.filter(m => isCapture(m, board))
    if (captures.length === 0) return standPat

    if (simulator.hasMakeUnmake) {
      for (const move of captures) {
        if (spent()) break
        const undo = simulator.makeMove(state, move, currentPlayer)
        const nextPlayer = simulator.nextPlayer(currentPlayer, false, state)
        const score = onOneSide(nextPlayer, currentPlayer)
          ? quiesce(state, nextPlayer, maximizingPlayer, alpha, beta, maxQuiesce - 1)
          : -quiesce(state, nextPlayer, maximizingPlayer, -beta, -alpha, maxQuiesce - 1)
        simulator.unmakeMove(state, move, undo)
        if (score >= beta) return score
        if (score > alpha) alpha = score
      }
    } else {
      for (const move of captures) {
        if (spent()) break
        const { state: newState, continueTurn } = simulator.applyMove(state, move, currentPlayer)
        const nextPlayer = simulator.nextPlayer(currentPlayer, continueTurn, newState)
        const score = onOneSide(nextPlayer, currentPlayer)
          ? quiesce(newState, nextPlayer, maximizingPlayer, alpha, beta, maxQuiesce - 1)
          : -quiesce(newState, nextPlayer, maximizingPlayer, -beta, -alpha, maxQuiesce - 1)
        if (score >= beta) return score
        if (score > alpha) alpha = score
      }
    }

    return alpha
  }

  function orderMovesForSearch(moves, ttBestMove, state, playerIndex, ply) {
    if (orderMoves) return orderMoves(moves, state, playerIndex, ttBestMove)

    const plyKillers = ply !== undefined ? killers[ply] : [null, null]
    const board = state && state.board ? state.board : null

    return moves.slice().sort((a, b) => {
      return moveOrderScore(b, ttBestMove, board, plyKillers) -
             moveOrderScore(a, ttBestMove, board, plyKillers)
    })
  }

  function moveOrderScore(move, ttBestMove, board, plyKillers) {
    if (ttBestMove && movesEqual(move, ttBestMove)) return 200000

    if (isCapture(move, board)) {
      const victim = board && move.to !== undefined ? board[move.to] : null
      const attacker = board && move.from !== undefined ? board[move.from] : null
      const victimVal = victim ? (PIECE_ORDER[victim.type] || 100) : 100
      const attackerVal = attacker ? (PIECE_ORDER[attacker.type] || 100) : 100
      return 100000 + victimVal - (attackerVal >> 3)
    }

    if (move.promotion) return 90000

    if (plyKillers[0] && movesEqual(move, plyKillers[0])) return 80000
    if (plyKillers[1] && movesEqual(move, plyKillers[1])) return 70000

    if (move.castle) return 60000

    const histIdx = historyIndex(move)
    return history[histIdx] || 0
  }

  function orderedMoves(moves, previousResults) {
    if (!previousResults || previousResults[0].score === -Infinity) return moves
    return previousResults.map(r => r.move)
  }

  function selectMove(scored, n, temperature) {
    // Only moves with a score can be weighed against each other; with none,
    // the first in order stands. Weighing unscored moves gave every weight as
    // NaN, and the loop below then fell through to the last move in the pool.
    const pool = scored.slice(0, Math.min(n, scored.length)).filter(entry => entry.score > -Infinity)
    if (pool.length === 0) return scored[0].move
    if (pool.length <= 1 || temperature <= 0) return pool[0].move

    const best = pool[0].score
    const weights = pool.map(entry => {
      const diff = best - entry.score
      return Math.exp(-diff / (temperature * mistakeScale))
    })

    const totalWeight = weights.reduce((a, b) => a + b, 0)
    let remaining = random() * totalWeight
    for (let i = 0; i < pool.length; i++) {
      remaining -= weights[i]
      if (remaining <= 0) return pool[i].move
    }
    return pool[pool.length - 1].move
  }

  // How deep to read: the difficulty's depth, held down on a wide board, and
  // raised to the game's `horizon` where the game names one - the plies to a
  // moment it knows decides the game, with the tree small enough to read to
  // it (Shax: once the board fills, the last man placed comes off and a side
  // with no man beside the hole has lost; the last few placements decide it,
  // and at three plies the AI lost 4 games in 10 to a random mover).
  function getEffectiveDepth(state, baseDepth) {
    const horizon = simulator.plugin?.horizon ? simulator.plugin.horizon(state) || 0 : 0
    if (!boardSizeLimit) return Math.max(baseDepth, horizon)
    const moves = searchMoves(state, 0)
    const branchingFactor = moves.length
    if (branchingFactor > 80) return Math.max(Math.min(baseDepth, 3), horizon)
    if (branchingFactor > 40) return Math.max(Math.min(baseDepth, 4), horizon)
    if (branchingFactor > 20) return Math.max(Math.min(baseDepth, 6), horizon)
    return Math.max(baseDepth, horizon)
  }

  function hashState(state, playerIndex) {
    const str = simulator.positionKey
      ? simulator.positionKey(state, playerIndex)
      : JSON.stringify(state) + playerIndex
    let hash = 0
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
    }
    return hash >>> 0
  }

  function movesEqual(a, b) {
    if (a === b) return true
    if (!a || !b) return false
    return JSON.stringify(a) === JSON.stringify(b)
  }

  function clearTT() {
    tt = new Array(TT_SIZE).fill(null)
  }

  function getStats() {
    return { nodesSearched, ttGeneration, ...lastSearch }
  }

  return { search, clearTT, getStats }
}

function defaultIsCapture(move, board) {
  if (move.captures && move.captures.length > 0) return true
  if (move.capture) return true
  if (move.enPassant) return true
  if (board && move.to !== undefined && board[move.to]) return true
  return false
}

export { DIFFICULTIES }
