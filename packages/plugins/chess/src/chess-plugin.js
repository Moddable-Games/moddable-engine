import { warnUnknownConfigKeys } from '../../../core/index.js'
import { rider, leaper, compose, divergent, confine, positional, reboundRider, targeted, warp, cross, inwardOnly, fromConfig, OFFSETS, orientSpec, UNVALUED, createReachValue, createStandingFor, scarcity } from '../../../piece-behaviour/index.js'
import { randomBackRank } from './variants/chess960.js'
import { hasPieceValue, hasPositionTables } from './evaluate.js'
// Every config key this plugin reads. Exported so the corpus guard and the
// authoring docs share one source of truth, and kept separate from `defaults`,
// which only lists the keys that carry a default value.
export const CONFIG_KEYS = new Set([
  'actions', 'advancement', 'afterMove', 'alsoRoyal', 'bareKing', 'capturesTo', 'castling', 'checkThreshold', 'cols', 'demotionMap', 'doubleStep',
  'gating', 'initialHands', 'matedArmy',
  'dropFirst', 'dropMayNotCheck', 'dropRegion', 'dropRegions', 'dropZone', 'drops', 'custodial', 'dropsCompulsory', 'dropsFor', 'enPassant', 'hexPawnConfig', 'initState', 'moveApply', 'moveFilter', 'mustCross', 'noCheck',
  'dropNoDoubled', 'repetition', 'antiRoyal', 'pull', 'captureBy', 'kingFirstLeap', 'enPassantAlso', 'teamRoyal', 'enPassantLasts', 'hostage', 'throws', 'captureValues', 'victories', 'fileMasterPromotion', 'squareCapture', 'arrangement', 'pawnOfPawns', 'kingSwap', 'citadels',
  'onTurnEnd', 'pawnCaptureDirections', 'pawnStartCells', 'ranks', 'pawnConfig', 'pawnMoveDirections', 'pawnStartRow',
  'pawnDropRanks', 'pawnType', 'placementDistinctColor', 'placementPieces', 'placementZone', 'playerCount',
  'castlingFree', 'castlingKingSteps', 'castlingRank', 'facingPairsRemoved', 'flip', 'kingLeap', 'mateRequires', 'initialSteps', 'noDoubleStepPastPawnInCheck', 'promotion', 'promotionChoices', 'promotionChoicesIn', 'promotionRegion', 'promotionsKept', 'promotionRow', 'quietLimit', 'regions',
  'faceoff', 'freeze', 'goal', 'matchEnds', 'promotionZone', 'randomSetup', 'rookType', 'rows', 'royalType', 'setup', 'transfer',
  'stalemateMeaning', 'teams', 'terrain', 'torpedo', 'turnEffects', 'turnLogic', 'winCondition',
])


function normalizePawnConfig(pc) {
  if (!pc) return pc
  const result = { ...pc }
  for (const k of ['startCells', 'promotionCells']) {
    if (result[k] && typeof result[k] === 'object') {
      for (const side of Object.keys(result[k])) {
        const v = result[k][side]
        if (Array.isArray(v)) result[k] = { ...result[k], [side]: new Set(v.map(Number)) }
      }
    }
  }
  return result
}

const DEFAULT_VOCABULARY = {
  king:   { symbols: { 0: 'K', 1: 'k' } },
  queen:  { symbols: { 0: 'Q', 1: 'q' } },
  rook:   { symbols: { 0: 'R', 1: 'r' } },
  bishop: { symbols: { 0: 'B', 1: 'b' } },
  knight: { symbols: { 0: 'N', 1: 'n' } },
  pawn:   { symbols: { 0: 'P', 1: 'p' } },
}

const STANDARD_PIECES = {
  king:   { type: 'rider', dirs: 'all', maxSteps: 1, royal: true },
  queen:  { type: 'rider', dirs: 'all' },
  rook:   { type: 'rider', dirs: 'orthogonal' },
  bishop: { type: 'rider', dirs: 'diagonal' },
  knight: { type: 'leaper', offsets: 'knight' },
  pawn:   { movement: 'pawn' },
}

const DEFAULT_SETUP = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

function resolveCastling(raw) {
  if (raw === undefined || raw === null) return true
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'object') return raw
  return raw !== false
}

function resolvePromotionChoices(raw) {
  if (!raw) return ['queen', 'rook', 'bishop', 'knight']
  if (Array.isArray(raw)) return raw
  return raw
}

// A board keyed by cell id (the hex boards) leaves an empty cell out rather
// than holding null. Put back as `undefined` after a trial move, such a cell
// became a key that JSON then drops, so the board a legal-move search left
// behind was not the board it was given, and a game stored and resumed between
// moves drifted from the same game played without a break (engine#177).
function putBack(board, pos, piece) {
  if (piece === undefined && !Array.isArray(board)) delete board[pos]
  else board[pos] = piece
}

export function createChessPlugin(variantConfig = {}, context = {}) {
  const defPlayers = context.definition?.players
  const derivedPlayerCount = defPlayers ? (defPlayers.names || defPlayers).length : 2
  const config = {
    setup: variantConfig.setup || DEFAULT_SETUP,
    promotionChoices: resolvePromotionChoices(variantConfig.promotionChoices),
    castling: resolveCastling(variantConfig.castling),
    enPassant: variantConfig.enPassant !== false,
    royalType: variantConfig.royalType || 'king',
    pawnType: variantConfig.pawnType || 'pawn',
    rookType: variantConfig.rookType || 'rook',
    playerCount: derivedPlayerCount,
    ...variantConfig,
  }

  warnUnknownConfigKeys('chess', variantConfig, CONFIG_KEYS)

  const pieceConfigs = { ...STANDARD_PIECES, ...config.pieces }
  // A variant's own vocabulary takes a letter from the defaults: Chak's R is
  // the Serpent and its Q the Quetzal, so the default Rook and Queen it does
  // not use step aside rather than collide. Two types the variant itself
  // declares under one letter still throw below.
  const declaredSymbols = new Set(Object.values(config.vocabulary || {}).flatMap(d => Object.values(d?.symbols || {})))
  const defaults = Object.fromEntries(Object.entries(DEFAULT_VOCABULARY).filter(([type, def]) =>
    (config.vocabulary && config.vocabulary[type]) || !Object.values(def.symbols).some(sym => declaredSymbols.has(sym))))
  const vocabulary = { ...defaults, ...config.vocabulary }

  const _symbolsSeen = new Map()
  for (const [type, def] of Object.entries(vocabulary)) {
    if (!def.symbols) continue
    for (const [owner, symbol] of Object.entries(def.symbols)) {
      const existing = _symbolsSeen.get(symbol)
      if (existing) {
        throw new Error(`Vocabulary symbol collision: "${symbol}" claimed by both ${existing} and ${type} (owner ${owner})`)
      }
      _symbolsSeen.set(symbol, type)
    }
  }

  for (const [type, def] of Object.entries(vocabulary)) {
    if (type in DEFAULT_VOCABULARY) continue
    if (!pieceConfigs[type]) {
      const owners = def.symbols ? Object.keys(def.symbols) : []
      const hasPlayerOwner = owners.some(o => o === '0' || o === '1')
      if (hasPlayerOwner) {
        throw new Error(`Vocabulary declares "${type}" but no matching entry in pieces. Declare its movement or remove it from vocabulary.`)
      }
    }
  }

  // `hostage`: John Leslie's Hostage Chess (chessvariants.com/difftaking.dir/
  // hostage.html, from a capture of the page 2026-12-04). "Captured men ...
  // are held hostage in the prison of whoever captured them." `prisons[seat]`
  // holds the men that seat has captured; its hand is its airfield, the men
  // the opponent has released to it.
  //     hostage: { values: { pawn: 1, knight: 2, bishop: 2, rook: 3, queen: 4 } }
  // with `drops: true`, `capturesTo: none` and `promotionChoices: hostage`.
  const hostage = config.hostage || null
  let prisonsInPlay = null
  const hostageValue = (type) => (hostage && hostage.values && hostage.values[type]) || 0
  const opponentOf = (seat) => (seat + 1) % seatCount()

  // "You can move (rather than drop) a pawn onto an eighth-rank square, but
  // only if your opponent's prison contains a queen, rook, bishop or knight."
  function hostagePromotions(prisons, seat) {
    const held = (prisons && prisons[opponentOf(seat)]) || []
    const allowed = getPromotionChoicesFromList(seat)
    return [...new Set(held)].filter(type => allowed.includes(type))
  }

  function getPromotionChoicesFromList(seat) {
    const pc = config.hostage && config.hostage.promoteTo
    return Array.isArray(pc) ? pc : ['queen', 'rook', 'bishop', 'knight']
  }

  // The prisons as a move leaves them.
  function prisonsAfter(slice, move, mover) {
    const prisons = (slice.prisons || []).map(cell => [...cell])
    while (prisons.length < seatCount()) prisons.push([])
    const opp = opponentOf(mover)
    const take = (list, type) => { const at = list.indexOf(type); if (at >= 0) list.splice(at, 1) }
    if (move.action === 'drop') {
      if (move.release !== undefined) {
        take(prisons[mover], move.release)
        take(prisons[opp], move.type)
      }
      return prisons
    }
    const board = slice.board
    const victims = []
    if (move.captured !== undefined && move.captured !== null) victims.push(getCell(board, move.captured))
    else if (!move.castle && move.to !== undefined) victims.push(getCell(board, move.to))
    if (move.pulled !== undefined) victims.push(getCell(board, move.pulled))
    for (const victim of victims) {
      if (victim && victim.owner !== mover) prisons[mover].push(victim.type)
    }
    // "The pawn at once vacates the square, going into the prison. You then
    // carry out the promotion by filling the vacated square with whichever you
    // choose of the queen, rook, bishop or knight."
    if (move.promotion) {
      take(prisons[opp], move.promotion)
      prisons[opp].push(config.pawnType || 'pawn')
    }
    return prisons
  }

  // "At the start of any turn of yours, you may decide to rescue a hostage held
  // in your opponent's prison. You do so by exchanging it for another of equal
  // or greater value, chosen by you from among those in your own prison ...
  // First take the enemy man out of your prison, placing it in your opponent's
  // airfield ... Next rescue your man, parachuting it at once. That ends your
  // turn." One move: a drop that carries the man released as `release`.
  function rescueDrops(slice, playerIdx) {
    if (!actions.drop || !slice.prisons) return []
    const opp = opponentOf(playerIdx)
    const mine = [...new Set(slice.prisons[opp] || [])]
    const theirs = [...new Set(slice.prisons[playerIdx] || [])]
    const ctx = { topology, allPositions, getCell, pawnConfig, config }
    const moves = []
    for (const type of mine) {
      for (const release of theirs) {
        if (hostageValue(release) < hostageValue(type)) continue
        const rescue = { action: 'drop', type, release }
        prisonsInPlay = prisonsAfter(slice, rescue, playerIdx)
        const hands = Array.from({ length: seatCount() }, (_, seat) => seat === playerIdx ? [type] : [])
        for (const drop of actions.drop.generate({ ...slice, hands }, playerIdx, ctx)) {
          moves.push({ ...drop, release })
        }
      }
    }
    prisonsInPlay = slice.prisons
    return moves
  }

  function applyMoveTakingHostages(inner, move, slice, full) {
    const mover = full.__players.currentIndex
    const prisons = prisonsAfter(slice, move, mover)
    let given = slice
    if (move.action === 'drop' && move.release !== undefined) {
      // The rescued man is dropped as from the hand; the released one goes to
      // the opponent's airfield.
      const hands = (slice.hands || []).map(h => [...h])
      hands[mover].push(move.type)
      given = { ...slice, hands }
    }
    const result = inner(move, given, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const next = { ...state, prisons }
    if (move.action === 'drop' && move.release !== undefined) {
      const hands = (next.hands || []).map(h => [...h])
      hands[opponentOf(mover)].push(move.release)
      next.hands = hands
    }
    const moving = move.from !== undefined ? getCell(slice.board, move.from) : null
    if (moving && isRoyal(moving.type, mover)) {
      next._kingMoved = [...(slice._kingMoved || [])]
      next._kingMoved[mover] = true
    }
    const rights = droppedRookRights(next, move, mover)
    if (rights) next.castlingRights = rights
    return result && result.state ? { ...result, state: next } : next
  }

  // "Castling ... permitted even when involving dropped men, no matter where
  // those men stood at the start of the game or what they did before being
  // captured." A Rook dropped on its own corner beside a King that has never
  // moved may castle again on that side.
  function droppedRookRights(state, move, mover) {
    if (move.action !== 'drop' || move.type !== (config.rookType || 'rook') || !state.castlingRights) return null
    if ((state._kingMoved || [])[mover] || !topology || topology.cols === undefined) return null
    const cols = topology.cols
    const king = allPositions().find(pos => {
      const cell = getCell(state.board, pos)
      return cell && cell.owner === mover && isRoyal(cell.type, mover)
    })
    if (king === undefined || Math.floor(king / cols) !== Math.floor(move.to / cols)) return null
    const col = move.to % cols
    if (col !== 0 && col !== cols - 1) return null
    const side = col > king % cols ? 'king' : 'queen'
    const rights = deepCopyCastling(state.castlingRights)
    rights[mover] = { ...rights[mover], [side]: true }
    return rights
  }

  // --- Four-handed dice chess ------------------------------------------------
  // Chaturaji, after Raghunandana in Murray's A History of Chess (1913), pp.
  // 68-75. Each piece of it is a key of its own.
  //
  // Where pieces stood at the start: the variant's arrangement, kept apart from
  // a position the game opens from, since a King's throne and the piece a
  // file's Pawn becomes are fixed by the arrangement.
  let originBoard = null
  let throwRng = null

  function originsOf(seat) {
    if (!originBoard) return []
    return allPositions()
      .map(pos => ({ pos, piece: getCell(originBoard, pos) }))
      .filter(o => o.piece && o.piece.owner === seat)
  }

  // `throws`: a die names the piece that moves. "On throwing 5, play Pawn or
  // King; if 4, the Elephant; if 3, the Horse; if 2, then the Boat must move."
  //     throws: { faces: [2, 3, 4, 5], moves: { 5: [pawn, king], 4: [elephant], ... } }
  // The throw is a move of its own, `{ action: 'throw' }` (a `value` plays that
  // face). Neither source says what follows a throw no piece can use (Murray:
  // "Did the player lose his turn, or could he throw again?"): the turn passes.
  //
  // `dice: 2` throws two at once, each naming its piece, and `doubles: any`
  // lets a pair move any piece at all. Dice Chess: "Rolling doubles (same
  // number on both dice) grants a free choice - move any piece."
  const throwSpec = config.throws || null
  // The piece types a throw lets move, or null for any piece.
  function thrownTypes(value) {
    const thrown = Array.isArray(value) ? value : [value]
    if (thrown.length > 1 && throwSpec.doubles === 'any' && thrown.every(face => face === thrown[0])) return null
    return new Set(thrown.flatMap(face => (throwSpec.moves || {})[face] || []))
  }
  // A castle moves a King and a Rook, so a throw naming either allows it:
  // Dice Chess's "Castling is only allowed on a roll of 4 (Rook), 6 (King),
  // or doubles".
  function throwAllows(named, move, board) {
    if (named === null) return true
    if (move.from === undefined) return false
    if (named.has(getCell(board, move.from)?.type)) return true
    return Boolean(move.castle) && move.rookFrom !== undefined && named.has(getCell(board, move.rookFrom)?.type)
  }
  const describeThrow = (value) => (Array.isArray(value) ? value.join(' and ') : String(value))

  // What a throw can come to, for the AI: each set of faces as a throw that
  // plays it, with its odds. Two dice showing 3 and 5 are one outcome of
  // twice the odds of a pair, since which die shows which face changes
  // nothing here.
  function throwOutcomes(move) {
    if (!throwSpec || move.action !== 'throw' || move.value !== undefined) return null
    const faces = throwSpec.faces || [1, 2, 3, 4, 5, 6]
    const dice = throwSpec.dice || 1
    const counts = new Map()
    const roll = (prefix) => {
      if (prefix.length === dice) {
        const key = [...prefix].sort((a, b) => a - b).join(',')
        counts.set(key, (counts.get(key) || 0) + 1)
        return
      }
      for (const face of faces) roll([...prefix, face])
    }
    roll([])
    const total = faces.length ** dice
    return [...counts].map(([key, count]) => {
      const value = key.split(',').map(Number)
      return { move: { action: 'throw', value: dice > 1 ? value : value[0] }, probability: count / total }
    })
  }

  function applyMoveThrowing(inner, move, slice, full) {
    if (move.action === 'throw') {
      const faces = throwSpec.faces || [1, 2, 3, 4, 5, 6]
      const rollOne = () => faces[Math.floor((throwRng ? throwRng.next() : 0) * faces.length)]
      const dice = throwSpec.dice || 1
      const value = move.value !== undefined
        ? (Array.isArray(move.value) ? move.value.map(Number) : Number(move.value))
        : dice > 1 ? Array.from({ length: dice }, rollOne) : rollOne()
      // Each seat's last throw stays on show, a throw that passed the turn too.
      const lastThrows = [...(slice._lastThrows || [])]
      lastThrows[full.__players.currentIndex] = value
      const thrown = { ...slice, _thrown: value, _lastThrows: lastThrows }
      delete thrown._command
      if (getLegalMoves(thrown, full).length === 0) return { ...thrown, _thrown: null }
      return { state: thrown, continueTurn: true }
    }
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const next = { ...state, _thrown: null }
    return result && result.state ? { ...result, state: next } : next
  }

  // `squareCapture: boat`: "If a square is occupied, and on the four squares
  // behind it the four Boats are collected, he who causes this to happen by
  // his Boat obtains all four ships." A piece of that kind completing a 2 x 2
  // square of them takes the others.
  function applyMoveSquareCapture(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || move.from === undefined || !topology || topology.cols === undefined) return result
    const moved = getCell(state.board, move.to)
    if (!moved || moved.type !== config.squareCapture) return result
    const cols = topology.cols
    const r = Math.floor(move.to / cols), c = move.to % cols
    const board = cloneBoard(state.board)
    let took = false
    for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
      const cells = [[r + dr, c + dc], [r + dr, c + dc + 1], [r + dr + 1, c + dc], [r + dr + 1, c + dc + 1]]
      if (cells.some(([rr, cc]) => rr < 0 || cc < 0 || rr >= topology.rows || cc >= cols)) continue
      const idx = cells.map(([rr, cc]) => rr * cols + cc)
      if (!idx.every(i => getCell(board, i)?.type === config.squareCapture)) continue
      for (const i of idx) {
        if (i !== move.to && getCell(board, i).owner !== moved.owner) { setCell(board, i, null); took = true }
      }
    }
    if (!took) return result
    const next = { ...state, board }
    return result && result.state ? { ...result, state: next } : next
  }

  // `captureValues` scores what each seat takes (al-Biruni: "The value of the
  // King is 5, that of the Elephant 4, of the Horse 3, of the Rook 2, and of
  // the Pawn 1"), and `victories` ends the game:
  //   throne: { enemy: win, ally: command }  a King entering another King's
  //       starting square. On an enemy's, Sinhasana: "If he takes the King when
  //       he gains Sinhasana, he gains a double stake; otherwise it is a single
  //       one." On an ally's, "takes over the command of both armies".
  //   sweep: win  keeping one's own King and taking the other Kings, Chaturaji:
  //       a double stake if one's own King took them, fourfold if "on their own
  //       squares"; preferred over Sinhasana when a move gains both.
  // With no pieces left the game is drawn (Kakakashtha). With no King left and
  // no victory the sources say nothing; the game ends there and the most
  // points win.
  const victories = config.victories || null
  const captureValues = config.captureValues || null

  function applyMoveJudgingVictories(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || move.action === 'throw') return result
    const mover = full.__players.currentIndex
    const moving = move.from !== undefined ? getCell(slice.board, move.from) : null
    const side = moving ? moving.owner : mover
    const points = [...(slice._points || Array.from({ length: seatCount() }, () => 0))]
    const taken = (slice._taken || Array.from({ length: seatCount() }, () => [])).map(list => [...list])
    for (const pos of allPositions()) {
      const before = getCell(slice.board, pos)
      if (!before || before.owner === side) continue
      const after = getCell(state.board, pos)
      if (after && after.owner === before.owner && after.type === before.type) continue
      points[mover] += (captureValues && captureValues[before.type]) || 0
      const origin = originBoard ? getCell(originBoard, pos) : null
      taken[mover].push({
        type: before.type,
        owner: before.owner,
        byRoyal: !!moving && isRoyal(moving.type, side),
        onThrone: !!origin && origin.owner === before.owner && isRoyal(origin.type, before.owner),
      })
    }
    const next = { ...state, _points: points, _taken: taken }
    delete next._command
    if (victories) {
      const royalTaken = taken[mover].filter(t => isRoyal(t.type, t.owner))
      const others = Array.from({ length: seatCount() }, (_, s) => s).filter(s => s !== side)
      const swept = victories.sweep && hasRoyal(state.board, side) &&
        others.every(s => royalTaken.some(t => t.owner === s))
      if (swept) {
        const kings = others.map(s => royalTaken.find(t => t.owner === s))
        const stake = kings.every(t => t.byRoyal && t.onThrone) ? 4 : kings.every(t => t.byRoyal) ? 2 : 1
        next._victory = { seat: mover, form: 'chaturaji', stake }
      } else if (victories.throne && moving && isRoyal(moving.type, side)) {
        const throne = originBoard ? getCell(originBoard, move.to) : null
        if (throne && throne.owner !== side && isRoyal(throne.type, throne.owner)) {
          if (teamOf(side).includes(throne.owner)) {
            if (victories.throne.ally === 'command' && !(full.__players.eliminated || []).includes(throne.owner)) {
              next._command = { seat: throne.owner, to: side }
            }
          } else if (victories.throne.enemy === 'win') {
            const tookKing = getCell(slice.board, move.to)
            const stake = tookKing && tookKing.owner === throne.owner && isRoyal(tookKing.type, tookKing.owner) ? 2 : 1
            next._victory = { seat: mover, form: 'sinhasana', stake }
          }
        }
      }
    }
    return result && result.state ? { ...result, state: next } : next
  }

  function victoryOutcome(slice) {
    if (slice._victory) return slice._victory.seat
    if (slice._command) return { eliminate: slice._command.seat, controlTo: slice._command.to }
    const pieces = allPositions().map(pos => getCell(slice.board, pos)).filter(Boolean)
    if (pieces.length === 0) return 'draw'
    if (!pieces.some(p => isRoyal(p.type, p.owner))) {
      const points = slice._points || []
      const best = Math.max(...points.map(n => n || 0))
      const leaders = points.map((n, s) => (n || 0) === best ? s : -1).filter(s => s >= 0)
      return leaders.length === 1 ? leaders[0] : 'draw'
    }
    return null
  }

  // `fileMasterPromotion`, Murray's reading of the Shatpada: a Pawn promotes on
  // the edge it advances to, "to the rank of the master-piece of the file" -
  // its own piece that started on the line it advances along - and only once
  // that piece has been lost; "Probably in such a case it is debarred from
  // moving to the 8th rank." Not on a corner, nor on a square where a piece
  // named in `barredOrigins` started; not while the player has more Pawns
  // than `pawnsAtMost`. A player left with only the pieces in `lastStand`
  // "may promote this Pawn on any square of the opposite edge to the rank of
  // any piece, King included".
  const fileMaster = config.fileMasterPromotion || null

  function fileMasterChoices(slice, seat, move) {
    const pawnType = config.pawnType || 'pawn'
    const mine = allPositions().map(pos => getCell(slice.board, pos)).filter(p => p && p.owner === seat)
    const origins = originsOf(seat).filter(o => o.piece.type !== pawnType)
    const stand = fileMaster.lastStand
    if (Array.isArray(stand) && mine.length === stand.length &&
        [...mine.map(p => p.type)].sort().join() === [...stand].sort().join()) {
      return [...new Set(origins.map(o => o.piece.type))]
    }
    if (mine.filter(p => p.type === pawnType).length > (fileMaster.pawnsAtMost ?? Infinity)) return []
    const cols = topology.cols
    const r = Math.floor(move.to / cols), c = move.to % cols
    if (fileMaster.corners === 'barred' && (r === 0 || r === topology.rows - 1) && (c === 0 || c === cols - 1)) return []
    const startedHere = originBoard ? getCell(originBoard, move.to) : null
    if (startedHere && (fileMaster.barredOrigins || []).includes(startedHere.type)) return []
    const forward = pawnConfig.forwardDir[pawnSeatOf({ owner: seat }, seat)] || [0, 0]
    const alongColumn = forward[0] !== 0
    const master = origins.find(o => alongColumn ? o.pos % cols === c : Math.floor(o.pos / cols) === r)
    if (!master) return []
    const startedWith = origins.filter(o => o.piece.type === master.piece.type).length
    const has = mine.filter(p => p.type === master.piece.type).length
    return has < startedWith ? [master.piece.type] : []
  }

  // --- Tamerlane's Pawns' Pawn, King's swap and citadels ---------------------
  // Shatranj al-Kabir, after Murray, A History of Chess (1913), pp. 344-5.
  //
  // `pawnOfPawns` names a pawn promoted three times:
  //     pawnOfPawns: { piece: pawn_pawns, becomes: pawn_king, finally: adventitious, others: prince }
  //   1. "On reaching the end of the board he remained there as a 'dummy
  //      Pawn', immune from capture", until placed (a move with `place`) where
  //      as a pawn he attacks two enemy pieces, or one with no move of its own,
  //      removing whatever stood there.
  //   2. Advancing again to the end, he "became King's Pawn, and was placed
  //      upon that Pawn's original square" (the move carries `relocate`).
  //   3. At the end once more he becomes `finally`, and every pawn of the
  //      `becomes` type that did not start as the Pawns' Pawn becomes `others`.
  // The stage is kept on the piece: `dummy: true`, then `stage: 2`, `stage: 3`.
  const pawnOfPawns = config.pawnOfPawns || null

  function homeOf(type, owner) {
    const found = originsOf(owner).find(o => o.piece.type === type)
    return found ? found.pos : null
  }

  // True when the arrival was settled here.
  function pawnOfPawnsArrival(moves, move, arriving, slice) {
    if (arriving.type === pawnOfPawns.piece) {
      if (!arriving.stage) { moves.push({ ...move, dummy: true }); return true }
      const home = homeOf(pawnOfPawns.becomes, arriving.owner)
      if (home === null || (getCell(slice.board, home) && home !== move.from)) return true
      moves.push({ ...move, promotion: pawnOfPawns.becomes, relocate: home })
      return true
    }
    if (arriving.type === pawnOfPawns.becomes && arriving.stage === 3) {
      moves.push({ ...move, promotion: pawnOfPawns.finally })
      return true
    }
    return false
  }

  // Where a dummy may be placed: a square from which a pawn of its side
  // attacks two enemy pieces, or one that has no move of its own. No King is
  // removed to make room.
  function dummyPlacements(slice, playerIdx) {
    if (!pawnOfPawns || !pawnConfig) return []
    const out = []
    for (const from of allPositions()) {
      const dummy = getCell(slice.board, from)
      if (!dummy || !dummy.dummy || dummy.owner !== playerIdx) continue
      const seat = pawnSeatOf(dummy, dummy.owner)
      for (const to of allPositions()) {
        if (to === from) continue
        if (topology.isBlocker && topology.isBlocker(to)) continue
        const there = getCell(slice.board, to)
        if (there && isRoyal(there.type, there.owner)) continue
        if (pawnConfig.promotionCells[seat].has(to)) continue
        const board = cloneBoard(slice.board)
        setCell(board, from, null)
        setCell(board, to, { ...dummy })
        const placed = { ...slice, board }
        const attacked = (pawnConfig.captureDirections[seat] || [])
          .map(dir => topology.step(to, dir))
          .filter(sq => sq !== null && sq !== undefined)
          .map(sq => ({ sq, piece: getCell(board, sq) }))
          .filter(a => a.piece && a.piece.owner !== playerIdx && !a.piece.dummy)
        const trapped = attacked.some(a => generateMovesForPiece(a.sq, placed, a.piece.owner).length === 0)
        if (attacked.length >= 2 || (attacked.length === 1 && trapped)) out.push({ from, to, place: true })
      }
    }
    return out
  }

  function applyMoveOfPawns(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || move.from === undefined) return result
    const board = cloneBoard(state.board)
    const here = getCell(board, move.to)
    if (move.dummy && here) setCell(board, move.to, { ...here, dummy: true })
    if (move.place && here) {
      const placed = { ...here, stage: 2 }
      delete placed.dummy
      setCell(board, move.to, placed)
    }
    if (move.relocate !== undefined && here) {
      setCell(board, move.to, null)
      setCell(board, move.relocate, { ...here, stage: 3 })
    }
    if (move.promotion === pawnOfPawns.finally && here && pawnOfPawns.others) {
      for (const pos of allPositions()) {
        const p = getCell(board, pos)
        if (p && p.owner === here.owner && p.type === pawnOfPawns.becomes && p.stage !== 3) {
          setCell(board, pos, { ...p, type: pawnOfPawns.others })
        }
      }
    }
    const next = { ...state, board }
    return result && result.state ? { ...result, state: next } : next
  }

  // `kingSwap: once`: "he could (once only) change places with another of
  // his pieces when so checked or staled". A move `{ from, to, swap: true }`
  // from the King to the piece he changes places with.
  function kingSwaps(slice, playerIdx, legal) {
    if (config.kingSwap !== 'once' || (slice._swapped || [])[playerIdx]) return []
    const kingAt = allPositions().find(pos => {
      const p = getCell(slice.board, pos)
      return p && p.owner === playerIdx && p.type === royalTypeFor(playerIdx)
    })
    if (kingAt === undefined) return []
    if (legal.length > 0 && !isInCheck(slice.board, playerIdx)) return []
    const swaps = allPositions()
      .filter(pos => pos !== kingAt && getCell(slice.board, pos)?.owner === playerIdx)
      .map(pos => ({ from: kingAt, to: pos, swap: true }))
    return filterLegalMoves(swaps, slice, playerIdx)
  }

  function applyMoveSwappingKing(inner, move, slice, full) {
    if (!move.swap) return inner(move, slice, full)
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    const board = cloneBoard(state.board)
    setCell(board, move.from, getCell(slice.board, move.to))
    const swapped = [...(slice._swapped || [])]
    swapped[full.__players.currentIndex] = true
    const next = { ...state, board, _swapped: swapped }
    return result && result.state ? { ...result, state: next } : next
  }

  // `citadels`: "if a player could reach the citadel in his opponent's half of
  // the board the game was drawn, unless that square were occupied by the shah
  // masnu'a". `cells` are grid [row, col], `owners` the seat each belongs to,
  // `heldBy` the piece that keeps a citadel from the enemy King.
  const citadelList = () => config.citadels && topology && topology.cols !== undefined
    ? config.citadels.cells.map(([r, c], i) => ({ pos: r * topology.cols + c, owner: config.citadels.owners[i] }))
    : []

  function citadelBarred(move, slice) {
    const moving = move.from !== undefined ? getCell(slice.board, move.from) : null
    if (!moving || !isRoyal(moving.type, moving.owner) || move.swap) return false
    const citadel = citadelList().find(c => c.pos === move.to && c.owner !== moving.owner)
    const there = citadel ? getCell(slice.board, move.to) : null
    return !!there && there.owner === citadel.owner && there.type === config.citadels.heldBy
  }

  function citadelDraw(slice) {
    return citadelList().some(c => {
      const p = getCell(slice.board, c.pos)
      return p && p.owner !== c.owner && isRoyal(p.type, p.owner)
    })
  }

  // A pawn arriving where it would promote: one move per piece it may become.
  // An empty choice list means it stays a pawn, which is not the same as being
  // unable to arrive - Breakthrough's pawns win by getting there.
  function pushArrival(moves, move, playerIdx, slice) {
    const arriving = slice && move.from !== undefined ? getCell(slice.board, move.from) : null
    if (pawnOfPawns && arriving && pawnOfPawnsArrival(moves, move, arriving, slice)) return
    // A pawn of a type with its own promotion rule and no zone of its own
    // promotes where pawns do, to what the rule names. Tamerlane: "their
    // promotion was restricted to the rank with which they were associated
    // by name".
    const typed = arriving ? promotionRules.find(r => r.piece === arriving.type && r.in === undefined) : null
    if (typed) {
      for (const promo of typed.to || []) moves.push({ ...move, promotion: promo })
      return
    }
    // Fanorona Chess: "If a Pawn reaches the far rank, it promotes, changing
    // into any piece previously lost by that player. If there are no pieces
    // to promote to, the Pawn may not enter the back rank."
    if (fileMaster) {
      for (const promo of fileMasterChoices(slice, playerIdx, move)) moves.push({ ...move, promotion: promo })
      return
    }
    if (config.promotionChoices === 'hostage') {
      for (const promo of hostagePromotions(slice && slice.prisons, playerIdx)) moves.push({ ...move, promotion: promo })
      return
    }
    if (config.promotionChoices === 'lost') {
      const pawn = config.pawnType || 'pawn'
      const lost = [...new Set(((slice && slice._lost) || [])[playerIdx] || [])].filter(t => t !== pawn)
      for (const promo of lost) moves.push({ ...move, promotion: promo })
      return
    }
    const choices = getPromotionChoices(playerIdx, move.to)
    if (!choices.length) { moves.push(move); return }
    for (const promo of choices) moves.push({ ...move, promotion: promo })
  }

  // `promotionChoicesIn` narrows the choice where the pawn arrives, first
  // matching region wins. Balbo's Chess: on c8 or i8 "Pawn may only promote to
  // a minor piece (Knight or Bishop)".
  //     promotionChoicesIn: [{ in: { cells: [...] }, choices: [bishop, knight] }]
  function getPromotionChoices(playerIdx, to) {
    if (to !== undefined && Array.isArray(config.promotionChoicesIn)) {
      for (const rule of config.promotionChoicesIn) {
        const inside = regionPredicate(rule.in, playerIdx)
        if (inside && inside(to)) return rule.choices
      }
    }
    const pc = config.promotionChoices
    if (Array.isArray(pc)) return pc
    return pc[playerIdx] || ['queen', 'rook', 'bishop', 'knight']
  }

  function isCastlingEnabled(playerIdx) {
    const c = config.castling
    if (typeof c === 'boolean') return c
    if (typeof c === 'object') return c[playerIdx] !== false
    return true
  }

  const builtPieces = new Map()

  function buildPiece(name) {
    if (builtPieces.has(name)) return builtPieces.get(name)
    const pConfig = pieceConfigs[name]
    if (!pConfig || pConfig.movement === 'pawn') {
      builtPieces.set(name, null)
      return null
    }
    if (pConfig.type === 'compose' && Array.isArray(pConfig.parts)) {
      const parts = pConfig.parts.map(p => typeof p === 'string' ? buildPiece(p) : fromConfig(p)).filter(Boolean)
      const composed = compose(...parts)
      builtPieces.set(name, composed)
      return composed
    }
    const primitive = fromConfig(pConfig)
    builtPieces.set(name, primitive)
    return primitive
  }

  // A seat's forward step as [dr, dc]. A directional piece is written from
  // the first seat's side and turned to face this way (orientSpec): mirrored
  // for the seat opposite, a quarter turn for a seat on a side.
  function seatAdvance(seat) {
    const advDir = config.advancement || { 0: -1, 1: 1 }
    const advancement = typeof advDir === 'function' ? advDir(seat) : advDir[seat]
    if (Array.isArray(advancement)) return advancement
    return [advancement ?? (seat === 0 ? -1 : 1), 0]
  }

  // Named regions of the board, declared once in frontmatter and referred to by
  // name wherever a piece needs one:
  //
  //     regions:
  //       castle: { rows: [[4, 6], [0, 2]], cols: [2, 4] }
  //       river:  { rows: [3, 3] }
  //
  // `rows` and `cols` are inclusive ranges. Give a list of two ranges to vary by
  // seat - Congo's two castles sit at opposite ends of the board, so one shared
  // region would be wrong for both. A region that is not a rectangle lists its
  // squares instead, as `cells: [[row, col], ...]`: Rollerball's four zones are
  // wedges of a ring and no pair of ranges describes one.
  const namedRegions = config.regions || {}

  //
  // On a board of several planes a region is the same rows and columns on every
  // plane unless it names `layers` too, as a range like `rows` does. Raumschach
  // promotes a White pawn on the far rank of levels A and B only.
  function regionPredicate(ref, playerIdx) {
    const spec = typeof ref === 'string' ? namedRegions[ref] : ref
    if (!spec) return null
    const perSeat = (v) => (Array.isArray(v) && Array.isArray(v[0]) ? v[playerIdx] : v)
    const layers = perSeat(spec.layers)
    // Row, column and plane of a cell. Reading a row as `pos / cols` puts
    // every cell above the first plane past the last row.
    const locate = (pos) => {
      const nCols = topology ? topology.cols : 8
      const plane = topology && topology.rows ? topology.rows * nCols : Infinity
      const local = pos % plane
      return [Math.floor(local / nCols), local % nCols, Math.floor(pos / plane)]
    }
    const inLayers = (l) => !layers || (l >= layers[0] && l <= layers[1])
    // The cells a given number of rings out from the centre, on a board that
    // has rings. Agon's throne is ring 0 and its outer ring is ring 5:
    //     throne: { ring: [0, 0] }
    if (spec.ring) {
      if (!topology || typeof topology.getRing !== 'function') return null
      const [lo, hi] = spec.ring
      return (pos) => {
        const n = topology.getRing(pos)
        return n >= lo && n <= hi
      }
    }
    // Everywhere outside the named regions. Dou Shou Qi's animals walk the
    // land, which is the board less the water and their own den:
    //     land: { not: [water, ownDen] }
    if (spec.not) {
      const excluded = [].concat(spec.not).map(name => regionPredicate(name, playerIdx)).filter(Boolean)
      return (pos) => !excluded.some(inside => inside(pos))
    }
    if (spec.cells) {
      // A list of [row, col] pairs, or a list of two such lists to vary by seat.
      const perSeatCells = Array.isArray(spec.cells[0]) && Array.isArray(spec.cells[0][0])
        ? spec.cells[playerIdx] || []
        : spec.cells
      const keys = new Set(perSeatCells.map(([r, c]) => `${r},${c}`))
      return (pos) => {
        const [r, c, l] = locate(pos)
        return inLayers(l) && keys.has(`${r},${c}`)
      }
    }
    const rows = perSeat(spec.rows)
    const cols = perSeat(spec.cols)
    if (!rows && !cols && !layers) return null
    return (pos) => {
      const [r, c, l] = locate(pos)
      if (rows && (r < rows[0] || r > rows[1])) return false
      if (cols && (c < cols[0] || c > cols[1])) return false
      return inLayers(l)
    }
  }

  // Does this spec, at any depth, need to know which seat it is being built for?
  function needsSeat(spec) {
    if (!spec || typeof spec !== 'object') return false
    if (spec.directional || spec.confine || spec.inward || spec.type === 'positional' || spec.type === 'cross' || spec.type === 'warp') return true
    if (Array.isArray(spec.parts)) return spec.parts.some(needsSeat)
    if (spec.divergent) return needsSeat(spec.divergent.move) || needsSeat(spec.divergent.capture)
    return false
  }

  // One builder for a movement spec, so `confine` and `positional` work wherever
  // a spec is accepted rather than only at the top of a piece. The Crocodile
  // needs both nested inside a `compose`.
  function buildSpec(spec, playerIdx) {
    if (!spec || typeof spec !== 'object') return fromConfig(spec)

    if (spec.type === 'positional' && Array.isArray(spec.cases)) {
      const cases = spec.cases
        .map(c => ({
          where: c.in ? regionPredicate(c.in, playerIdx) : null,
          primitive: buildSpec(c.move || c.spec, playerIdx),
        }))
        .filter(c => c.primitive)
      return positional(cases)
    }

    // A quiet move to any empty cell of a named region, from wherever the
    // piece stands.
    if (spec.type === 'warp') {
      const allows = regionPredicate(spec.to, playerIdx)
      return allows ? warp(allows) : null
    }

    // A leap over a named region to the first cell beyond it, blocked by any
    // piece standing in the region on the way.
    if (spec.type === 'cross') {
      const over = regionPredicate(spec.over, playerIdx)
      return over ? cross(spec.dirs || 'orthogonal', over) : null
    }

    if (spec.type === 'rebound') {
      return reboundRider(spec.dirs, {
        turn: spec.turn,
        maxRebounds: spec.maxRebounds,
        at: spec.at ? regionPredicate(spec.at, playerIdx) : null,
      })
    }

    // `captureOnly` with `targetType` is a capture at range that may take only
    // one kind of piece - Congo's Lion sees the other Lion down an open line.
    if (spec.captureOnly) {
      const wanted = spec.targetType
      const { captureOnly: _c, targetType: _t, ...rest } = spec
      const inner = buildSpec(rest, playerIdx)
      if (!inner) return inner
      return targeted(inner, (victim) => Boolean(victim) && (!wanted || victim.type === wanted))
    }

    // Never further from the centre than where the piece stands. Agon's pieces
    // move "either sideways in the same ring, or towards the throne".
    if (spec.inward) {
      const { inward: _i, ...rest } = spec
      const inner = buildSpec(rest, playerIdx)
      return inner ? inwardOnly(inner) : inner
    }

    if (spec.confine) {
      const allows = regionPredicate(spec.confine, playerIdx)
      const { confine: _ignored, ...rest } = spec
      const inner = buildSpec(rest, playerIdx)
      return allows && inner ? confine(inner, allows) : inner
    }

    if (spec.type === 'compose' && Array.isArray(spec.parts)) {
      const parts = spec.parts
        .map(p => (typeof p === 'string' ? buildPiece(p) : buildSpec(p, playerIdx)))
        .filter(Boolean)
      return compose(...parts)
    }

    return fromConfig(spec)
  }

  // Promotion, for pieces that are not generated by the pawn machinery.
  //
  // `promotionCells` is derived inside derivePawnConfig from the pawn's forward
  // vector, so only a piece declared `movement: pawn` could ever promote. That
  // is fine until a variant has a pawn whose forward direction is a property of
  // where it stands - Rollerball's turns with the ring - because such a piece
  // cannot be a pawn, and stopped being able to promote the moment it stopped
  // being one.
  //
  // Declared as what it actually is: a type, a zone it promotes in, and what it
  // may become.
  //
  //     promotion:
  //       - piece: pawn
  //         in: promotionZone
  //         to: [rook, bishop]
  const promotionRules = Array.isArray(config.promotion) ? config.promotion : []
  const promotionZoneCache = new Map()

  function promotionRuleFor(type, playerIdx) {
    const rule = promotionRules.find(r => r.piece === type)
    if (!rule) return null
    const key = `${type}/${playerIdx}`
    if (!promotionZoneCache.has(key)) {
      promotionZoneCache.set(key, regionPredicate(rule.in, playerIdx))
    }
    const inZone = promotionZoneCache.get(key)
    return inZone ? { inZone, to: rule.to || [], limit: rule.limit || null, leaving: rule.leaving === true } : null
  }

  // `limit` caps how many of a type a side may hold after promoting. Spartan
  // Chess: a hoplite may promote to "any Spartan piece ... this also includes
  // the king, but only if there is only one remaining king in play" (PyChess);
  // Fairy-Stockfish declares `promotionLimit[COMMONER] = 2`.
  //     promotion:
  //       - piece: hoplite
  //         in: hopliteEnd
  //         to: [general, warlord, lieutenant, captain, king]
  //         limit: { king: 2 }
  function withPromotions(moves, type, playerIdx, board) {
    const rule = promotionRuleFor(type, playerIdx)
    if (!rule || !rule.to.length) return moves
    let choices = rule.to
    if (rule.limit && board) {
      const held = {}
      for (const pos of allPositions()) {
        const cell = getCell(board, pos)
        if (cell && cell.owner === playerIdx) held[cell.type] = (held[cell.type] || 0) + 1
      }
      choices = choices.filter(t => rule.limit[t] === undefined || (held[t] || 0) < rule.limit[t])
    }
    const out = []
    for (const m of moves) {
      // `leaving: true` promotes a move that starts in the zone as well as one
      // that ends there. Mansindam: "A piece is promoted when it moves to,
      // from, or within the enemy camp."
      if (!rule.inZone(m.to) && !(rule.leaving && m.from !== undefined && rule.inZone(m.from))) { out.push(m); continue }
      for (const promo of choices) out.push({ ...m, promotion: promo })
    }
    return out
  }

  // Every piece's movement for every seat, built once. Check is tested by
  // asking every enemy piece whether it attacks the King, so this is asked
  // for every piece on the board for every move tried; walking the spec and
  // composing a key each time was a tenth of Gygax Chess for Four's search
  // (engine#267).
  const builtForSeat = new Map()
  function buildPieceForPlayer(name, playerIdx) {
    let bySeat = builtForSeat.get(name)
    if (bySeat && bySeat.has(playerIdx)) return bySeat.get(playerIdx)
    if (!bySeat) { bySeat = new Map(); builtForSeat.set(name, bySeat) }
    const built = buildPieceForSeat(name, playerIdx)
    bySeat.set(playerIdx, built)
    return built
  }

  function buildPieceForSeat(name, playerIdx) {
    const pConfig = pieceConfigs[name]
    if (!pConfig || pConfig.movement === 'pawn') return null
    if (!needsSeat(pConfig)) return buildPiece(name)

    const key = `${name}__p${playerIdx}`
    if (builtPieces.has(key)) return builtPieces.get(key)
    const spec = pConfig.directional ? orientSpec(pConfig, seatAdvance(playerIdx), 'reflect') : pConfig
    const built = buildSpec(spec, playerIdx)
    builtPieces.set(key, built)
    return built
  }

  let topology = null
  let pawnConfig = null

  function derivePawnConfig(topo, board) {
    if (config.pawnConfig) return normalizePawnConfig(config.pawnConfig)
    if (topo && typeof topo.pawnGeometry === 'function') return deriveTopologyPawnConfig(topo)
    if (config.hexPawnConfig && topo && topo.getAllCells) {
      return deriveHexPawnConfig(topo, config.hexPawnConfig, board)
    }
    if (topo && topo.rows !== undefined && topo.cols !== undefined) {
      return deriveGridPawnConfig(topo, board)
    }
    return null
  }

  // A board whose "forward" is not one direction says what a pawn's is. On the
  // trisected hexagon a pawn heads for the centre in its own sector and away
  // from it once across, and promotes on whichever back rank it reaches, so no
  // single vector or rank can describe it (engine#26). The board hands back
  // opaque directions that its own `step` understands.
  function deriveTopologyPawnConfig(topo) {
    const forwardDir = {}, captureDirections = {}, startCells = {}, promotionCells = {}, doubleStep = {}
    const wantsDouble = config.doubleStep !== false
    for (let seat = 0; seat < seatCount(); seat++) {
      const g = topo.pawnGeometry(seat)
      forwardDir[seat] = g.forward
      captureDirections[seat] = g.captures
      startCells[seat] = new Set(g.startCells)
      promotionCells[seat] = new Set(g.promotionCells)
      doubleStep[seat] = typeof config.doubleStep === 'object' ? !!config.doubleStep[seat] : wantsDouble
    }
    return { forwardDir, startCells, promotionCells, captureDirections, doubleStep }
  }

  function deriveHexPawnConfig(topo, hexConfig, board) {
    const forwardDir = {}
    const startCells = { 0: new Set(), 1: new Set() }
    const promotionCells = { 0: new Set(), 1: new Set() }
    const captureDirections = {}

    for (const player of [0, 1]) {
      forwardDir[player] = hexConfig.forwardDir[player]
      captureDirections[player] = hexConfig.captureDirections[player]
      if (hexConfig.startCells && hexConfig.startCells[player]) {
        for (const cell of hexConfig.startCells[player]) startCells[player].add(cell)
      }
    }

    if (hexConfig.promotionCells) {
      for (const player of [0, 1]) {
        if (hexConfig.promotionCells[player]) {
          for (const cell of hexConfig.promotionCells[player]) promotionCells[player].add(cell)
        }
      }
    } else {
      for (const cell of topo.getAllCells()) {
        for (const player of [0, 1]) {
          if (topo.step(cell, forwardDir[player]) === null) {
            promotionCells[player].add(cell)
          }
        }
      }
    }

    // Where a pawn may double-step from, when the variant does not list it:
    // every cell one of that side's pawns starts on. Gliński: "a pawn on its
    // starting cell, or on the starting cell of any other pawn of its colour".
    // A variant with an exception (McCooey's f-file pawn) lists its cells.
    if (board) {
      const pawnType = config.pawnType || 'pawn'
      for (const player of [0, 1]) {
        if (hexConfig.startCells && hexConfig.startCells[player]) continue
        for (const cell of topo.getAllCells()) {
          const piece = getCell(board, cell)
          if (piece && piece.type === pawnType && piece.owner === player) startCells[player].add(cell)
        }
      }
    }
    // The board-wide `doubleStep` key decides, as it does on a grid, unless
    // the hex block says otherwise.
    const wants = config.doubleStep !== false
    const doubleStep = hexConfig.doubleStep || { 0: wants, 1: wants }
    const result = { forwardDir, startCells, promotionCells, captureDirections, doubleStep }
    // A pawn with more than one forward step (Brusky's: "forward left or
    // forward right"), captures it may make only from its start cell, and
    // whether an enemy in one forward cell blocks them all.
    if (hexConfig.moveDirections) result.moveDirections = hexConfig.moveDirections
    if (hexConfig.initialCaptureDirections) result.initialCaptureDirections = hexConfig.initialCaptureDirections
    if (hexConfig.enemyBlocksAllForward) result.enemyBlocksAllForward = true
    return result
  }

  // The line each army's pawns start on: a rank for an army that advances up
  // or down the board, a file for one that advances across it. Counted by
  // rank alone, a side army's pawns (one to a rank) gave a rank that was then
  // read as its file, and no pawn of Vierschach's East or West army stood on
  // it, so none had its double step (engine#246).
  function findPawnStartRows(board, cols, acrossFor = () => false) {
    if (!board || !Array.isArray(board)) return null
    const pawnType = config.pawnType || 'pawn'
    const playerCount = config.playerCount || 2
    const rowCounts = {}
    for (let p = 0; p < playerCount; p++) rowCounts[p] = new Map()
    for (let idx = 0; idx < board.length; idx++) {
      const cell = board[idx]
      if (!cell || cell.type !== pawnType) continue
      // The row within its plane: the same rank on two planes is one rank.
      const plane = topology && topology.rows ? topology.rows * cols : Infinity
      const row = Math.floor((idx % plane) / cols)
      const line = acrossFor(cell.owner) ? (idx % plane) % cols : row
      const counts = rowCounts[cell.owner]
      if (!counts) continue
      counts.set(line, (counts.get(line) || 0) + 1)
    }
    const result = {}
    for (let player = 0; player < playerCount; player++) {
      let bestRow = -1, bestCount = 0
      for (const [row, count] of rowCounts[player]) {
        if (count > bestCount) { bestRow = row; bestCount = count }
      }
      if (bestRow >= 0) result[player] = bestRow
    }
    return Object.keys(result).length > 0 ? result : null
  }

  function deriveGridPawnConfig(topo, board) {
    const { rows, cols } = topo
    const playerCount = config.playerCount || 2
    const advDir = config.advancement || { 0: -1, 1: 1 }
    const forwardDir = {}
    const startCells = {}
    const promotionCells = {}
    const captureDirections = {}
    for (let p = 0; p < playerCount; p++) { startCells[p] = new Set(); promotionCells[p] = new Set() }

    const across = (player) => {
      const raw = typeof advDir === 'function' ? advDir(player) : advDir[player]
      return Array.isArray(raw) && raw[0] === 0 && raw[1] !== 0
    }
    const derivedRows = config.pawnStartRow || findPawnStartRows(board, cols, across)

    for (let player = 0; player < playerCount; player++) {
      const raw = typeof advDir === 'function' ? advDir(player) : advDir[player]
      const vec = Array.isArray(raw) ? raw : [raw || -1, 0]
      forwardDir[player] = vec
      const dr = vec[0], dc = vec[1]
      const isVertical = dr !== 0 && dc === 0
      const defaultStart = isVertical ? (dr === -1 ? rows - 2 : 1) : (dc === -1 ? cols - 2 : 1)
      const startRow = derivedRows ? derivedRows[player] : defaultStart
      const defaultPromo = isVertical ? (dr === -1 ? 0 : rows - 1) : (dc === -1 ? 0 : cols - 1)
      // A variant may name a single promotion rank (`promotionRow`) or a band
      // of them (`promotionZone`), the way the shogi-derived chess variants do.
      // The zone is given from the far edge inwards and mirrored for the player
      // moving the other way, so one declaration serves both sides.
      const zone = config.promotionZone
      const promoRows = zone
        ? zone.map(r => (dr === 1 || dc === 1 ? rows - 1 - r : r))
        : [config.promotionRow ? config.promotionRow[player] : defaultPromo]
      // A start or promotion rank is that rank on every plane. Built for the
      // first plane only, a pawn on Alice's second board reached the last rank
      // and stayed a pawn.
      const planes = topo.layers || 1
      const onEveryPlane = (set, index) => {
        for (let l = 0; l < planes; l++) set.add(l * rows * cols + index)
      }
      if (isVertical) {
        for (let c = 0; c < cols; c++) onEveryPlane(startCells[player], topo.toIndex(startRow, c))
        for (const pr of promoRows) {
          if (pr < 0 || pr >= rows) continue
          for (let c = 0; c < cols; c++) onEveryPlane(promotionCells[player], topo.toIndex(pr, c))
        }
      } else {
        for (let r = 0; r < rows; r++) onEveryPlane(startCells[player], topo.toIndex(r, startRow))
        for (const pc of promoRows) {
          if (pc < 0 || pc >= cols) continue
          for (let r = 0; r < rows; r++) onEveryPlane(promotionCells[player], topo.toIndex(r, pc))
        }
      }
      // A variant whose pawns promote somewhere a rank cannot describe names
      // the region instead, and the region replaces the rank.
      if (config.promotionRegion) {
        const inRegion = regionPredicate(config.promotionRegion, player)
        promotionCells[player] = new Set(allPositions().filter(inRegion))
      }
      // `pawnStartCells: setup`: a pawn may make its first-move double step
      // from wherever the opening position puts one, on more than one rank.
      // Wolf Chess: "All pawns, also those starting on the third rank has the
      // possibility to make a double move when it has not been moved yet."
      if (config.pawnStartCells === 'setup' && Array.isArray(board)) {
        const pawnType = config.pawnType || 'pawn'
        startCells[player] = new Set(board.flatMap((cell, idx) => (cell && cell.type === pawnType && cell.owner === player ? [idx] : [])))
      }
      if (isVertical) {
        captureDirections[player] = [[dr, -1], [dr, 1]]
      } else {
        captureDirections[player] = [[-1, dc], [1, dc]]
      }
    }
    let doubleStep
    if (typeof config.doubleStep === 'object') {
      doubleStep = config.doubleStep
    } else {
      const val = config.doubleStep !== false
      doubleStep = {}
      for (let p = 0; p < playerCount; p++) doubleStep[p] = val
    }
    const result = { forwardDir, startCells, promotionCells, captureDirections, doubleStep }
    if (config.pawnMoveDirections) result.moveDirections = config.pawnMoveDirections
    if (config.pawnCaptureDirections) {
      for (const [p, dirs] of Object.entries(config.pawnCaptureDirections)) {
        captureDirections[p] = dirs
      }
    }
    return result
  }

  function init(pluginConfig, { request }) {
    topology = request('core.topology')
    nextSeatAfter = request('core.players')?.nextSeat || null
    seatsDueAfter = request('core.players')?.seatsAfter || null
    // A hex board has a knight of its own. Asked of the board rather than
    // assumed from "not a grid", because a board of quadrilaterals is not a
    // grid either and its knight is the ordinary one.
    const hexKnight = topology && topology.getDirections && topology.getDirections('hex-knight')
    if (hexKnight && hexKnight.length && !topology.rows && pieceConfigs.knight && pieceConfigs.knight.offsets === 'knight') {
      pieceConfigs.knight = { ...pieceConfigs.knight, offsets: 'hex-knight' }
    }
    const rng = request('core.rng')
    let rawSetup = pluginConfig.setup || config.setup
    if (config.randomSetup && rng && typeof rawSetup === 'string') {
      const ranks = rawSetup.split('/')
      const totalRows = topology ? topology.rows : 8
      const cols = topology ? topology.cols : 8
      if (ranks.length >= totalRows) {
        const pawnChar = (config.pawnType || 'pawn')[0].toLowerCase()
        const pieceRanks = []
        for (let i = 0; i < totalRows; i++) {
          const raw = ranks[i].replace(/\d+/g, '')
          const chars = raw.toLowerCase().split('')
          const nonPawn = chars.filter(ch => ch !== pawnChar).length
          if (nonPawn >= Math.floor(cols * 0.6)) {
            const isUpper = raw === raw.toUpperCase()
            pieceRanks.push({ idx: i, isUpper })
          }
        }
        if (pieceRanks.length >= 1) {
          const pieces = ranks[pieceRanks[0].idx].replace(/\d+/g, '').toLowerCase().split('')
          const shuffled = randomBackRank(rng, { width: cols, pieces, castling: !!config.castling })
          for (const pr of pieceRanks) {
            ranks[pr.idx] = pr.isUpper ? shuffled.toUpperCase() : shuffled
          }
          rawSetup = ranks.join('/')
        }
      }
    }
    const setupInput = typeof rawSetup === 'function' ? rawSetup(rng) : rawSetup

    let board
    // An array of STRINGS is a position written one plane at a time - Alice
    // Chess gives its two boards as two FENs - and the topology lays them end
    // to end. An array of cells is a board that has already been built, which
    // is what a generated setup returns.
    if (Array.isArray(setupInput) && setupInput.every(x => typeof x === 'string')) {
      board = topology.parsePosition(setupInput, vocabulary)
    } else if (Array.isArray(setupInput)) {
      board = setupInput
    } else if (typeof setupInput === 'object') {
      board = setupInput
    } else {
      board = topology.parsePosition(setupInput, vocabulary)
    }

    pawnConfig = derivePawnConfig(topology, board)
    const arrangement = pluginConfig.arrangement
    originBoard = typeof arrangement === 'string' ? topology.parsePosition(arrangement, vocabulary) : board
    throwRng = rng || null

    const state = {
      board,
      halfmoveClock: 0,
      fullmoveNumber: 1,
    }

    if (config.castling) {
      state.castlingRights = {}
      for (let seat = 0; seat < seatCount(); seat++) {
        state.castlingRights[seat] = isCastlingEnabled(seat) ? { king: true, queen: true } : { king: false, queen: false }
      }
    }
    // Boards played by their own seats keep their own en passant square: the
    // turn order moves between boards, so a move on one must not clear the
    // chance a double step just gave the other.
    if (config.enPassant && boardsHaveSeats()) state.enPassantBoards = {}
    if (isBoardMatch()) state.boardResults = {}
    if (config.enPassant) {
      state.enPassantTarget = null
    }
    if (config.drops) {
      state.hands = Array.from({ length: seatCount() }, () => [])
    }
    if (hostage) state.prisons = Array.from({ length: seatCount() }, () => [])
    // S-Chess holds its Hawk and Elephant in reserve from the first move rather
    // than winning them by capture, so the hand is seeded rather than earned.
    // `hand: true` was declared in frontmatter and read nowhere, because a hand
    // was only ever a by-product of `drops`, which this variant does not use
    // (engine#158).
    if (config.initialHands) {
      state.hands = [config.initialHands[0].slice(), config.initialHands[1].slice()]
    }
    // A gate opens on the square a back-rank piece vacates, once, the first time
    // it leaves. Recorded as the squares still holding the piece that started on
    // them; a square leaves the list when its piece moves, gated or not. An
    // array rather than a Set because the slice has to stay serialisable.
    if (config.gating) {
      const nCols = topology ? topology.cols : 8
      const nRows = topology ? topology.rows : 8
      const pawnType = config.pawnType || 'pawn'
      state._gateSquares = [0, 1].map(seat => {
        const row = seat === 0 ? nRows - 1 : 0
        const out = []
        for (let c = 0; c < nCols; c++) {
          const idx = row * nCols + c
          const cell = state.board[idx]
          if (cell && cell.owner === seat && cell.type !== pawnType) out.push(idx)
        }
        return out
      })
    }
    // Seeded here because nothing else ever created it. The only code that
    // incremented `checkCount` sat inside searchMakeMove - the AI's make and
    // unmake path - behind a `state.checkCount &&` guard that was never true,
    // so in a real game the counter did not exist and was never raised.
    // single-check, three-check and five-check have therefore never ended on a
    // check: all three are in the playable count and all three played as
    // ordinary chess (engine#88, and the same class as #158).
    if (config.checkThreshold) {
      state.checkCount = { 0: 0, 1: 0 }
    }
    if (config.placementPieces) {
      state.phase = 'placement'
      state._toPlace = [config.placementPieces[0].slice(), config.placementPieces[1].slice()]
    }

    if (config.initState) {
      config.initState(state)
    }

    return state
  }


  function getCell(board, pos) {
    if (Array.isArray(board)) return board[pos]
    return board[pos] || null
  }

  function setCell(board, pos, value) {
    board[pos] = value
  }

  function cloneBoard(board) {
    if (Array.isArray(board)) return board.map(c => c ? { ...c } : null)
    const clone = {}
    for (const k of Object.keys(board)) clone[k] = board[k] ? { ...board[k] } : null
    return clone
  }

  function applyMoveToBoard(board, move) {
    if (move.castle) {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
      setCell(board, move.rookTo, getCell(board, move.rookFrom))
      setCell(board, move.rookFrom, null)
    } else if (move.captured !== undefined && move.captured !== null) {
      // A capture from afar leaves the capturer where it stands: `to` is its
      // own square. Moving it there and then clearing its origin deleted it.
      if (move.to !== move.from) {
        setCell(board, move.to, getCell(board, move.from))
        setCell(board, move.from, null)
      }
      setCell(board, move.captured, null)
    } else if (move.to !== move.from) {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
    }
    if (move.promotion) {
      setCell(board, move.to, { type: move.promotion, owner: getCell(board, move.to)?.owner ?? 0 })
    }
    if (move.becomes) setCell(board, move.to, { ...getCell(board, move.to), type: move.becomes })
    if (move.pulled !== undefined) setCell(board, move.pulled, null)
  }

  function searchMakeMove(state, move, playerIdx) {
    const undo = {
      fromPiece: state.board[move.from],
      toPiece: state.board[move.to],
      castlingRights: state.castlingRights,
      enPassantTarget: state.enPassantTarget,
      enPassantPawn: state.enPassantPawn,
      enPassantSeat: state.enPassantSeat,
      enPassantBoards: state.enPassantBoards,
      halfmoveClock: state.halfmoveClock,
      fullmoveNumber: state.fullmoveNumber,
    }
    if (move.castle) {
      undo.rookFromPiece = state.board[move.rookFrom]
      undo.rookToPiece = state.board[move.rookTo]
      state.board[move.to] = state.board[move.from]
      state.board[move.from] = null
      state.board[move.rookTo] = state.board[move.rookFrom]
      state.board[move.rookFrom] = null
    } else if (move.captured !== undefined && move.captured !== null) {
      undo.capturedPiece = state.board[move.captured]
      undo.capturedPos = move.captured
      if (move.to !== move.from) {
        state.board[move.to] = state.board[move.from]
        state.board[move.from] = null
      }
      state.board[move.captured] = null
    } else if (move.to !== move.from) {
      state.board[move.to] = state.board[move.from]
      state.board[move.from] = null
    }
    if (move.promotion) {
      undo.promotedFrom = state.board[move.to]
      state.board[move.to] = { type: move.promotion, owner: playerIdx }
    }
    if (move.becomes) state.board[move.to] = { ...state.board[move.to], type: move.becomes }
    if (move.pulled !== undefined) {
      undo.pulledPiece = state.board[move.pulled]
      state.board[move.pulled] = null
    }

    const piece = state.board[move.to]
    if (piece && state.castlingRights) {
      const cr = state.castlingRights
      let changed = false
      const royalType = royalTypeFor(playerIdx)
      const rookType = config.rookType || 'rook'
      if (piece.type === royalType) {
        if (cr[playerIdx]?.king || cr[playerIdx]?.queen) {
          state.castlingRights = { ...cr, [playerIdx]: { king: false, queen: false } }
          changed = true
        }
      }
      // The same reading of which Rook is which as applyMove's, so a board
      // that declares its castling rank (hex) is searched as it is played.
      if (!changed && piece.type === rookType && topology) {
        const next = deepCopyCastling(cr)
        updateRookCastling(move.from, playerIdx, next)
        state.castlingRights = next
      }
      if (undo.toPiece && undo.toPiece.type === rookType && topology) {
        const next = deepCopyCastling(state.castlingRights || cr)
        updateRookCastling(move.to, undo.toPiece.owner, next)
        state.castlingRights = next
      }
    }

    const kept = keptEnPassant(state, state.board, playerIdx)
    state.enPassantTarget = kept.target
    state.enPassantPawn = kept.pawn
    state.enPassantSeat = kept.seat
    // The square a double step passed over, asked of the board as the game's
    // own move does. Index arithmetic (`cols * 2`) found it on a grid only, so
    // search never saw en passant on a hex board.
    if (piece && leavesEnPassant(piece.type) && config.enPassant && pawnConfig) {
      const crossed = crossedByPawn(move.from, move.to, pawnSeatOf(piece, playerIdx))
      if (crossed) {
        state.enPassantTarget = crossed
        state.enPassantPawn = move.to
        state.enPassantSeat = playerIdx
      }
    }
    if (state.enPassantBoards) {
      state.enPassantBoards = withEnPassant(state.enPassantBoards, planeOf(move.from), state.enPassantTarget, state.enPassantPawn)
    }

    if (undo.toPiece || undo.pulledPiece || (pawnResetsQuiet && piece && piece.type === (config.pawnType || 'pawn'))) {
      state.halfmoveClock = 0
    } else {
      state.halfmoveClock = undo.halfmoveClock + 1
    }
    state.fullmoveNumber = playerIdx === 1 ? undo.fullmoveNumber + 1 : undo.fullmoveNumber

    if (config.checkThreshold && state.checkCount && (config.playerCount || 2) <= 2) {
      undo.checkCount = state.checkCount
      const opponent = 1 - playerIdx
      if (isInCheck(state.board, opponent)) {
        state.checkCount = { ...state.checkCount, [playerIdx]: state.checkCount[playerIdx] + 1 }
      }
    }

    return undo
  }

  function searchUnmakeMove(state, move, undo) {
    putBack(state.board, move.from, undo.fromPiece)
    putBack(state.board, move.to, undo.toPiece)
    if (move.castle) {
      putBack(state.board, move.rookFrom, undo.rookFromPiece)
      putBack(state.board, move.rookTo, undo.rookToPiece)
    }
    if (undo.capturedPos !== undefined && undo.capturedPos !== null) {
      putBack(state.board, undo.capturedPos, undo.capturedPiece)
    }
    if (move.pulled !== undefined) putBack(state.board, move.pulled, undo.pulledPiece)
    state.castlingRights = undo.castlingRights
    state.enPassantTarget = undo.enPassantTarget
    state.enPassantPawn = undo.enPassantPawn
    state.enPassantSeat = undo.enPassantSeat
    if (undo.enPassantBoards !== undefined) state.enPassantBoards = undo.enPassantBoards
    state.halfmoveClock = undo.halfmoveClock
    state.fullmoveNumber = undo.fullmoveNumber
    if (undo.checkCount !== undefined) state.checkCount = undo.checkCount
  }

  // The board's orthogonal directions as axes: one of each opposite pair.
  function lineAxes() {
    const dirs = (topology && topology.getDirections ? topology.getDirections('orthogonal') : null) || []
    const arrays = dirs.filter(Array.isArray)
    return arrays.filter((d, i) => !arrays.slice(0, i).some(e => e.length === d.length && e.every((v, k) => v === -d[k])))
  }

  let _cachedPositions = null
  function allPositions() {
    if (_cachedPositions) return _cachedPositions
    if (topology && topology.getAllCells) {
      _cachedPositions = topology.getAllCells()
      return _cachedPositions
    }
    const size = topology ? topology.rows * topology.cols : 64
    const result = []
    for (let i = 0; i < size; i++) result.push(i)
    _cachedPositions = result
    return result
  }

  function buildViewBoard(board, playerIdx) {
    if (Array.isArray(board)) {
      return board.map(cell => {
        if (cell === null) return null
        return { friendly: cell.owner === playerIdx, enemy: cell.owner !== playerIdx, ...cell }
      })
    }
    const view = {}
    for (const pos of allPositions()) {
      const cell = board[pos] || null
      if (cell === null) {
        view[pos] = null
      } else {
        view[pos] = { friendly: cell.owner === playerIdx, enemy: cell.owner !== playerIdx, ...cell }
      }
    }
    return view
  }


  // `mustCross: { size: 2 }`: the board is ruled into blocks of size × size
  // cells, and a move must end in a block other than the one it began in.
  // Grid Chess: "A move is only legal if the piece crosses at least one grid
  // line", and "Check only exists if the checking piece's attack crosses a
  // grid line". A straight line cannot leave a block and come back into it,
  // so a move crosses a line exactly when its two ends lie in different blocks.
  const crossSize = config.mustCross ? config.mustCross.size : 0
  function sameBlock(a, b) {
    const [r1, c1] = topology.toRC(a)
    const [r2, c2] = topology.toRC(b)
    return Math.floor(r1 / crossSize) === Math.floor(r2 / crossSize) && Math.floor(c1 / crossSize) === Math.floor(c2 / crossSize)
  }
  const crossing = (moves) => (crossSize ? moves.filter(m => m.to === undefined || m.to === m.from || !sameBlock(m.from, m.to)) : moves)

  function generateMovesForPiece(from, slice, playerIdx, viewBoard) {
    return crossing(generateMovesForPieceAnywhere(from, slice, playerIdx, viewBoard))
  }

  function generateMovesForPieceAnywhere(from, slice, playerIdx, viewBoard) {
    const piece = getCell(slice.board, from)
    if (!piece) return []
    const pConfig = pieceConfigs[piece.type]
    if (!pConfig) return []
    if (isFrozen(slice.board, from)) return []

    if (pConfig.movement === 'pawn') {
      return withLineCaptures(withAntiRoyalCaptures(generatePawnMoves(from, slice, playerIdx), slice.board, from), slice.board, from)
    }

    const primitive = buildPieceForPlayer(piece.type, playerIdx)
    if (!primitive) return []

    if (!viewBoard) viewBoard = buildViewBoard(slice.board, playerIdx)
    const moves = primitive.genMoves(topology, from, viewBoard)
    // A piece that captures without moving says which cell it took as `via`.
    // Everywhere else in this plugin the taken cell is `captured`, which is
    // what the appliers and the undo already honour.
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i]
      if (m.via !== undefined && m.to === m.from) {
        const { via, ...rest } = m
        moves[i] = { ...rest, captured: via }
      }
    }
    return withPulls(withPromotions(withLineCaptures(withAntiRoyalCaptures(withCaptureRules(moves, slice.board), slice.board, from), slice.board, from), piece.type, playerIdx, slice.board), slice.board, from, piece)
  }

  // `captureBy: [approach, withdrawal]` replaces capture by replacement with
  // Fanorona's. Peter Aronson's Fanorona Chess,
  // chessvariants.com/other.dir/fanorona-chess.html: "It is never possible in
  // Fanorona Chess to move into an occupied square. Capture by approach and
  // capture by withdrawal may not both occur as the result of a single move --
  // one form of capture must be selected. If a piece moves in such a way as so
  // that it could capture, one of its possible captures must be made. However,
  // a piece is not required to move in such a way as to capture if
  // noncapturing moves are available. Capture by withdrawal occurs when a
  // piece is adjacent to an opposing piece, and moves away from it in the same
  // line. Capture by approach occurs when a piece is moved next to an opposing
  // piece in the same line as the movement." Only the first piece in the line
  // is taken.
  //
  // A move's line is the direction it leaves in and the direction it arrives
  // in: one direction for a step or a slide, two for the Knight, which "first
  // moves one step diagonally, then one step orthogonally outward" (or the
  // other way round from a point with no diagonals). Withdrawal takes the
  // piece behind the first step; approach the piece beyond the last.
  const captureBy = new Set(config.captureBy || [])
  let lostInPlay = null
  const allDirections = () => topology.getDirections('all')
  const diagonalKey = new Set()
  function isDiagonalDirection(dir) {
    if (!diagonalKey.size) for (const d of topology.getDirections('diagonal')) diagonalKey.add(String(d))
    return diagonalKey.has(String(dir))
  }

  function lineOfMove(from, to) {
    const limit = allPositions().length
    for (const dir of allDirections()) {
      let cell = from
      for (let i = 0; i < limit; i++) {
        cell = topology.step(cell, dir)
        if (cell === null || cell === undefined) break
        if (cell === to) return { first: dir, last: dir }
      }
    }
    for (const first of allDirections()) {
      const mid = topology.step(from, first)
      if (mid === null || mid === undefined) continue
      for (const last of allDirections()) {
        if (isDiagonalDirection(first) === isDiagonalDirection(last)) continue
        if (topology.step(mid, last) === to) return { first, last }
      }
    }
    return null
  }

  function lineCapturesOf(board, from, to, owner) {
    const line = lineOfMove(from, to)
    if (!line) return []
    const victims = []
    const enemyAt = (cell) => {
      const there = cell === null || cell === undefined ? null : getCell(board, cell)
      return Boolean(there && there.owner !== owner)
    }
    if (captureBy.has('approach')) {
      const ahead = topology.step(to, line.last)
      if (enemyAt(ahead)) victims.push(ahead)
    }
    if (captureBy.has('withdrawal')) {
      const behind = topology.step(from, line.first.map(x => -x))
      if (enemyAt(behind)) victims.push(behind)
    }
    return victims
  }

  function withLineCaptures(moves, board, from) {
    if (!captureBy.size) return moves
    const mover = getCell(board, from)
    if (!mover) return moves
    const out = []
    for (const m of moves) {
      if (m.from === undefined || m.castle) { out.push(m); continue }
      if (getCell(board, m.to)) continue
      const victims = lineCapturesOf(board, m.from, m.to, mover.owner)
      if (!victims.length) { out.push(m); continue }
      for (const captured of victims) out.push({ ...m, capture: true, captured })
    }
    return out
  }

  // `kingFirstLeap` lists leaps a King may make as its first move, onto an
  // empty cell and capturing nothing, and not out of check. Fanorona Chess:
  // "Kings may make a noncapturing Knight's move as their first move if they
  // are not in check at the time."
  //
  // The object form adds `over: legal`. Metamachy: "it cannot do so if the King
  // could not have been legally moved to the square it jumps over, had that
  // square been empty. The King can reach a square a Knight jump away through
  // both the orthogonally and diagonally adjacent intermediate square, and
  // both these squares must be under attack to prevent the jump."
  //     kingFirstLeap: { offsets: [[-2, 0], [-2, -1], ...], over: legal }
  const firstLeap = Array.isArray(config.kingFirstLeap) ? { offsets: config.kingFirstLeap } : config.kingFirstLeap || null

  // The squares a leap passes over: the midpoint of a straight or diagonal
  // leap, and for a Knight's leap both the orthogonal and the diagonal
  // neighbour on the way.
  function leapIntermediates([dr, dc]) {
    if (dr % 2 === 0 && dc % 2 === 0) return [[dr / 2, dc / 2]]
    const orthogonal = [Math.abs(dr) === 2 ? dr / 2 : 0, Math.abs(dc) === 2 ? dc / 2 : 0]
    return [orthogonal, [Math.sign(dr), Math.sign(dc)]]
  }

  function kingFirstLeaps(kingFrom, slice, playerIdx) {
    if (!firstLeap || slice._royalMoved?.[playerIdx]) return []
    if (isInCheck(slice.board, playerIdx)) return []
    const king = getCell(slice.board, kingFrom)
    const moves = []
    for (const [dr0, dc] of firstLeap.offsets) {
      const offset = [playerIdx === 1 ? -dr0 : dr0, dc]
      const [to] = topology.leapTargets(kingFrom, [offset])
      if (to === undefined || getCell(slice.board, to) !== null) continue
      if (firstLeap.over === 'legal') {
        const passable = leapIntermediates(offset).some(step => {
          const via = topology.step(kingFrom, step)
          if (via === null || via === undefined) return false
          const board = cloneBoard(slice.board)
          setCell(board, kingFrom, null)
          setCell(board, via, king)
          return !isInCheck(board, playerIdx)
        })
        if (!passable) continue
      }
      moves.push({ from: kingFrom, to })
    }
    return moves
  }

  // What a side has lost, kept for `promotionChoices: lost`, and whether its
  // King has moved, kept for `kingFirstLeap`.
  function countsBySeat(board) {
    const counts = {}
    for (const pos of allPositions()) {
      const cell = getCell(board, pos)
      if (!cell) continue
      counts[cell.owner] ||= {}
      counts[cell.owner][cell.type] = (counts[cell.owner][cell.type] || 0) + 1
    }
    return counts
  }

  function applyMoveTrackingLosses(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || move.from === undefined) return result
    const mover = full.__players.currentIndex
    const moving = getCell(slice.board, move.from)
    const before = countsBySeat(slice.board)
    const after = countsBySeat(state.board)
    const lost = Array.from({ length: seatCount() }, (_, seat) => [...((slice._lost || [])[seat] || [])])
    if (move.promotion && moving) {
      // The pawn became the piece: neither is lost, and the piece is used up.
      before[mover][moving.type] -= 1
      before[mover][move.promotion] = (before[mover][move.promotion] || 0) + 1
      const used = lost[mover].indexOf(move.promotion)
      if (used >= 0) lost[mover].splice(used, 1)
    }
    for (const [seat, types] of Object.entries(before)) {
      for (const [type, n] of Object.entries(types)) {
        for (let k = (after[seat]?.[type] || 0); k < n; k++) lost[seat].push(type)
      }
    }
    const royalMoved = [...(slice._royalMoved || [])]
    if (moving && isRoyal(moving.type, mover)) royalMoved[mover] = true
    const tracked = { ...state, _lost: lost, _royalMoved: royalMoved }
    return result && result.state ? { ...result, state: tracked } : tracked
  }

  // `pull` gives a piece a second action: Hole Chess's "tractor beam".
  // Gary K. Gifford, chessvariants.com/44.dir/hole-chess.html: "Action 1: The
  // piece moves and possibly captures ... Action 2: The piece targets an
  // opponent's piece in its direct line of fire, and as long as a single hole
  // exists in line between the attacker and the target, the target is drawn
  // along the line of attack until it falls through the hole, and is thus
  // eliminated. Action 2 cannot be performed if two holes exist between the
  // attacker and the target. ... either action or both actions can be
  // completed on the same turn ... a piece can stay where it is and initiate
  // action 2." A hole is a topology blocker.
  //     pull: { lines: { queen: all, rook: orthogonal, psBishop: diagonal } }
  // A move that also pulls carries the cell it emptied as `pulled`; a pull
  // made standing still is a capture without moving.
  const pullLines = config.pull?.lines || {}

  function pullTargets(board, at, piece) {
    const lines = pullLines[piece.type]
    if (!lines || !topology.isBlocker) return []
    const dirs = typeof lines === 'string' ? topology.getDirections(lines) : lines
    const targets = []
    for (const dir of dirs) {
      let cell = at
      let holes = 0
      for (;;) {
        cell = topology.step(cell, dir)
        if (cell === null || cell === undefined) break
        if (topology.isBlocker(cell)) {
          if (++holes > 1) break
          continue
        }
        const there = getCell(board, cell)
        if (!there) continue
        if (there.owner !== piece.owner && holes > 0) targets.push(cell)
        break
      }
    }
    return targets
  }

  function withPulls(moves, board, from, piece) {
    if (!pullLines[piece.type]) return moves
    const out = [...moves]
    for (const m of moves) {
      if (m.castle) continue
      const after = cloneBoard(board)
      applyMoveToBoard(after, m)
      for (const pulled of pullTargets(after, m.to, piece)) out.push({ ...m, pulled })
    }
    for (const target of pullTargets(board, from, piece)) out.push({ from, to: from, captured: target, capture: true })
    return out
  }

  // The live move's half of a pull: whatever else the move did, the pulled
  // piece has fallen through the hole.
  function applyMovePulling(inner, move, slice, full) {
    const result = inner(move, slice, full)
    if (move.pulled === undefined) return result
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const board = cloneBoard(state.board)
    setCell(board, move.pulled, null)
    const pulled = { ...state, board, halfmoveClock: 0 }
    return result && result.state ? { ...result, state: pulled } : pulled
  }

  // Who a dropped piece belongs to. Normally the player dropping it; in
  // Stupidhouse partners share a colour, so the piece a partner captured is
  // the enemy's colour, and "he gives the piece to his partner, that must place
  // the piece on the board" - as the opponent's piece (`dropsFor: opponent`).
  function dropOwner(playerIdx, cell) {
    if (config.dropsFor !== 'opponent') return playerIdx
    if (boardsHaveSeats()) {
      const seats = topology.layerSeats[planeOf(cell)] || []
      const other = seats.find(seat => seat !== playerIdx)
      if (other !== undefined) return other
    }
    return seatCount() === 2 ? 1 - playerIdx : playerIdx
  }

  // A drop is a move like any other: it may not leave the dropper's own King in
  // check. Drops skip the general check filter, which simulates a piece moving
  // from somewhere, and nothing checked them instead - so a player in check
  // could drop a piece anywhere on the board and ignore it.
  //
  // `dropMayNotCheck` is Tandem Chess's rule: "One is not allowed to give check
  // or mate with a dropped piece."
  function dropIsLegal(board, move, playerIdx) {
    if (config.noCheck) return true
    const placed = board.slice ? board.slice() : { ...board }
    placed[move.to] = { type: move.type, owner: dropOwner(playerIdx, move.to) }
    if (isInCheck(placed, playerIdx)) return false
    if (config.dropMayNotCheck) {
      // Only the Kings on the board it lands on can be checked by it.
      const seats = boardsHaveSeats()
        ? topology.layerSeats[planeOf(move.to)] || []
        : Array.from({ length: seatCount() }, (_, i) => i)
      for (const seat of seats) {
        if (seat !== playerIdx && isInCheck(placed, seat)) return false
      }
    }
    return true
  }

  // A piece is frozen while an enemy of a named type stands at a declared
  // offset from it. Gygax Chess's Basilisk freezes whatever enemy stands on
  // the cell directly above it:
  //
  //     freeze:
  //       - by: basilisk
  //         at: [0, 0, 1]      # the frozen piece's offset TO the freezer
  //
  // A frozen piece neither moves nor attacks, so it gives no check either. The
  // freeze reads the board as it stands, so it takes hold the moment either
  // piece arrives and lifts the moment the freezer leaves or is taken.
  const freezeRules = Array.isArray(config.freeze) ? config.freeze : []

  function isFrozen(board, pos) {
    if (!freezeRules.length || !topology) return false
    const piece = getCell(board, pos)
    if (!piece) return false
    for (const rule of freezeRules) {
      for (const at of topology.leapTargets(pos, [rule.at])) {
        const other = getCell(board, at)
        if (other && other.type === rule.by && other.owner !== piece.owner) return true
      }
    }
    return false
  }

  // Capture by rank. A piece takes one of equal or lower rank, with named
  // exceptions either way, and terrain may change the rank of a piece standing
  // on it. Dou Shou Qi, where the eight animals are ranked, "the rat can kill
  // an elephant" while "the elephant cannot kill the rat", and a piece in an
  // opponent's trap is reduced to rank 0:
  //
  //     ranks:
  //       order: { rat: 1, cat: 2, ..., elephant: 8 }
  //       also: [{ piece: rat, takes: elephant }]
  //       never: [{ piece: elephant, takes: rat }]
  //     terrain:
  //       weaken: [{ in: enemyTraps, rank: 0 }]   # per seat of the piece standing there
  //       noCaptureAcross: [water]                # a capture may not cross the edge
  //
  // A piece with no rank is outside the order and captures as in chess.
  const rankSpec = config.ranks || null
  const rankOrder = rankSpec?.order || {}
  const rankAlso = new Set((rankSpec?.also || []).map(e => `${e.piece}>${e.takes}`))
  const rankNever = new Set((rankSpec?.never || []).map(e => `${e.piece}>${e.takes}`))
  const weakenRules = config.terrain?.weaken || []
  const captureEdges = [].concat(config.terrain?.noCaptureAcross || [])
  const captureRulesDeclared = Boolean(rankSpec || captureEdges.length)

  // Built once per region and seat: the search asks this for every capture.
  const regionCache = new Map()
  function inRegion(name, playerIdx, pos) {
    const key = `${name}|${playerIdx}`
    if (!regionCache.has(key)) regionCache.set(key, regionPredicate(name, playerIdx))
    const allows = regionCache.get(key)
    return Boolean(allows && allows(pos))
  }

  // The rank terrain gives a piece standing on it, or undefined where it gives
  // none.
  function terrainRank(piece, pos) {
    for (const rule of weakenRules) {
      if (inRegion(rule.in, piece.owner, pos)) return rule.rank
    }
    return undefined
  }

  function rankAt(piece, pos) {
    const weakened = terrainRank(piece, pos)
    return weakened === undefined ? rankOrder[piece.type] : weakened
  }

  function captureAllowed(board, from, victimPos) {
    const attacker = getCell(board, from)
    const victim = getCell(board, victimPos)
    if (!attacker || !victim) return true
    for (const edge of captureEdges) {
      if (inRegion(edge, attacker.owner, from) !== inRegion(edge, attacker.owner, victimPos)) return false
    }
    if (!rankSpec) return true
    // A piece the terrain has weakened "may be captured by the defending side
    // with any piece" that outranks what is left of it, whatever the named
    // exceptions say.
    if (terrainRank(victim, victimPos) !== undefined) return rankAt(attacker, from) >= terrainRank(victim, victimPos)
    const pair = `${attacker.type}>${victim.type}`
    if (rankNever.has(pair)) return false
    if (rankAlso.has(pair)) return true
    const mine = rankAt(attacker, from)
    const theirs = rankAt(victim, victimPos)
    if (mine === undefined || theirs === undefined) return true
    return mine >= theirs
  }

  function withCaptureRules(moves, board) {
    if (config.custodial?.displacement === false) moves = moves.filter(m => !m.capture)
    if (!captureRulesDeclared) return moves
    return moves.filter(m => !m.capture || captureAllowed(board, m.from, m.captured ?? m.to))
  }

  // A cell a pawn may step into or through: on the board, empty, and not a
  // hole. Hole Chess: the centre pawns "cannot advance two spaces as they'd
  // fall through the hole."
  function vacant(board, cell) {
    if (cell === null || cell === undefined || getCell(board, cell) !== null) return false
    return !(topology.isBlocker && topology.isBlocker(cell))
  }

  function generatePawnMoves(from, slice, playerIdx) {
    if (!pawnConfig) return []
    const moves = []
    const { forwardDir, startCells, promotionCells, captureDirections, doubleStep } = pawnConfig
    const moveDirections = pawnConfig.moveDirections
    // Which way this pawn runs. A pawn that changes hands keeps its own
    // direction, so a captured army's pawns do not turn round and walk home,
    // and a pawn of an army under another's command runs its owner's way.
    const pawnHere = getCell(slice.board, from)
    const seat = pawnSeatOf(pawnHere, pawnHere ? pawnHere.owner : playerIdx)

    // Brusky: "If an enemy man blocks a pawn from moving in one of its two
    // forward move directions, that pawn is automatically blocked from moving
    // in the other direction as well" (Wikipedia); a friendly one does not.
    const blockedByEnemy = moveDirections && pawnConfig.enemyBlocksAllForward && moveDirections[seat].some(dir => {
      const ahead = topology.step(from, dir)
      const piece = ahead === null ? null : getCell(slice.board, ahead)
      return piece && piece.owner !== playerIdx
    })
    if (blockedByEnemy) {
      // No forward move at all; captures below are unaffected.
    } else if (moveDirections) {
      for (const dir of moveDirections[seat]) {
        const target = topology.step(from, dir)
        if (target === null) continue
        if (getCell(slice.board, target) !== null) continue
        if (promotionCells[seat].has(target)) {
          pushArrival(moves, { from, to: target }, playerIdx, slice)
        } else {
          moves.push({ from, to: target })
        }
      }
      const playerDoubleStep = typeof doubleStep === 'object' ? doubleStep[seat] : doubleStep
      const canDoubleStep = config.torpedo
        ? playerDoubleStep
        : playerDoubleStep && startCells[seat].has(from)
      if (canDoubleStep) {
        for (const dir of moveDirections[seat]) {
          const step1 = topology.step(from, dir)
          if (!vacant(slice.board, step1)) continue
          const step2 = topology.step(step1, dir)
          if (vacant(slice.board, step2)) {
            moves.push({ from, to: step2 })
          }
        }
      }
    } else {
      const fwd = forwardDir[seat]
      const forward = topology.step(from, fwd)
      if (vacant(slice.board, forward)) {
        if (promotionCells[seat].has(forward)) {
          pushArrival(moves, { from, to: forward }, playerIdx, slice)
        } else {
          moves.push({ from, to: forward })
        }

        const playerDoubleStep2 = typeof doubleStep === 'object' ? doubleStep[seat] : doubleStep
        const canDoubleStep = config.torpedo
          ? playerDoubleStep2
          : playerDoubleStep2 && startCells[seat].has(from)
        // `initialSteps` names, per start cell, how far a pawn there may go on
        // its first move. Shafran's: "the d-, e-, and f-pawns can make a
        // three-step initial move; the b-, c-, g-, and h-pawns can make a
        // double-step initially; and the a- and i-pawns can advance only one
        // step." Without it, a double step where one is allowed.
        const declared = config.initialSteps && startCells[seat].has(from) ? config.initialSteps[from] : undefined
        const most = declared !== undefined ? Number(declared) : (canDoubleStep ? 2 : 1)
        let cell = forward
        for (let k = 2; k <= most; k++) {
          cell = topology.step(cell, fwd)
          if (!vacant(slice.board, cell)) break
          if (promotionCells[seat].has(cell)) {
            pushArrival(moves, { from, to: cell }, playerIdx, slice)
          } else {
            moves.push({ from, to: cell })
          }
        }
      }
    }

    // Brusky: "only a pawn on its initial cell may capture straight forward"
    // (Wikipedia); "plus one same-color cell forward if first move" (Jocly).
    const initialCaps = pawnConfig.initialCaptureDirections && startCells[seat].has(from)
      ? pawnConfig.initialCaptureDirections[seat] || []
      : []
    const capDirs = [...captureDirections[seat], ...initialCaps]
    for (const capDir of capDirs) {
      const target = topology.step(from, capDir)
      if (target === null) continue

      const targetPiece = getCell(slice.board, target)
      if (targetPiece !== null && targetPiece.owner !== playerIdx) {
        if (promotionCells[seat].has(target)) {
          pushArrival(moves, { from, to: target, capture: true }, playerIdx, slice)
        } else {
          moves.push({ from, to: target, capture: true })
        }
      }

      const ep = config.enPassant ? enPassantAt(slice, from) : null
      if (ep && ep.target !== null && ep.target !== undefined && [].concat(ep.target).includes(target)) {
        // The victim is the pawn that made the double step. It is recorded when
        // the opportunity is created; deriving it from an opponent index only
        // works for two players and crashes for seats 2 and 3.
        const fallbackDir = forwardDir[1 - seat]
        const capturedPawn = ep.pawn != null
          ? ep.pawn
          : (fallbackDir ? topology.step(target, fallbackDir) : null)
        if (capturedPawn != null) {
          moves.push({ from, to: target, capture: true, enPassant: true, captured: capturedPawn })
        }
      }
    }

    return moves
  }

  // The seat whose pawn this is, for its direction and its promotion ranks.
  // Normally its owner; a pawn that has passed to another player records the
  // seat it started with as `origin`.
  function pawnSeatOf(piece, fallback) {
    if (piece && piece.origin !== undefined) return piece.origin
    return fallback
  }

  function generateCastlingMoves(kingFrom, slice, playerIdx) {
    if (!config.castling || !isCastlingEnabled(playerIdx) || !slice.castlingRights) return []
    const rights = slice.castlingRights[playerIdx]
    if (!rights || (!rights.king && !rights.queen)) return []
    if (castlingRankFor(playerIdx)) return castlingAlongRank(kingFrom, slice, playerIdx, rights)
    if (!topology || topology.cols === undefined) return []
    if (config.castlingFree) return [...freeCastlingMoves(kingFrom, slice, playerIdx, rights), ...kingLeapMoves(kingFrom, slice, playerIdx)]

    const cols = topology.cols
    const kingRow = Math.floor(kingFrom / cols)
    const moves = kingLeapMoves(kingFrom, slice, playerIdx)

    if (rights.king) {
      const rookPos = findRookForSide(slice.board, playerIdx, 'king', kingFrom, cols)
      if (rookPos !== -1) {
        const [kingDest, rookDest] = castlingLanding('king', kingFrom, kingRow, cols, 1)
        if (kingDest >= 0 && canCastle(slice, playerIdx, kingFrom, kingDest, rookPos, rookDest)) {
          moves.push({ from: kingFrom, to: kingDest, castle: true, rookFrom: rookPos, rookTo: rookDest })
        }
      }
    }

    if (rights.queen) {
      const rookPos = findRookForSide(slice.board, playerIdx, 'queen', kingFrom, cols)
      if (rookPos !== -1) {
        const [kingDest, rookDest] = castlingLanding('queen', kingFrom, kingRow, cols, -1)
        if (kingDest >= 0 && canCastle(slice, playerIdx, kingFrom, kingDest, rookPos, rookDest)) {
          moves.push({ from: kingFrom, to: kingDest, castle: true, rookFrom: rookPos, rookTo: rookDest })
        }
      }
    }

    return moves
  }

  // Free castling: "the rook moves one or more squares towards the original
  // position of the king; the king moves one or more squares towards the
  // original position of the rook" (Archchess, Piacenza 1683, after Gollon).
  // Both land strictly between where the two started, on different squares,
  // the Rook passing the King if it likes, as it does in orthodox castling,
  // which is one of the choices. Everything between them must be empty, and
  // "no square crossed by the king is attacked". The square the King leaves is
  // not one it crosses: the source does not forbid castling out of check.
  function freeCastlingMoves(kingFrom, slice, playerIdx, rights) {
    const cols = topology.cols
    const kingRow = Math.floor(kingFrom / cols)
    const onBoard = (sq) => !topology.isValid || topology.isValid(sq)
    const moves = []
    for (const [side, dir] of [['king', 1], ['queen', -1]]) {
      if (!rights[side]) continue
      const rookFrom = findRookForSide(slice.board, playerIdx, side, kingFrom, cols)
      if (rookFrom < 0) continue
      const between = []
      for (let sq = kingFrom + dir; sq !== rookFrom; sq += dir) between.push(sq)
      if (between.some(sq => !onBoard(sq) || getCell(slice.board, sq) !== null)) continue
      for (let i = 0; i < between.length; i++) {
        const kingTo = between[i]
        if (between.slice(0, i + 1).some(sq => isSquareAttacked(slice.board, sq, playerIdx))) break
        for (const rookTo of between) {
          if (rookTo === kingTo || Math.floor(rookTo / cols) !== kingRow) continue
          moves.push({ from: kingFrom, to: kingTo, castle: true, rookFrom, rookTo })
        }
      }
    }
    return moves
  }

  // The King's leap: "the king could make a jump of two squares straight
  // forward or horizontally", on the same conditions as castling: the King has
  // not moved, and the square it jumps over is not attacked.
  //
  //     kingLeap: [[-2, 0], [0, -2], [0, 2]]   # written for the first seat
  //
  // Whether the King has moved is read from its castling rights, the trace of
  // it a written position keeps. The second seat's offsets are the first's
  // turned round.
  function kingLeapMoves(kingFrom, slice, playerIdx) {
    if (!Array.isArray(config.kingLeap) || !topology || topology.cols === undefined) return []
    const cols = topology.cols
    const row = Math.floor(kingFrom / cols)
    const col = kingFrom % cols
    const onBoard = (sq) => !topology.isValid || topology.isValid(sq)
    const moves = []
    for (const [dr0, dc] of config.kingLeap) {
      const dr = playerIdx === 1 ? -dr0 : dr0
      const r = row + dr, c = col + dc
      if (r < 0 || r >= topology.rows || c < 0 || c >= cols) continue
      const to = r * cols + c
      const over = (row + dr / 2) * cols + (col + dc / 2)
      if (!onBoard(to) || !onBoard(over)) continue
      const target = getCell(slice.board, to)
      if (target && target.owner === playerIdx) continue
      if (isSquareAttacked(slice.board, over, playerIdx)) continue
      moves.push(target ? { from: kingFrom, to, capture: true } : { from: kingFrom, to })
    }
    return moves
  }

  // Castling on a board whose cells are not numbered in rows. The board names
  // each seat's back rank as a list of its cells from the a-file across, and
  // castling is read off that list exactly as it is off a chessboard's: the
  // King goes two files toward the Rook, the Rook lands on the square it
  // crossed, everything between is empty and the King crosses nothing
  // attacked. Yalta's three back ranks are three such lists (engine#26).
  //
  // A board whose topology names no back rank (hex) declares it:
  // `castlingRank: [[...seat 0's cells], [...seat 1's]]`, each listed so the
  // kingside Rook is last. `castlingKingSteps` sets the King's distance here
  // too: De Vasa's and Brusky's King "slides two cells when castling short;
  // three cells when castling long". A side given a list of distances, as
  // `{ king: [2, 3], queen: [2, 3] }`, castles each of them.
  function castlingRankFor(seat) {
    if (Array.isArray(config.castlingRank)) return config.castlingRank[seat] || null
    if (topology && typeof topology.backRank === 'function') return topology.backRank(seat)
    return null
  }

  function castlingAlongRank(kingFrom, slice, playerIdx, rights) {
    const rank = castlingRankFor(playerIdx)
    const k = rank.indexOf(kingFrom)
    if (k < 0) return []
    const rookType = config.rookType || 'rook'
    const declared = config.castlingKingSteps
    const moves = []
    for (const [side, step] of [['king', 1], ['queen', -1]]) {
      if (!rights[side]) continue
      const sideSteps = declared !== null && typeof declared === 'object' && !Array.isArray(declared) ? declared[side] : (declared ?? 2)
      // A list offers each distance as its own castling. Shafran castles short
      // or long on either side: "When castling short the king moves two
      // fields and the rook moves three, when castling long it is the other
      // way around" (greenchess); long, "the king moves next to the rook and
      // the rook jumps over it" (Wikipedia).
      for (const steps of [].concat(sideSteps)) {
        const kd = k + steps * step
        if (kd < 0 || kd >= rank.length) continue
        let r = -1
        for (let i = k + step; i >= 0 && i < rank.length; i += step) {
          const piece = getCell(slice.board, rank[i])
          if (piece && piece.type === rookType && piece.owner === playerIdx) r = i
        }
        if (r < 0) continue
        const rd = kd - step
        const lo = Math.min(k, kd, r, rd), hi = Math.max(k, kd, r, rd)
        let clear = true
        for (let i = lo; i <= hi && clear; i++) {
          if (i === k || i === r) continue
          if (getCell(slice.board, rank[i]) !== null) clear = false
        }
        for (let i = k; clear && i !== kd + step; i += step) {
          if (isSquareAttacked(slice.board, rank[i], playerIdx)) clear = false
        }
        if (clear) moves.push({ from: kingFrom, to: rank[kd], castle: true, rookFrom: rank[r], rookTo: rank[rd] })
      }
    }
    return moves
  }

  // Where King and Rook land. By default on the g- and c-files with the Rook
  // beside them, wherever the King started (which is what Chess960 needs).
  // A variant whose King travels a set distance declares it:
  // `castlingKingSteps: 3` or `{ king: 4, queen: 3 }`. The Rook then lands on
  // the square the King crossed last, beside it. Capablanca's King moves three
  // squares, and on a ten-file board the g-file is one square from the f-file
  // King, so its kingside castling moved the King a single square.
  function castlingLanding(side, kingFrom, kingRow, cols, dir) {
    const declared = config.castlingKingSteps
    const steps = typeof declared === 'object' && declared !== null ? declared[side] : declared
    if (steps === undefined) {
      const kingFile = side === 'king' ? 6 : 2
      return [kingRow * cols + kingFile, kingRow * cols + kingFile - dir]
    }
    const kingDest = kingFrom + steps * dir
    if (Math.floor(kingDest / cols) !== kingRow) return [-1, -1]
    return [kingDest, kingDest - dir]
  }

  function findRookForSide(board, owner, side, kingPos, cols) {
    const kingCol = kingPos % cols
    const kingRow = Math.floor(kingPos / cols)
    const rookType = config.rookType || 'rook'

    if (side === 'king') {
      for (let c = cols - 1; c > kingCol; c--) {
        const idx = kingRow * cols + c
        const piece = getCell(board, idx)
        if (piece && piece.type === rookType && piece.owner === owner) return idx
      }
    } else {
      for (let c = 0; c < kingCol; c++) {
        const idx = kingRow * cols + c
        const piece = getCell(board, idx)
        if (piece && piece.type === rookType && piece.owner === owner) return idx
      }
    }
    return -1
  }

  // What a captured piece becomes on the way into hand.
  //
  // Reverting a promoted piece to a pawn was the only transformation the plugin
  // knew, so a variant whose capture demotes along its own chain could not say
  // so. Xiang Fu's Champion should arrive as a Pupil, which is not royal, and
  // arrived as a Champion instead - a side could drop a third royal piece onto
  // a board that started with two (engine#158). `demotionMap` is the same key
  // the shogi plugin already reads for the same idea.
  function handTypeFor(captured) {
    const mapped = config.demotionMap && config.demotionMap[captured.type]
    if (mapped) return mapped
    // Delirious Bughouse: "Captured promoted pawns do not return to pawn."
    if (config.promotionsKept) return captured.type
    return captured.wasPromoted ? (config.pawnType || 'pawn') : captured.type
  }

  // Which way a seat's rows run as it advances: -1 up the board, 1 down.
  function rowAdvance(seat) {
    const advDir = config.advancement || { 0: -1, 1: 1 }
    const advancement = typeof advDir === 'function' ? advDir(seat) : advDir[seat]
    return Array.isArray(advancement) ? advancement[0] : advancement
  }

  // Which rank a cell is on, counted from a seat's own edge of its own board:
  // 1 is that seat's back rank.
  function rankFromOwnEdge(pos, seat) {
    const plane = topology.rows * topology.cols
    const row = Math.floor((pos % plane) / topology.cols)
    return rowAdvance(seat) === -1 ? topology.rows - row : row + 1
  }

  function canCastle(slice, playerIdx, kingFrom, kingDest, rookFrom, rookDest) {
    const board = slice.board
    if (!getCell(board, rookFrom)) return false

    // A hole in the board is stored as an empty square, so the emptiness check
    // below waved the king straight across one. Vierschach castled queenside
    // onto a corner that is not part of its board (engine#158).
    const onBoard = (sq) => !topology || !topology.isValid || topology.isValid(sq)
    if (!onBoard(kingDest) || !onBoard(rookDest)) return false

    const minSq = Math.min(kingFrom, kingDest, rookFrom, rookDest)
    const maxSq = Math.max(kingFrom, kingDest, rookFrom, rookDest)
    for (let sq = minSq; sq <= maxSq; sq++) {
      if (!onBoard(sq)) return false
      if (sq === kingFrom || sq === rookFrom) continue
      if (getCell(board, sq) !== null) return false
    }

    const step = kingDest > kingFrom ? 1 : -1
    for (let sq = kingFrom; sq !== kingDest + step; sq += step) {
      if (isSquareAttacked(board, sq, playerIdx)) return false
    }

    return true
  }

  function isSquareAttacked(board, target, defendingPlayer) {
    for (const pos of allPositions()) {
      const piece = getCell(board, pos)
      if (!piece || piece.owner === defendingPlayer) continue
      if (pieceAttacks(pos, target, piece, board)) return true
    }
    return false
  }

  // The cells touching a cell, every direction the board has, in cell
  // order: what a blast or an aura reaches.
  function around(cell) {
    const diagonal = topology.diagonalNeighbours ? topology.diagonalNeighbours(cell) : []
    return [...topology.neighbours(cell), ...diagonal].sort((a, b) => a - b)
  }

  function pieceAttacks(from, target, piece, board) {
    const pConfig = pieceConfigs[piece.type]
    if (!pConfig) return false
    if (crossSize && sameBlock(from, target)) return false
    // An Anti-King "may not capture opposing pieces", so it attacks none.
    if (antiRoyal.has(piece.type)) return false
    // Where pieces capture by approach and withdrawal, a piece attacks what
    // one of its moves would take.
    // Check reads only a board, so the pieces each side has lost (which say
    // whether a Pawn may enter the back rank) come from the position last
    // asked for its moves.
    if (captureBy.size) {
      if (!getCell(board, target)) return false
      return generateMovesForPiece(from, { board, _lost: lostInPlay }, piece.owner).some(m => m.captured === target)
    }
    if (isFrozen(board, from)) return false

    if (pConfig.movement === 'pawn') {
      return pawnAttacks(from, target, piece.owner, piece)
    }

    const primitive = buildPieceForPlayer(piece.type, piece.owner)
    if (!primitive) return false
    if (captureRulesDeclared && getCell(board, target) && !captureAllowed(board, from, target)) return false

    return primitive.attacks(topology, from, target, board)
  }

  function pawnAttacks(from, target, owner, piece) {
    if (!pawnConfig) return false
    // Hostage Chess: with nothing in the opponent's prison to become, a
    // seventh-rank pawn "cannot attack the squares diagonally in front on it
    // since it cannot move there".
    if (hostage && pawnConfig.promotionCells[pawnSeatOf(piece, owner)]?.has(target) &&
        hostagePromotions(prisonsInPlay, owner).length === 0) return false
    const capDirs = pawnConfig.captureDirections[pawnSeatOf(piece, owner)] || []
    for (const capDir of capDirs) {
      const t = topology.step(from, capDir)
      if (t === target) return true
    }
    return false
  }

  // Which piece is royal for a given player. `royalType` was a single string,
  // which cannot describe an asymmetric variant: synochess pairs a Western
  // King against an Eastern Chancellor, and empire a King against an Emperor.
  // Both declared nothing, so both fell back to `king`, and the side without
  // one had no royal at all - it could not be checked, could not be mated, and
  // its royal walked into attacked squares. Empire papered over it with a
  // hand-written winCondition; synochess simply shipped unwinnable.
  //
  // Accepts a string for the symmetric case, or a per-player list.
  // A player moves their own pieces, and any belonging to a seat they have
  // taken control of. Djambi's chief capture hands the dead party's surviving
  // pieces to the killer, and the pieces keep their own owner so they keep
  // their colour on the board.
  function commandedSeats(full, playerIdx) {
    const controlledBy = full?.__players?.controlledBy
    if (!controlledBy) return null
    const seats = [playerIdx]
    for (const [seat, holder] of Object.entries(controlledBy)) {
      if (Number(holder) === playerIdx) seats.push(Number(seat))
    }
    return seats.length > 1 ? seats : null
  }

  function movesFor(full, playerIdx) {
    const seats = commandedSeats(full, playerIdx)
    return seats ? (owner) => seats.includes(owner) : (owner) => owner === playerIdx
  }

  function royalTypeFor(playerIdx) {
    const declared = config.royalType
    if (Array.isArray(declared)) return declared[playerIdx] ?? declared[0] ?? 'king'
    return declared || 'king'
  }

  // `alsoRoyal` names types that are royal beside the `royalType`, as the
  // shogi plugin reads the same key. Chak's King promotes on the river to a
  // Divine King, which is still the piece the game is lost by: Fairy-Stockfish
  // declares `extinctionPieceTypes = kd` with `extinctionPseudoRoyal = true`.
  // Castling stays with the `royalType` alone.
  const alsoRoyal = new Set(config.alsoRoyal || [])
  const isRoyal = (type, seat) => type === royalTypeFor(seat) || alsoRoyal.has(type)

  // `antiRoyal` names pieces in check when NOT attacked. Anti-King Chess
  // (Peter Aronson, chessvariants.com/diffobjective.dir/anti-king-chess.html):
  // "The Anti-King is a King that is in check whenever it is not attacked by
  // opposing pieces. ... the Anti-Kings in this game may not capture opposing
  // pieces, only friendly ones. Since Anti-Kings are a form of King, they may
  // not be captured, only mated. Anti-Kings do not offer check to friendly
  // Kings. Kings do not attack Anti-Kings."
  const antiRoyal = new Set(config.antiRoyal || [])

  function antiRoyalAttacked(board, target, seat) {
    for (const pos of allPositions()) {
      const piece = getCell(board, pos)
      if (!piece || piece.owner === seat || isRoyal(piece.type, piece.owner)) continue
      if (pieceAttacks(pos, target, piece, board)) return true
    }
    return false
  }

  // Nothing captures an Anti-King; an Anti-King captures only its own side's
  // pieces, and never its own King.
  function withAntiRoyalCaptures(moves, board, from) {
    if (!antiRoyal.size) return moves
    const mover = getCell(board, from)
    const out = moves.filter(m => {
      if (!m.capture && m.captured === undefined) return true
      const victim = getCell(board, m.captured ?? m.to)
      if (victim && antiRoyal.has(victim.type)) return false
      return !(mover && antiRoyal.has(mover.type))
    })
    if (mover && antiRoyal.has(mover.type)) {
      const primitive = buildPieceForPlayer(mover.type, mover.owner)
      for (const pos of allPositions()) {
        const own = getCell(board, pos)
        if (!own || pos === from || own.owner !== mover.owner || isRoyal(own.type, own.owner)) continue
        if (primitive && primitive.attacks(topology, from, pos, board)) out.push({ from, to: pos, capture: true })
      }
    }
    return out
  }

  // `teamRoyal: last`: a King is royal only as the last of its team's.
  // Vierschach (Jörg Knappen, chessvariants.com/multiplayer.dir/vierschach.html):
  // "To checkmate the second King of the other team (the first King can just
  // be captured like any other piece). ... If one King of a team is captured,
  // the remaining forces keep on playing until the allied King is also taken."
  // Until then neither King of the team is in check, and a seat whose King has
  // gone plays on. A team loses when it has no King, or when the seat holding
  // its last King is to move, in check, with no move.
  const teamRoyal = config.teamRoyal === 'last'
  let nextSeatAfter = null
  let seatsDueAfter = null
  const teamOf = (seat) => (config.teams || []).find(team => team.includes(seat)) || [seat]

  function teammateHasRoyal(board, seat) {
    return teamOf(seat).some(mate => mate !== seat && hasRoyal(board, mate))
  }

  function teamRoyalOutcome(slice, full) {
    const teams = config.teams || []
    for (const team of teams) {
      if (team.some(seat => hasRoyal(slice.board, seat))) continue
      return { team: teams.find(other => other !== team) }
    }
    const next = nextSeatAfter ? nextSeatAfter(full.__players) : null
    if (next === null || next === undefined) return null
    const nextFull = { ...full, __players: { ...full.__players, currentIndex: next } }
    if (hasLegalMove(slice, nextFull)) return null
    // A seat with no King and nothing left that can move sits out.
    if (!hasRoyal(slice.board, next)) return { eliminate: next }
    if (isInCheck(slice.board, next)) return { team: teams.find(team => !team.includes(next)) }
    return 'draw'
  }

  // A player with more than one royal piece - Spartan Chess gives black two
  // kings - is only in check when every one of them is attacked. Stopping at
  // the first royal found, as this did, meant the second king was invisible:
  // black could be mated with a spare king standing safely beside it.
  function isInCheck(board, playerIdx) {
    if (teamRoyal && teammateHasRoyal(board, playerIdx)) return false
    const royals = []
    for (const pos of allPositions()) {
      const cell = getCell(board, pos)
      if (cell && cell.owner === playerIdx && isRoyal(cell.type, playerIdx)) royals.push(pos)
      if (cell && cell.owner === playerIdx && antiRoyal.has(cell.type) && !antiRoyalAttacked(board, pos, playerIdx)) return true
    }
    if (royals.length === 0) return false
    return royals.every(pos => isSquareAttacked(board, pos, playerIdx))
  }

  const actions = { ...(config.actions || {}) }
  // Placement goes through the same action registry the drop rule uses. A
  // `place` move handled by a branch of its own outside the registry fell
  // through to the piece-move path in validateMove, which read `move.from`,
  // found nothing there and rejected every placement.
  if (config.placementPieces && !actions.place) {
    actions.place = {
      skipsCheckFilter: true,
      generate(slice, playerIdx) {
        if (slice.phase !== 'placement') return []
        return generatePlacementMoves(slice, playerIdx)
      },
      apply(move, { board, slice, playerIdx, setCell: set }) {
        set(board, move.to, { type: move.type, owner: playerIdx })
        const toPlace = [slice._toPlace[0].slice(), slice._toPlace[1].slice()]
        const index = toPlace[playerIdx].indexOf(move.type)
        if (index >= 0) toPlace[playerIdx].splice(index, 1)
        const done = toPlace[0].length === 0 && toPlace[1].length === 0
        return {
          board,
          sliceKeys: { _toPlace: toPlace, phase: done ? 'play' : 'placement' },
        }
      },
    }
  }
  // Whether a seat already has a piece of this type on the file of `pos`.
  function ownOnFile(board, type, seat, pos) {
    const cols = topology.cols
    for (const other of allPositions()) {
      if (other % cols !== pos % cols) continue
      const cell = getCell(board, other)
      if (cell && cell.type === type && cell.owner === seat) return true
    }
    return false
  }

  // The throw is played by `applyMoveThrowing`; registered so it validates.
  if (config.throws && !actions.throw) actions.throw = { skipsCheckFilter: true, generate: () => [], apply: () => ({}) }

  if (config.drops && !actions.drop) {
    actions.drop = {
      skipsCheckFilter: true,
      generate(slice, playerIdx, { allPositions, getCell, pawnConfig: pc }) {
        if (!slice.hands) return []
        const hand = slice.hands[playerIdx] || []
        const uniqueTypes = [...new Set(hand)]
        // "Pawns cannot be dropped on the first or eighth rank." Only the
        // player's own promotion rank was barred, so a pawn could be dropped on
        // its own back rank. Every seat's promotion rank is an end rank of the
        // board it is on, so the union is both ends of every board.
        const promoRows = new Set()
        if (pc) for (const cells of Object.values(pc.promotionCells)) for (const cell of cells) promoRows.add(cell)
        // Where the player may drop at all, as a named region. Tandem Chess
        // drops on the dropping player's own board and nowhere else.
        const region = config.dropRegion ? regionPredicate(config.dropRegion, playerIdx) : null
        const moves = []
        // Crazyhouse drops anywhere, which is why this generator never had a
        // zone. Xiang Fu drops only within its owner's first two ranks, so
        // enabling `drops` for it without saying so would have given it
        // crazyhouse's rule under its own name (engine#158). Rows are counted
        // from the player's own edge, the same way `placementZone` counts them.
        const zone = config.dropZone
          ? new Set(ownEdgeRowCells(slice, playerIdx, config.dropZone))
          : null
        // A piece that must come back before any other: Agon's "if one of the
        // pieces captured was the queen, it must be moved first".
        const first = (config.dropFirst || []).filter(type => uniqueTypes.includes(type))
        for (const type of first.length ? first : uniqueTypes) {
          // Where this kind of piece may be put back. Agon's guards return to
          // the outer ring and its queen to any vacant cell.
          const typeRegion = config.dropRegions && config.dropRegions[type]
            ? regionPredicate(config.dropRegions[type], playerIdx)
            : null
          for (const pos of allPositions()) {
            if (zone && !zone.has(pos)) continue
            if (region && !region(pos)) continue
            if (typeRegion && !typeRegion(pos)) continue
            if (getCell(slice.board, pos) !== null) continue
            // A pawn with movement of its own (Chennis's, declared from
            // Fairy-Stockfish's custom piece) is not the crazyhouse pawn, and
            // the end ranks are open to it.
            if (type === (config.pawnType || 'pawn') && pieceConfigs[type]?.movement === 'pawn' && promoRows.has(pos)) continue
            // Delirious Bughouse: "Pawns may be placed only from the Second to
            // the Sixth lines", counted from the player's own side.
            if (type === (config.pawnType || 'pawn') && config.pawnDropRanks) {
              const rank = rankFromOwnEdge(pos, playerIdx)
              if (rank < config.pawnDropRanks[0] || rank > config.pawnDropRanks[1]) continue
            }
            // Mansindam (Fairy-Stockfish `dropNoDoubled = p`): "Two or more
            // of your own unpromoted Pawns cannot be placed on the same file."
            if (Array.isArray(config.dropNoDoubled) && config.dropNoDoubled.includes(type) && ownOnFile(slice.board, type, playerIdx, pos)) continue
            moves.push({ action: 'drop', type, to: pos })
            const face = config.flip?.drop === 'either' && flipPartner && flipPartner[type]
            if (face) moves.push({ action: 'drop', type: face, hand: type, to: pos })
          }
        }
        return moves.filter(m => dropIsLegal(slice.board, m, playerIdx))
      },
      apply(move, { board, hands, playerIdx }) {
        board[move.to] = { type: move.type, owner: dropOwner(playerIdx, move.to) }
        const idx = hands[playerIdx].indexOf(move.hand ?? move.type)
        if (idx !== -1) hands[playerIdx].splice(idx, 1)
        return { board, hands, halfmoveClock: 0 }
      },
    }
  }

  function validateMove(move, slice, full) {
    const playerIdx = full.__players.currentIndex
    if (move.action && actions[move.action]) {
      const legal = getLegalMoves(slice, full)
      return legal.some(m =>
        m.action === move.action && m.to === move.to &&
        (move.from === undefined || m.from === move.from) &&
        (move.type === undefined || m.type === move.type) &&
        (move.release ?? null) === (m.release ?? null)
      )
    }
    const piece = getCell(slice.board, move.from)
    if (!piece) return false
    if (!movesFor(full, playerIdx)(piece.owner)) return false

    const legal = getLegalMoves(slice, full)
    return legal.some(m =>
      m.to === move.to &&
      m.from === move.from &&
      (move.promotion === undefined || m.promotion === move.promotion) &&
      (move.castle === undefined || m.castle === move.castle) &&
      (move.enPassant === undefined || m.enPassant === move.enPassant) &&
      m.pulled === move.pulled &&
      (move.captured === undefined || m.captured === move.captured)
    )
  }

  function applyMove(move, slice, full) {
    const playerIdx = full.__players.currentIndex

    const board = cloneBoard(slice.board)
    const hands = slice.hands ? slice.hands.map(h => (h ? h.slice() : [])) : null

    if (move.action && actions[move.action]) {
      const actionDef = actions[move.action]
      // `isInCheck` and `pawnConfig` let an action ask what a move does: an
      // Avalanche push that uncovers the pusher's own king loses on the spot.
      const ctx = { board, slice, playerIdx, hands, topology, getCell, setCell, allPositions, pawnConfig, isInCheck }
      const result = actionDef.apply(move, ctx)
      const newSlice = { board: result.board || board, halfmoveClock: result.halfmoveClock ?? 0, fullmoveNumber: result.fullmoveNumber ?? slice.fullmoveNumber }
      if (result.hands !== undefined) newSlice.hands = result.hands
      else if (hands) newSlice.hands = hands
      if (slice.castlingRights) newSlice.castlingRights = result.castlingRights || deepCopyCastling(slice.castlingRights)
      if (config.enPassant) newSlice.enPassantTarget = result.enPassantTarget ?? null
      // A drop is a move on the board it lands on, so that board's en passant
      // chance lapses and the other board's stands.
      if (slice.enPassantBoards) newSlice.enPassantBoards = withEnPassant(slice.enPassantBoards, planeOf(move.to), null)
      // A drop can mate as well as a move can, where the variant allows it.
      if (slice.boardResults) newSlice.boardResults = recordBoardResult(newSlice, full, playerIdx, slice.boardResults)
      for (const k of Object.keys(slice)) {
        if (k.startsWith('_') && !(k in newSlice)) newSlice[k] = slice[k]
      }
      if (result.sliceKeys) Object.assign(newSlice, result.sliceKeys)
      const continueTurn = actionDef.continuesTurn === true || (typeof actionDef.continuesTurn === 'function' && actionDef.continuesTurn(newSlice))
      return { state: newSlice, continueTurn }
    }

    const piece = getCell(board, move.from)
    let castlingRights = slice.castlingRights ? deepCopyCastling(slice.castlingRights) : null
    let enPassantTarget = null
    let enPassantPawn = null
    let enPassantSeat = null
    let halfmoveClock = slice.halfmoveClock + 1

    if (getCell(board, move.to) !== null || (pawnResetsQuiet && piece.type === (config.pawnType || 'pawn'))) {
      halfmoveClock = 0
    }

    // Capture-to-hand belongs to `drops`, not to the mere existence of a hand.
    // S-Chess holds a reserve and never adds to it - "hand pieces are never lost
    // from the hand except by gating" - and seeding one filled it with captured
    // pawns until this asked the right question.
    //
    // `capturesTo: none` drops from a reserve that captures never feed. Dragon
    // Chess: "If a Dragon on the board is captured, it is gone permanently".
    if (hands && config.drops && config.capturesTo !== 'none') {
      const captured = move.captured != null ? getCell(slice.board, move.captured) : getCell(slice.board, move.to)
      // A royal piece taken goes to no hand, unless the game says what it
      // becomes: Xiang Fu's Champion, royal on the board, "enters the
      // opponent's hand as a Pupil".
      const demotesToHand = captured && config.demotionMap && config.demotionMap[captured.type]
      if (captured && captured.owner !== playerIdx && (demotesToHand || !isRoyal(captured.type, captured.owner))) {
        hands[config.capturesTo === 'owner' ? captured.owner : handReceiving(playerIdx)].push(handTypeFor(captured))
        // "Promoted Pawns are returned to the player that promoted the pawn,
        // to be inserted again" - so a promotion adds a piece to the game.
        if (config.promotionsKept && captured.wasPromoted && hands[captured.owner]) {
          hands[captured.owner].push(config.pawnType || 'pawn')
        }
      }
    }

    if (config.moveApply) {
      config.moveApply({ move, board, piece, playerIdx, topology, setCell, getCell, around })
    } else if (move.castle) {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
      setCell(board, move.rookTo, getCell(board, move.rookFrom))
      setCell(board, move.rookFrom, null)
      if (castlingRights) {
        castlingRights[playerIdx] = { king: false, queen: false }
      }
    } else if (move.captured !== undefined && move.captured !== null) {
      // A capture from afar leaves the capturer where it stands: `to` is its
      // own square. Moving it there and then clearing its origin deleted it.
      if (move.to !== move.from) {
        setCell(board, move.to, getCell(board, move.from))
        setCell(board, move.from, null)
      }
      setCell(board, move.captured, null)
    } else if (move.to !== move.from) {
      setCell(board, move.to, getCell(board, move.from))
      setCell(board, move.from, null)
    }

    if (move.promotion) {
      setCell(board, move.to, { type: move.promotion, owner: playerIdx, wasPromoted: config.drops || undefined })
    }
    if (move.becomes) setCell(board, move.to, { ...getCell(board, move.to), type: move.becomes })

    // Custodial capture: an enemy left between the piece that moved and
    // another of the mover's, along a line, is taken. Agon: "A piece is
    // captured when two enemy pieces are on adjacent sides of it, in a
    // straight line", and only by the move that closes the line - a piece may
    // step between two enemies and stand there.
    //
    //     custodial:
    //       dirs: orthogonal
    //       displacement: false   # no capture by moving onto a piece
    //       hostile: [throne]     # an empty cell here counts as an enemy
    //       line: 3               # up to three in a row taken at once
    //       enclose: { piece: king, near: throne }
    //
    // `enclose` is the tafl king: taken only when every side is an enemy or
    // a hostile cell - everywhere, or with `near` only on or beside that
    // region, and as any other piece elsewhere.
    if (config.custodial) {
      for (const victimPos of custodialVictims(board, move.to, playerIdx)) {
        const victim = getCell(board, victimPos)
        setCell(board, victimPos, null)
        halfmoveClock = 0
        if (hands && config.drops && config.capturesTo !== 'none') {
          hands[config.capturesTo === 'owner' ? victim.owner : handReceiving(playerIdx)].push(handTypeFor(victim))
        }
      }
    }

    // `facingPairsRemoved`, Byzantine chess on its ring: "two pawns of a
    // player going in different directions may meet on opposing squares, thus
    // blocking each other ... the player would immediately loose both pawns,
    // without counting a move" (Khalfine and Troyan). Each listed type names
    // its forward step; two pieces of one owner, each on the other's forward
    // square, are removed.
    //     facingPairsRemoved: { pawn: [0, 1], pawn_down: [0, -1] }
    if (config.facingPairsRemoved) {
      const forward = config.facingPairsRemoved
      for (const pos of allPositions()) {
        const a = getCell(board, pos)
        if (!a || !forward[a.type]) continue
        const facing = topology.step(pos, forward[a.type])
        if (facing === null || facing === undefined) continue
        const b = getCell(board, facing)
        if (!b || b.owner !== a.owner || b.type === a.type || !forward[b.type]) continue
        if (topology.step(facing, forward[b.type]) !== pos) continue
        setCell(board, pos, null)
        setCell(board, facing, null)
      }
    }

    if (config.enPassant && leavesEnPassant(piece.type) && pawnConfig) {
      const crossed = crossedByPawn(move.from, move.to, playerIdx)
      if (crossed) {
        enPassantTarget = crossed
        enPassantPawn = move.to
        enPassantSeat = playerIdx
      }
    }
    if (enPassantTarget === null) {
      const kept = keptEnPassant(slice, board, playerIdx)
      enPassantTarget = kept.target
      enPassantPawn = kept.pawn
      enPassantSeat = kept.seat
    }

    if (castlingRights) {
      const royalType = royalTypeFor(playerIdx)
      const rookType = config.rookType || 'rook'
      if (piece.type === royalType) {
        castlingRights[playerIdx] = { king: false, queen: false }
      }
      if (piece.type === rookType) {
        updateRookCastling(move.from, playerIdx, castlingRights)
      }
      const capturedPiece = slice.board[move.to]
      if (capturedPiece && capturedPiece.type === rookType) {
        updateRookCastling(move.to, capturedPiece.owner, castlingRights)
      }
    }

    const fullmoveNumber = playerIdx === 1 ? slice.fullmoveNumber + 1 : slice.fullmoveNumber

    // The gated piece lands on the square the moving piece just left, and the
    // gate on that square is spent whether it was used or not - a back-rank
    // piece only ever leaves home for the first time once.
    let gateSquares = slice._gateSquares
    if (config.gating && gateSquares) {
      const spent = move.castle ? [move.from, move.rookFrom] : [move.from]
      const remaining = (gateSquares[playerIdx] || []).filter(sq => !spent.includes(sq))
      if (remaining.length !== (gateSquares[playerIdx] || []).length) {
        gateSquares = gateSquares.map((list, seat) => (seat === playerIdx ? remaining : list))
      }
      if (move.gate && hands) {
        const idx = hands[playerIdx].indexOf(move.gate)
        if (idx !== -1) {
          hands[playerIdx].splice(idx, 1)
          setCell(board, move.gateAt, { type: move.gate, owner: playerIdx })
        }
      }
    }

    const newSlice = { board, halfmoveClock, fullmoveNumber }
    if (config.gating && gateSquares) newSlice._gateSquares = gateSquares
    if (castlingRights !== null) newSlice.castlingRights = castlingRights
    if (config.enPassant) {
      newSlice.enPassantTarget = enPassantTarget
      newSlice.enPassantPawn = enPassantPawn
      if (enPassantSeat !== null) newSlice.enPassantSeat = enPassantSeat
      if (slice.enPassantBoards) newSlice.enPassantBoards = withEnPassant(slice.enPassantBoards, planeOf(move.from), enPassantTarget, enPassantPawn)
    }
    if (hands) newSlice.hands = hands
    for (const k of Object.keys(slice)) {
      if (k.startsWith('_') && !(k in newSlice)) newSlice[k] = slice[k]
    }
    if (slice.boardResults) newSlice.boardResults = recordBoardResult(newSlice, full, playerIdx, slice.boardResults)
    if (slice.phase && !('phase' in newSlice)) newSlice.phase = slice.phase

    let effects = slice.effects ? slice.effects.map(e => ({ ...e })) : []
    if (config.afterMove) {
      const captured = move.captured != null ? slice.board[move.captured] : slice.board[move.to]
      const ctx = { playerIdx, move, captured, board, effects, topology, slice: newSlice, piece }
      ctx.addEffect = (effect) => effects.push(effect)
      ctx.hasEffect = (sq, type) => effects.some(e => e.sq === sq && e.type === type)
      ctx.removeEffect = (sq, type) => { effects = effects.filter(e => !(e.sq === sq && e.type === type)) }
      ctx.setSlice = (key, value) => { newSlice[key] = value }
      ctx.around = around
      ctx.attacks = (from, target, onBoard = board) => {
        const attacker = getCell(onBoard, from)
        return Boolean(attacker) && pieceAttacks(from, target, attacker, onBoard)
      }
      config.afterMove(ctx)
    }
    effects = effects.filter(e => {
      if (e.duration === undefined || e.duration === null) return true
      e.duration--
      return e.duration > 0
    })
    if (effects.length > 0 || slice.effects) newSlice.effects = effects

    // `turnLogic` is how a variant takes another move before yielding the
    // turn - progressive chess, marseillais, and any variant with a forced
    // second phase. It used to be gated to two players, so a variant with more
    // could declare it and never be called: djambi's forced corpse placement
    // and its maze extra turn both sat behind that gate. A player count is not
    // a reason to withhold a capability.
    //
    // `inCheck` is the one part that genuinely needs two players, since with
    // more there is no single opponent to ask about. It is undefined rather
    // than false above two, so a variant that reads it gets nothing rather
    // than a confident wrong answer.
    if (config.turnLogic) {
      const twoPlayer = (config.playerCount || 2) <= 2
      const inCheck = twoPlayer ? isInCheck(board, 1 - playerIdx) : undefined
      const movesThisTurn = (slice.movesThisTurn || 0) + 1
      // The board's geometry as well, so a variant can ask whether the second
      // part of a turn has anything to do before holding the turn open for it.
      const ctx = { movesThisTurn, inCheck, playerIdx, fullmoveNumber, config, slice: newSlice, topology, getCell, allPositions, pawnConfig }
      const shouldContinue = config.turnLogic(ctx)
      if (shouldContinue) {
        newSlice.movesThisTurn = movesThisTurn
        return { state: newSlice, continueTurn: true }
      }
      newSlice.movesThisTurn = 0
      if (config.onTurnEnd) config.onTurnEnd(newSlice)
    }

    return newSlice
  }

  function updateRookCastling(rookPos, owner, rights) {
    if (!rights[owner]) return
    const rank = castlingRankFor(owner)
    if (rank) {
      if (rookPos === rank[rank.length - 1]) rights[owner].king = false
      else if (rookPos === rank[0]) rights[owner].queen = false
      return
    }
    if (!topology || topology.cols === undefined) return
    const cols = topology.cols
    const backRank = backRankStart(owner)
    if (rookPos === backRank + cols - 1) {
      rights[owner].king = false
    } else if (rookPos === backRank) {
      rights[owner].queen = false
    }
  }

  // Which cells a player may place into during the opening phase. Defaults to
  // their own home rank; a variant whose rule is wider - sittuyin lets a player
  // place anywhere behind their pawns - declares `placementZone` as rows
  // counted from its own edge. A variant that narrows the zone for one piece
  // type - sittuyin again, whose rooks must stand on the back rank - declares
  // an object keyed by type, with `default` covering the rest.
  function placementRows(type) {
    const declared = config.placementZone
    if (!declared) return [0]
    if (Array.isArray(declared)) return declared
    return declared[type] || declared.default || [0]
  }

  // Empty cells in a set of rows counted from a player's own edge, where 0 is
  // their back rank. Shared by placement and by drops, which express the same
  // idea and were about to express it twice: `placementZone` for the opening
  // phase, `dropZone` for Xiang Fu's rule that a captured piece re-enters only
  // within its owner's first two ranks.
  function ownEdgeRowCells(slice, playerIdx, rowsFromEdge) {
    const rows = topology?.rows || config.rows || 8
    const cols = topology?.cols || config.cols || 8
    const onBoard = new Set(allPositions())
    const bands = rowsFromEdge.map(r => (playerIdx === 0 ? rows - 1 - r : r))
    const out = []
    for (const row of bands) {
      if (row < 0 || row >= rows) continue
      for (let c = 0; c < cols; c++) {
        const pos = topology.toIndex(row, c)
        if (!onBoard.has(pos)) continue
        if (!getCell(slice.board, pos)) out.push(pos)
      }
    }
    return out
  }

  function placementCells(slice, playerIdx, type) {
    return ownEdgeRowCells(slice, playerIdx, placementRows(type))
  }

  // Placement Chess keeps the standard rule that a player's two bishops stand
  // on opposite colours. `placementDistinctColor` lists the types this binds,
  // and a square is refused when the player already has one of that type on a
  // square of the same colour.
  function colorOf(pos) {
    const cols = topology?.cols || config.cols || 8
    return (Math.trunc(pos / cols) + (pos % cols)) % 2
  }

  function occupiedColors(board, playerIdx, type) {
    const seen = new Set()
    for (const pos of allPositions()) {
      const cell = getCell(board, pos)
      if (cell && cell.owner === playerIdx && cell.type === type) seen.add(colorOf(pos))
    }
    return seen
  }

  // `placementPieces` set a phase and a list and was consumed by nothing, so
  // both variants that declare it - placement-chess and sittuyin - opened
  // straight into ordinary play with the phase still flagged and the pieces
  // never placed.
  // Cells a piece of this type may go on right now, given what the player has
  // already placed.
  function admissibleCells(board, playerIdx, type) {
    const distinct = config.placementDistinctColor || []
    const cells = placementCells({ board }, playerIdx, type)
    if (!distinct.includes(type)) return cells
    const banned = occupiedColors(board, playerIdx, type)
    return cells.filter(pos => !banned.has(colorOf(pos)))
  }

  function generatePlacementMoves(slice, playerIdx) {
    const waiting = slice._toPlace?.[playerIdx] || []
    if (waiting.length === 0) return []
    const types = [...new Set(waiting)]
    const out = []
    for (const type of types) {
      for (const to of admissibleCells(slice.board, playerIdx, type)) {
        // A placement that leaves a piece still in hand with nowhere legal to
        // go is not a legal placement. Without this the bishop rule could fill
        // every square of the colour the second bishop needed, and the player
        // was left holding a piece the board had no room for.
        if (!leavesRestPlaceable(slice, playerIdx, type, to)) continue
        out.push({ action: 'place', type, to })
      }
    }
    return out
  }

  function leavesRestPlaceable(slice, playerIdx, type, to) {
    const waiting = slice._toPlace[playerIdx].slice()
    const index = waiting.indexOf(type)
    if (index >= 0) waiting.splice(index, 1)
    if (waiting.length === 0) return true
    const board = cloneBoard(slice.board)
    setCell(board, to, { type, owner: playerIdx })
    // Count what is left type by type: a type needing more squares than remain
    // admissible to it cannot all be placed.
    const counts = new Map()
    for (const t of waiting) counts.set(t, (counts.get(t) || 0) + 1)
    const distinct = config.placementDistinctColor || []
    for (const [t, needed] of counts) {
      const cells = admissibleCells(board, playerIdx, t)
      if (cells.length < needed) return false
      // Counting squares is not enough for a type bound to distinct colours.
      // Two bishops with two free squares left passed this check even when both
      // squares were the same colour, so the player was stranded holding a
      // bishop, `phase` never left 'placement', and the game carried on as
      // ordinary chess with a piece still in hand (engine#166).
      if (distinct.includes(t) && new Set(cells.map(colorOf)).size < needed) return false
    }
    return true
  }

  // Flip pieces: two pieces printed on the two faces of one counter.
  //
  //     flip:
  //       pairs: [[bishop, rook], [ferz, knight], [pawn, berolina]]
  //       inPlace: true
  //
  // Flip Chess: "Non-King pieces may flip over at the close of their moves (or
  // as a move in itself) and become their alternate-side piece." Every move of
  // a paired piece is offered twice, as `becomes` its own type and as its
  // partner, so the one question the player is asked on arrival is which face
  // is up. `inPlace` adds turning the counter over without moving as a move.
  // A promotion already names what the piece becomes, so it is not doubled.
  //
  //     flip:
  //       pairs: [[rook, pawn], [bishop, soldier], [knight, mayor], [cannon, ferz]]
  //       always: true
  //       drop: either
  //
  // Chennis: "after each move, the piece changes to its counterpart piece", so
  // with `always` a paired piece's every move turns it over and there is no
  // choice to ask. `drop: either` - "you can drop that piece onto the board on
  // any open square as either side of the piece" - offers each drop as both
  // faces; the hand keeps the piece as it was captured.
  const flipPartner = (() => {
    const pairs = config.flip && config.flip.pairs
    if (!Array.isArray(pairs)) return null
    const out = {}
    for (const [a, b] of pairs) { out[a] = b; out[b] = a }
    return out
  })()

  function withFlips(moves, piece, pos) {
    const partner = flipPartner && flipPartner[piece.type]
    if (!partner) return moves
    const out = []
    for (const m of moves) {
      if (m.promotion || m.castle || m.action) { out.push(m); continue }
      if (config.flip.always) out.push({ ...m, becomes: partner })
      else out.push({ ...m, becomes: piece.type }, { ...m, becomes: partner })
    }
    if (config.flip.inPlace) out.push({ from: pos, to: pos, becomes: partner })
    return out
  }

  function getLegalMoves(slice, full) {
    const playerIdx = full.__players.currentIndex
    const candidates = candidateMoves(slice, full)
    if (candidates.settled) return candidates.settled
    return filterCandidates(candidates.moves, slice, full, playerIdx)
  }

  // Whether the seat to move has any legal move: what `getLegalMoves` would
  // say by its length, found by stopping at the first move that passes the
  // check test. A four-player game asks this of the next seat after every
  // move, and building that seat's whole list to count it was half of what a
  // move cost in Gygax Chess for Four (engine#267). A variant whose filters
  // read the whole list (or add to it) is asked for the list.
  const filtersReadTheList = () => config.moveFilter || config.kingSwap || hostage || throwSpec ||
    config.noDoubleStepPastPawnInCheck || (victories && victories.throne && victories.throne.ally === 'command')
  function hasLegalMove(slice, full) {
    if (config.noCheck || filtersReadTheList()) return getLegalMoves(slice, full).length > 0
    const playerIdx = full.__players.currentIndex
    const candidates = candidateMoves(slice, full)
    if (candidates.settled) return candidates.settled.length > 0
    return candidates.moves.some(move => filterLegalMoves([move], slice, playerIdx).length > 0)
  }

  // Every move the seat to move could make before any is tested for leaving
  // its King attacked, or `settled`: a list that is the whole answer (a die
  // still to throw, a piece still to place).
  function candidateMoves(slice, full) {
    const playerIdx = full.__players.currentIndex
    if (captureBy.size) lostInPlay = slice._lost || null
    if (hostage) prisonsInPlay = slice.prisons || null
    if (throwSpec && (slice._thrown === undefined || slice._thrown === null)) return { settled: [{ action: 'throw' }] }
    // During the opening phase a player with pieces in hand places one; no
    // other move is on offer. Falling through to ordinary moves when the
    // placement list came back empty let a player who was stuck holding a
    // piece start playing chess with it still in hand.
    if (slice.phase === 'placement' && (slice._toPlace?.[playerIdx]?.length || 0) > 0) {
      return { settled: generatePlacementMoves(slice, playerIdx) }
    }
    const allMoves = []
    const mine = movesFor(full, playerIdx)
    const viewBoard = buildViewBoard(slice.board, playerIdx)

    for (const pos of allPositions()) {
      const piece = getCell(slice.board, pos)
      if (!piece || !mine(piece.owner)) continue
      const moves = generateMovesForPiece(pos, slice, playerIdx, viewBoard)
      allMoves.push(...withFlips(moves, piece, pos))

      if (piece.type === royalTypeFor(playerIdx)) {
        allMoves.push(...generateCastlingMoves(pos, slice, playerIdx))
        allMoves.push(...kingFirstLeaps(pos, slice, playerIdx))
      }
    }

    for (const [name, actionDef] of Object.entries(actions)) {
      if (actionDef.generate) {
        const ctx = { topology, allPositions, getCell, pawnConfig, slice, config, normalMoves: allMoves }
        const actionMoves = actionDef.generate(slice, playerIdx, ctx)
        allMoves.push(...actionMoves)
      }
    }

    if (hostage) allMoves.push(...rescueDrops(slice, playerIdx))
    if (pawnOfPawns) allMoves.push(...dummyPlacements(slice, playerIdx))

    const gated = withGatingOptions(allMoves, slice, playerIdx)

    const hasBlockers = topology && topology.isBlocker
    let movesFiltered = hasBlockers
      ? gated.filter(m => m.to === undefined || !topology.isBlocker(m.to))
      : gated

    // "the move is legal only if that square is vacant" - checked before the
    // king-safety filter, because a move that cannot be made should not be
    // simulated at all.
    if (transferSpec) movesFiltered = movesFiltered.filter(m => transferAllows(m, slice.board))
    // The dummy Pawns' Pawn is "immune from capture"; a King may not take the
    // citadel the shah masnu'a holds.
    if (pawnOfPawns) movesFiltered = movesFiltered.filter(m => m.place || !getCell(slice.board, m.to)?.dummy || getCell(slice.board, m.to)?.owner === playerIdx)
    if (config.citadels) movesFiltered = movesFiltered.filter(m => !citadelBarred(m, slice))
    return { moves: movesFiltered }
  }

  // The candidates that are legal: tested for leaving the King attacked, then
  // narrowed (or added to) by whatever the variant says.
  function filterCandidates(movesFiltered, slice, full, playerIdx) {
    const mine = movesFor(full, playerIdx)
    let legal = config.noCheck
      ? movesFiltered
      : filterLegalMoves(movesFiltered, slice, playerIdx)

    // "takes over the command of both armies": armies under one command do
    // not take each other.
    if (victories && victories.throne && victories.throne.ally === 'command') {
      legal = legal.filter(m => {
        const target = m.captured !== undefined && m.captured !== null ? m.captured : m.to
        const victim = m.from !== undefined && target !== undefined ? getCell(slice.board, target) : null
        return !victim || victim.owner === getCell(slice.board, m.from)?.owner || !mine(victim.owner)
      })
    }

    if (config.kingSwap) legal = legal.concat(kingSwaps(slice, playerIdx, legal))

    // Only the piece the die names may move.
    if (throwSpec) {
      const named = thrownTypes(slice._thrown)
      legal = legal.filter(m => throwAllows(named, m, slice.board))
    }

    if (config.noDoubleStepPastPawnInCheck && pawnConfig && isInCheck(slice.board, playerIdx)) {
      legal = legal.filter(m => !doubleStepPastPawn(m, slice.board, playerIdx))
    }

    // Stupidhouse: a received piece "must" be placed "instead of making a
    // normal move". Where no square will take it, the player moves as usual.
    if (config.dropsCompulsory) {
      const drops = legal.filter(m => m.action === 'drop')
      if (drops.length) legal = drops
    }

    if (config.moveFilter) {
      legal = config.moveFilter(legal, slice, {
        currentPlayer: playerIdx,
        config,
        isInCheck: () => isInCheck(slice.board, playerIdx),
        givesCheck: (move) => givesCheck(slice.board, move, playerIdx),
        // The moves of a list that do not leave the mover's royal attacked.
        // A filter that adds moves runs after the plugin's own test, so it
        // tests what it adds here: Displacement Chess's swaps went untested,
        // and a King swapped beside a Queen was taken.
        legal: (moves) => (config.noCheck ? moves : filterLegalMoves(moves, slice, playerIdx)),
        // Whether the piece on `from` attacks `target`, as this plugin reads
        // its pieces' moves: any piece, any board.
        attacks: (from, target, board = slice.board) => {
          const piece = getCell(board, from)
          return Boolean(piece) && pieceAttacks(from, target, piece, board)
        },
        around,
        // A cell's rank counted from a seat's own back rank (1).
        rank: rankFromOwnEdge,
      })
    }

    return legal
  }

  // Does `move`, made by `playerIdx` from `board`, put any other seat in check?
  function givesCheck(board, move, playerIdx) {
    const testBoard = cloneBoard(board)
    applyMoveToBoard(testBoard, move)
    const pc = config.playerCount || 2
    for (let opp = 0; opp < pc; opp++) {
      if (opp === playerIdx) continue
      if (isInCheck(testBoard, opp)) return true
    }
    return false
  }

  // Gating is not a move of its own: it rides along with the move that opens the
  // gate. So every move off a square that still holds its original back-rank
  // piece is offered once plainly and once per piece in hand, and the player
  // chooses. Castling opens two squares at once and the rules allow one of
  // them, so it is offered for each.
  function withGatingOptions(moves, slice, playerIdx) {
    if (!config.gating || !slice._gateSquares || !slice.hands) return moves
    const open = slice._gateSquares[playerIdx] || []
    const hand = slice.hands[playerIdx] || []
    if (!open.length || !hand.length) return moves

    const out = []
    for (const move of moves) {
      out.push(move)
      if (move.action) continue
      const squares = move.castle
        ? [move.from, move.rookFrom].filter(sq => open.includes(sq))
        : (open.includes(move.from) ? [move.from] : [])
      for (const at of squares) {
        for (const type of [...new Set(hand)]) {
          out.push({ ...move, gate: type, gateAt: at })
        }
      }
    }
    return out
  }

  // `noDoubleStepPastPawnInCheck`, Archchess's and Carrera's rule for games
  // with no en passant: a double step is not allowed when "the pawn could be
  // captured en passant by the standard rules, and the double step would block
  // a check". Only called while the mover is in check, where every legal move
  // meets it; the crossed square attacked by an enemy pawn is the en passant
  // condition.
  function doubleStepPastPawn(move, board, playerIdx) {
    const piece = getCell(board, move.from)
    if (!piece || piece.type !== (config.pawnType || 'pawn') || move.captured || move.capture) return false
    const seat = pawnSeatOf(piece, playerIdx)
    const fwd = pawnConfig.forwardDir[seat]
    if (!fwd) return false
    const crossed = topology.step(move.from, fwd)
    if (crossed === null || topology.step(crossed, fwd) !== move.to) return false
    for (const pos of allPositions()) {
      const enemy = getCell(board, pos)
      if (!enemy || enemy.owner === playerIdx || enemy.type !== (config.pawnType || 'pawn')) continue
      const dirs = pawnConfig.captureDirections[pawnSeatOf(enemy, enemy.owner)] || []
      if (dirs.some(d => topology.step(pos, d) === crossed)) return true
    }
    return false
  }

  // Under `hostage` whether a pawn attacks depends on the prisons, and a
  // capture fills one: so each move is tested against the prisons it leaves.
  function filterLegalMoves(moves, slice, playerIdx) {
    if (!hostage) return filterOnBoard(moves, slice, playerIdx)
    const legal = moves.filter(move => {
      prisonsInPlay = prisonsAfter(slice, move, playerIdx)
      return filterOnBoard([move], slice, playerIdx).length > 0
    })
    prisonsInPlay = slice.prisons || null
    return legal
  }

  function filterOnBoard(moves, slice, playerIdx) {
    return moves.filter(move => {
      if (move.action && actions[move.action] && actions[move.action].skipsCheckFilter) return true
      const board = slice.board
      // A move from nowhere enters a piece from off the board. Simulating it as
      // a piece moving `from` undefined read and wrote `board[undefined]`: the
      // entering piece was never on the board when check was tested, and the
      // board kept a stray "undefined" key afterwards.
      if (move.from === undefined) {
        const placed = board.slice ? board.slice() : { ...board }
        placed[move.to] = { type: move.type, owner: playerIdx }
        return !isInCheck(placed, playerIdx)
      }
      const fromPiece = board[move.from]
      const toPiece = board[move.to]
      let rookFrom, rookTo, capturedPiece, capturedPos
      const gateAt = move.gate ? move.gateAt : null
      if (move.castle) {
        rookFrom = board[move.rookFrom]
        rookTo = board[move.rookTo]
        board[move.to] = board[move.from]
        board[move.from] = null
        board[move.rookTo] = board[move.rookFrom]
        board[move.rookFrom] = null
      } else if (move.captured !== undefined && move.captured !== null) {
        capturedPiece = board[move.captured]
        capturedPos = move.captured
        if (move.to !== move.from) {
          board[move.to] = board[move.from]
          board[move.from] = null
        }
        board[move.captured] = null
      } else if (move.to !== move.from) {
        board[move.to] = board[move.from]
        board[move.from] = null
      }
      if (move.promotion) {
        board[move.to] = { type: move.promotion, owner: playerIdx }
      }
      if (move.becomes) board[move.to] = { ...board[move.to], type: move.becomes }
      if (move.swap) board[move.from] = toPiece
      if (move.relocate !== undefined) { board[move.relocate] = board[move.to]; board[move.to] = null }
      // Alice: the piece crosses to the other board as the move ends, and it
      // is there that its King must not stand in check. Tested where it
      // landed, a King crossed beside an enemy Rook and was taken.
      const twinAt = transferSpec && move.to !== undefined && board[move.to] && board[twinOf(move.to, board)] === null
        ? twinOf(move.to, board) : null
      if (twinAt !== null) { board[twinAt] = board[move.to]; board[move.to] = null }
      // The gated piece is on the board for this move, so it can block the
      // check the vacated square would otherwise open. Leaving it out of the
      // simulation would reject gates that are legal precisely because they
      // fill the hole the departing piece left.
      if (gateAt !== null) board[gateAt] = { type: move.gate, owner: playerIdx }
      const pulledPiece = move.pulled !== undefined ? board[move.pulled] : undefined
      if (move.pulled !== undefined) board[move.pulled] = null
      const inCheck = isInCheck(board, playerIdx)
      if (move.pulled !== undefined) putBack(board, move.pulled, pulledPiece)
      if (move.relocate !== undefined) board[move.relocate] = null
      if (twinAt !== null) board[twinAt] = null
      putBack(board, move.from, fromPiece)
      putBack(board, move.to, toPiece)
      if (move.castle) {
        putBack(board, move.rookFrom, rookFrom)
        putBack(board, move.rookTo, rookTo)
      }
      if (capturedPos !== undefined && capturedPos !== null) {
        putBack(board, capturedPos, capturedPiece)
      }
      return !inCheck
    })
  }

  // The faceoff rule: if the two royal pieces stand on the same file with
  // nothing between them, the player who created that position loses at once.
  // Empire and Synochess both declare it. Empire implemented it as a
  // hand-written winCondition in JavaScript that hardcoded `king`, `emperor`
  // and `cols = 8`; Synochess declared `faceoff: true` and the engine read
  // nothing of the kind, so the rule its own page calls a win condition never
  // fired. One config-driven rule serves both, and works on any board width.
  function faceoffLoser(board, playerIdx) {
    if (!config.faceoff) return null
    const cols = topology?.cols || config.cols || 8
    const found = []
    for (const pos of allPositions()) {
      const cell = getCell(board, pos)
      if (cell && isRoyal(cell.type, cell.owner)) found[cell.owner] = pos
    }
    const a = found[0], b = found[1]
    if (a === undefined || b === undefined) return null
    if (a % cols !== b % cols) return null
    const col = a % cols
    const from = Math.min(Math.trunc(a / cols), Math.trunc(b / cols))
    const to = Math.max(Math.trunc(a / cols), Math.trunc(b / cols))
    for (let row = from + 1; row < to; row++) {
      if (getCell(board, row * cols + col) !== null) return null
    }
    // The mover created it, so the mover loses.
    return 1 - playerIdx
  }

  // Winning by reaching a square rather than by mating.
  //
  // Rollerball: "When the King reaches the starting square of the opposite
  // King, but only if had turned clockwise." Declared rather than written as a
  // JavaScript winCondition, which is how the faceoff rule used to hardcode
  // `king` and a board eight files wide.
  //
  //     goal:
  //       piece: king
  //       in: kingGoal        # per seat: each side's target is the other's start
  //       rotation: cw        # and it must have travelled the right way round
  //
  // "Turned clockwise" is the one rule on the page the source does not define.
  // Read here as: the piece's net travel around the centre of the board is
  // clockwise when it arrives - so the long way round counts and doubling back
  // the short way does not. Every king move adds the angle it swept about the
  // board's centre, and the sum has to be positive.
  const goalRule = config.goal || null

  // A game that has stopped making progress. Chess draws after fifty moves each
  // with no capture or pawn move. Surakarta ends "by mutual agreement" and "the
  // player with more pieces remaining wins", which the engine reads as the same
  // quiet stretch decided on material:
  //
  //     quietLimit: { plies: 100, decide: material }
  //
  // `plies: 0` is no limit at all: Mansindam has "no 50-move rule".
  //
  // Undeclared, the limit is chess's fifty moves each: 100 plies for two
  // players, 200 for four (engine#269). A declared `plies` is taken as it is.
  //
  // `resets: capture` restarts the count on captures alone, where a pawn move
  // is no reset: Chak's draw is "if no capture has been made in the last 50
  // moves" (pychess.org/variants/chak).
  const quietPlies = config.quietLimit?.plies ?? 50 * Math.max(2, config.playerCount || 2)
  const pawnResetsQuiet = config.quietLimit?.resets !== 'capture'
  function quietOutcome(slice) {
    if (config.quietLimit?.decide !== 'material') return 'draw'
    // Every seat's pieces are counted; the most wins, and a tie at the top
    // draws.
    const counts = new Array(Math.max(2, config.playerCount || 2)).fill(0)
    for (const pos of allPositions()) {
      const cell = getCell(slice.board, pos)
      if (cell && counts[cell.owner] !== undefined) counts[cell.owner]++
    }
    const most = Math.max(...counts)
    const leaders = counts.flatMap((count, seat) => (count === most ? [seat] : []))
    return leaders.length === 1 ? leaders[0] : 'draw'
  }
  const quietLimitReached = (slice) => quietPlies > 0 && slice.halfmoveClock >= quietPlies

  const custodialSpec = config.custodial || {}
  const custodialDirs = () => topology.getDirections(custodialSpec.dirs || 'orthogonal')

  // Whether `pos` stands against a piece of `victimOwner` as an enemy would:
  // an enemy piece, or an empty hostile cell.
  function hostileTo(board, pos, victimOwner) {
    if (pos === null) return false
    const cell = getCell(board, pos)
    if (cell) return cell.owner !== victimOwner
    return (custodialSpec.hostile || []).some(name => inRegion(name, victimOwner, pos))
  }

  function enclosedHere(pos) {
    const rule = custodialSpec.enclose
    if (!rule.near) return true
    if (inRegion(rule.near, 0, pos)) return true
    return custodialDirs().some(dir => {
      const next = topology.step(pos, dir)
      return next !== null && inRegion(rule.near, 0, next)
    })
  }

  // The pieces the mover's arrival on `to` takes.
  function custodialVictims(board, to, mover) {
    const taken = []
    const enclose = custodialSpec.enclose
    const longest = Math.max(1, Number(custodialSpec.line) || 1)
    for (const dir of custodialDirs()) {
      const run = []
      let pos = topology.step(to, dir)
      // The run of enemies next to the mover, as long as a capture may be.
      while (pos !== null && run.length < longest) {
        const cell = getCell(board, pos)
        if (!cell || cell.owner === mover) break
        run.push(pos)
        pos = topology.step(pos, dir)
      }
      if (!run.length || pos === null) continue
      // Closed at the far end by one of the mover's, or an empty hostile cell.
      const end = getCell(board, pos)
      if (end ? end.owner !== mover : !hostileTo(board, pos, getCell(board, run[0]).owner)) continue
      for (const victimPos of run) {
        const victim = getCell(board, victimPos)
        if (enclose && victim.type === enclose.piece && enclosedHere(victimPos)) continue
        taken.push(victimPos)
      }
    }
    // An enclosed piece next to the mover is taken when every side is closed.
    if (enclose) {
      for (const dir of custodialDirs()) {
        const pos = topology.step(to, dir)
        const victim = pos === null ? null : getCell(board, pos)
        if (!victim || victim.owner === mover || victim.type !== enclose.piece || !enclosedHere(pos)) continue
        const sides = custodialDirs().map(d => topology.step(pos, d))
        if (sides.every(side => side !== null && hostileTo(board, side, victim.owner))) taken.push(pos)
      }
    }
    return [...new Set(taken)]
  }

  // A goal names the piece that must arrive, or none: in Dou Shou Qi "any one
  // of their pieces" entering the opponent's den wins.
  function isGoalPiece(piece) {
    return !goalRule.piece || goalRule.piece === 'any' || piece.type === goalRule.piece
  }

  function goalRegionFor(playerIdx) {
    if (!goalRule) return null
    return regionPredicate(goalRule.in, playerIdx)
  }

  // Screen-clockwise is increasing atan2(row - centreRow, col - centreCol),
  // because rows increase downward: due north is -PI/2 and due east is 0.
  function sweptAngle(fromPos, toPos) {
    const cols = topology?.cols || config.cols || 8
    const rows = topology?.rows || config.rows || 8
    const cy = (rows - 1) / 2
    const cx = (cols - 1) / 2
    const angle = (pos) => Math.atan2(Math.floor(pos / cols) - cy, (pos % cols) - cx)
    let delta = angle(toPos) - angle(fromPos)
    while (delta > Math.PI) delta -= 2 * Math.PI
    while (delta <= -Math.PI) delta += 2 * Math.PI
    return delta
  }

  function applyMoveTrackingRotation(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const mover = full.__players.currentIndex
    const piece = getCell(state.board, move.to)
    if (!piece || !isGoalPiece(piece) || piece.owner !== mover) return result
    const swept = (slice._swept || [0, 0]).slice()
    swept[mover] += sweptAngle(move.from, move.to)
    const tracked = { ...state, _swept: swept }
    return result && result.state ? { ...result, state: tracked } : tracked
  }

  // `bareKing: win`, the Shatranj rule its descendants keep: capturing every
  // piece but the opponent's King wins, "unless the opponent can bare your
  // King on their very next move, in which case it is a draw". `mover` has
  // just moved, so the side to move gets that one reply. A side still bare
  // after its own move did not bare back, and has lost.
  // `bareKing: draw`: a side left with its King alone draws (Shatar's
  // "robado"; Fairy-Stockfish ends it as a draw when either side is down to
  // one piece).
  function bareKingOutcome(slice, mover) {
    if (config.bareKing === 'draw' && seatCount() === 2) {
      const bare = seat => !allPositions().some(pos => {
        const cell = getCell(slice.board, pos)
        return cell && cell.owner === seat && !isRoyal(cell.type, seat)
      })
      return bare(0) || bare(1) ? 'draw' : null
    }
    if (config.bareKing !== 'win' || seatCount() !== 2) return null
    const next = 1 - mover
    const army = seat => allPositions().filter(pos => {
      const cell = getCell(slice.board, pos)
      return cell && cell.owner === seat && !isRoyal(cell.type, seat)
    })
    const moverArmy = army(mover)
    const nextBare = army(next).length === 0
    if (!moverArmy.length) return nextBare ? 'draw' : next
    if (!nextBare) return null
    if (moverArmy.length === 1) {
      const last = moverArmy[0]
      const reply = getLegalMoves(slice, { __players: { currentIndex: next } })
      if (reply.some(m => m.capture && (m.captured ?? m.to) === last)) return null
    }
    return mover
  }

  function checkWinConditionOnly(slice, playerIdx) {
    const faceoff = faceoffLoser(slice.board, playerIdx)
    if (faceoff !== null) return faceoff
    const repeated = repetitionOutcome(slice)
    if (repeated !== null) return repeated
    const bare = bareKingOutcome(slice, playerIdx)
    if (bare !== null) return bare
    // A stalemate at a table of more than two, recorded when the move that
    // caused it was applied: the search reads it as the draw it is, where it
    // had passed the stalemated seat and played on, and a seat far ahead took
    // its rival's last piece but the King and drew the game.
    if (config.playerCount > 2 && slice._stalemate !== undefined && slice._stalemate !== null) return 'draw'
    if (!config.winCondition) return null
    const result = config.winCondition(slice, { currentPlayer: playerIdx, config })
    if (result !== null && result !== undefined) return result
    if (quietLimitReached(slice)) return quietOutcome(slice)
    return null
  }

  function checkWin(slice, full) {
    const playerIdx = full.__players.currentIndex
    const eliminated = full.__players.eliminated || []
    const isMultiplayer = config.playerCount > 2

    const faceoff = faceoffLoser(slice.board, playerIdx)
    if (faceoff !== null) return faceoff
    const repeated = repetitionOutcome(slice)
    if (repeated !== null) return repeated

    const bare = bareKingOutcome(slice, playerIdx)
    if (bare !== null) return bare

    if (config.winCondition) {
      const result = config.winCondition(slice, { currentPlayer: playerIdx, config })
      if (result !== null && result !== undefined) return result
    }

    // Boards with their own seats end one at a time. A finished board leaves
    // the turn order and the other plays on, until the last one ends - or, for
    // Bughouse (`matchEnds: first`), until the first one does.
    if (isBoardMatch()) {
      const results = slice.boardResults || {}
      const done = Object.keys(results).map(Number)
      if (!done.length) return null
      const boards = topology.layerSeats.length
      if (config.matchEnds === 'first' || done.length >= boards) return matchOutcome(results)
      const unplaced = done.flatMap(layer => topology.layerSeats[layer]).filter(seat => !eliminated.includes(seat))
      return unplaced.length ? { eliminate: unplaced } : null
    }

    // A quiet stretch ends a game of any size, once nothing else has (engine#269).
    if (isMultiplayer && teamRoyal) {
      const outcome = teamRoyalOutcome(slice, full)
      if (outcome !== null && outcome !== undefined) return outcome
      return quietLimitReached(slice) ? quietOutcome(slice) : null
    }
    if (victories) return victoryOutcome(slice)
    if (config.citadels && citadelDraw(slice)) return 'draw'

    if (isMultiplayer) {
      // Every seat that has lost its royal goes at once. One mate can take two
      // Kings, and a seat left on the turn order with no King and no pieces
      // has nothing to move.
      const gone = []
      for (let opp = 0; opp < config.playerCount; opp++) {
        if (opp === playerIdx) continue
        if (eliminated.includes(opp)) continue
        if (!hasRoyal(slice.board, opp)) gone.push(opp)
      }
      // Partners lose together: a team with no seat left with its King has
      // lost, however many seats the other team still has (engine#246).
      const teams = config.teams || []
      if (teams.length) {
        const out = (seat) => eliminated.includes(seat) || gone.includes(seat)
        const beaten = teams.filter(team => team.every(out))
        const standing = teams.filter(team => !team.every(out))
        if (beaten.length && standing.length === 1) return { team: standing[0] }
      }
      if (gone.length) return { eliminate: gone.length === 1 ? gone[0] : gone }
      // A stalemate with more than two at the table: the seat to move can do
      // nothing and is not in check. Settled as it is between two players, a
      // draw. Recorded when the move that caused it was applied.
      if (slice._stalemate !== undefined && slice._stalemate !== null) return 'draw'
      return quietLimitReached(slice) ? quietOutcome(slice) : null
    }

    const opponent = 1 - playerIdx
    // Where a throw decides what may move, a King can be left in check by a
    // throw that cannot answer it, and then taken: "If check persists and the
    // King is captured, the game ends" (Dice Chess).
    if (throwSpec && !hasRoyal(slice.board, opponent) && hasRoyal(slice.board, playerIdx)) return playerIdx
    const oppFull = { ...full, __players: { ...full.__players, currentIndex: opponent } }
    if (!hasLegalMove(slice, oppFull)) {
      if (!config.noCheck && isInCheck(slice.board, opponent)) {
        return settleMate(slice, playerIdx)
      }
      return stalemateOutcome(opponent, playerIdx, slice.board)
    }

    if (quietLimitReached(slice)) return quietOutcome(slice)

    return null
  }

  // A side with no move and not in check. `stalemateMeaning` says what that is
  // for the stalemated side - 'win', 'loss' or a draw - or one for each seat
  // (Three Musketeers: the musketeers win when they cannot move).
  // 'fewer-pieces' is the FICS losing-chess rule: whoever has fewer pieces
  // left wins, and equal numbers draw.
  function stalemateOutcome(stalemated, mover, board) {
    const meaning = Array.isArray(config.stalemateMeaning) ? config.stalemateMeaning[stalemated] : config.stalemateMeaning
    if (meaning === 'win') return stalemated
    if (meaning === 'loss') return mover
    if (meaning === 'fewer-pieces') {
      const count = (seat) => allPositions().filter(pos => getCell(board, pos)?.owner === seat).length
      const mine = count(stalemated), theirs = count(mover)
      if (mine === theirs) return 'draw'
      return mine < theirs ? stalemated : mover
    }
    return 'draw'
  }

  // Whose hand a captured piece goes to. Normally the capturer's; in Tandem
  // Chess "all captured pieces are given to ones partner", who drops them on
  // the other board. `teams` lists the partnerships, `capturesTo: partner`
  // sends the piece across.
  function handReceiving(capturer) {
    if (config.capturesTo !== 'partner' || !Array.isArray(config.teams)) return capturer
    const team = config.teams.find(t => t.includes(capturer))
    const partner = team ? team.find(seat => seat !== capturer) : undefined
    return partner === undefined ? capturer : partner
  }

  // A match played on boards with their own seats (Tandem Chess) is decided
  // board by board. The result is recorded the moment a board ends, because it
  // cannot be read back later: the mated side's partner goes on capturing, and
  // a piece arriving in the mated side's hand could block a mate that has
  // already happened.
  function isBoardMatch() {
    return boardsHaveSeats() && Array.isArray(config.teams)
  }

  function recordBoardResult(newSlice, full, mover, results) {
    const layer = topology.layerSeats.findIndex(seats => seats.includes(mover))
    if (layer < 0 || results[layer] !== undefined) return results
    const opponent = topology.layerSeats[layer].find(seat => seat !== mover)
    const oppFull = { ...full, __players: { ...full.__players, currentIndex: opponent } }
    if (hasLegalMove(newSlice, oppFull)) return results
    return { ...results, [layer]: isInCheck(newSlice.board, opponent) ? mover : 'draw' }
  }

  // Score the boards that have finished: a win is a point to the winner's
  // team, a draw half to each. "If teams score 1-1, the match is a draw."
  function matchOutcome(results) {
    const points = config.teams.map(() => 0)
    for (const result of Object.values(results)) {
      if (result === 'draw') { for (let t = 0; t < points.length; t++) points[t] += 0.5; continue }
      const team = config.teams.findIndex(t => t.includes(result))
      if (team >= 0) points[team] += 1
    }
    const best = Math.max(...points)
    const leaders = points.map((p, t) => (p === best ? t : -1)).filter(t => t >= 0)
    if (leaders.length > 1) return 'draw'
    return { team: config.teams[leaders[0]], score: points }
  }

  function seatCount() {
    return config.playerCount || 2
  }

  // A game whose boards are played by their own seats: Tandem Chess's two
  // boards, seats 0 and 1 on one and 2 and 3 on the other (`layerSeats`).
  function boardsHaveSeats() {
    return Boolean(topology && Array.isArray(topology.layerSeats) && topology.layers > 1)
  }

  function planeOf(pos) {
    return topology && topology.rows ? Math.floor(pos / (topology.rows * topology.cols)) : 0
  }

  // The board a seat plays on, as the index of its first cell.
  function homePlaneStart(seat) {
    if (!boardsHaveSeats()) return 0
    const layer = topology.layerSeats.findIndex(seats => seats.includes(seat))
    return layer > 0 ? layer * topology.rows * topology.cols : 0
  }

  // The first cell of a seat's back rank, on its own board.
  function backRankStart(seat) {
    const cols = topology.cols
    return homePlaneStart(seat) + (rowAdvance(seat) === -1 ? (topology.rows - 1) * cols : 0)
  }

  // The en passant chance open to a pawn standing at `pos`.
  // The cells a pawn's straight advance of two or more steps passed over, where
  // it may be taken en passant: one cell for a double step, as a single value,
  // and every cell crossed for a longer one, as a list. Shafran's pawns may
  // advance three cells, and Wikipedia's worked example has a three-cell
  // advance (1...d5 from d8) taken en passant "by either pawn": one capturing
  // on d7, the other on d6. Null for a single step or a move off the line.
  function cellsCrossed(from, to, fwd) {
    if (!fwd) return null
    const crossed = []
    let cell = topology.step(from, fwd)
    while (cell !== null && cell !== undefined && cell !== to && crossed.length < 8) {
      crossed.push(cell)
      cell = topology.step(cell, fwd)
    }
    if (cell !== to || crossed.length === 0) return null
    return crossed.length === 1 ? crossed[0] : crossed
  }

  // A Pawn's double step leaves a square it can be taken on en passant, and so
  // does the advance of any type `enPassantAlso` names. Metamachy
  // (chessvariants.com/rules/metamachy): the Prince "has a non-capturing
  // double push anywhere on the board, and can be captured en passant on the
  // square that this passes through"; "Princes can never capture en passant".
  const enPassantAlso = new Set(config.enPassantAlso || [])
  function leavesEnPassant(type) {
    return type === (config.pawnType || 'pawn') || enPassantAlso.has(type)
  }

  // Along whichever of the pawn's forward directions the move took.
  function crossedByPawn(from, to, seat) {
    const dirs = pawnConfig.moveDirections ? pawnConfig.moveDirections[seat] : [pawnConfig.forwardDir[seat]]
    for (const dir of dirs || []) {
      const crossed = cellsCrossed(from, to, dir)
      if (crossed !== null) return crossed
    }
    return null
  }

  // `enPassantLasts: round`: with more than two at the table the chance to
  // take en passant lasts until the seat that pushed moves again. Vierschach
  // (Knappen): "White A pawn on l2, Black B pawn on m4. 1. l2-l4 ... m4xl3
  // ep", with Black A and White B moving between. It ends early if the pawn
  // is taken or the square it passed is filled. One push is remembered: a
  // later one in the same round replaces it.
  function keptEnPassant(slice, board, mover) {
    const none = { target: null, pawn: null, seat: null }
    if (config.enPassantLasts !== 'round') return none
    const { enPassantTarget: target, enPassantPawn: pawn, enPassantSeat: seat } = slice
    if (target === null || target === undefined || seat === undefined || seat === null) return none
    if (seat === mover) return none
    const victim = getCell(board, pawn)
    if (!victim || victim.owner !== seat) return none
    if ([].concat(target).some(cell => getCell(board, cell) !== null)) return none
    return { target, pawn, seat }
  }

  function enPassantAt(slice, pos) {
    if (slice.enPassantBoards) return slice.enPassantBoards[planeOf(pos)] || { target: null, pawn: null }
    return { target: slice.enPassantTarget, pawn: slice.enPassantPawn }
  }

  function withEnPassant(boards, plane, target, pawn) {
    return { ...(boards || {}), [plane]: target === null || target === undefined ? null : { target, pawn } }
  }

  function deepCopyCastling(rights) {
    const out = {}
    for (const seat of Object.keys(rights)) out[seat] = rights[seat] ? { ...rights[seat] } : rights[seat]
    return out
  }

  // What a seat sees, once the shared `visibility` rule hands it over
  // (withVisibility, below): a map of every square to 'known' or 'unknown'.
  let knowledgeOf = null
  let seesItsMoves = false
  let announcesCaptures = false

  function getVisibility(slice, full, viewerIndex) {
    return knowledgeOf ? knowledgeOf(slice, viewerIndex) : null
  }

  // The same knowledge, withheld instead of annotated. engine#155.
  //
  // `getVisibility` returns a map of what a viewer knows and leaves the caller
  // holding the whole board - which is fine in one process and is a leak the
  // moment a seat is a remote client, because the answer travels with the
  // question. `projectForSeat` returns the board that seat may actually have:
  // a square it cannot see is `null` here whether or not something stands on
  // it, so nothing about the hidden half survives the projection.
  //
  // `hidden` lists the squares the seat cannot see. That is not a leak - the
  // player can see where the fog is - and without it a renderer cannot tell an
  // empty square from an obscured one.
  //
  // The rest of the slice can name the hidden half too (engine#177): the
  // opponent's castling rights say whether his King or Rooks have moved, an
  // en-passant square says his Pawn just made a double step, and the halfmove
  // clock resets on each of his Pawn moves. A seat keeps its own rights and an
  // en-passant square only when it can see the Pawn that made it.
  function projectForSeat(slice, seat) {
    if (!knowledgeOf) return slice
    const knowledge = getVisibility(slice, null, seat)
    if (!knowledge) return slice
    const board = Array.isArray(slice.board) ? slice.board.slice() : { ...slice.board }
    const hidden = []
    for (const [pos, known] of knowledge) {
      if (known === 'known') continue
      hidden.push(pos)
      if (Array.isArray(board)) board[pos] = null
      else delete board[pos]
    }
    const view = { ...slice, board, hidden, halfmoveClock: null }
    if (slice.castlingRights) view.castlingRights = { [seat]: slice.castlingRights[seat] }
    if (slice._kingSquares) view._kingSquares = { [seat]: slice._kingSquares[seat] }
    const pawn = slice.enPassantPawn
    if (pawn !== null && pawn !== undefined && knowledge.get(pawn) !== 'known') {
      view.enPassantTarget = null
      view.enPassantPawn = null
    }
    return view
  }

  // What a seat may try (engine#177). The legal list is worked out on the
  // master board: a Rook's moves stop at a hidden piece and a Pawn's captures
  // exist only where one stands, so the list draws the hidden half. A seat is
  // offered instead what its own board allows, and the referee answers a try
  // the master board refuses with "Illegal move".
  //
  // Its own board with the hidden squares empty gives every move the master
  // board can allow except Pawn captures, since a ray on the master board is a
  // prefix of the same ray on an emptier one. The Pawn captures come from the
  // same board with a stand-in opponent on every hidden square: a Pawn may
  // try a capture wherever it cannot see.
  function legalMovesForSeat(slice, seat, full) {
    const players = { ...(full?.__players || {}), currentIndex: seat }
    // `seesItsMoves`: a variant whose seat sees every square it can move to
    // (Fog of War: "you see all squares your pieces can legally move to") has
    // no tries. Its legal list names nothing the seat cannot see, and offering
    // tries from its own board offered moves the master board refuses: a Pawn
    // stepping onto a square a hidden piece fills (engine#244).
    if (seesItsMoves) {
      const own = new Map()
      for (const m of getLegalMoves(slice, { ...(full || {}), __players: players, chess: slice })) {
        const tried = triedAs(m)
        own.set(JSON.stringify(tried), tried)
      }
      return [...own.values()]
    }
    const view = projectForSeat(slice, seat)
    const seen = new Map()
    const offer = m => {
      const tried = triedAs(m)
      const key = JSON.stringify(tried)
      if (!seen.has(key)) seen.set(key, tried)
    }
    // Handed a state made from the view alone, so nothing downstream can read
    // the master board by another route.
    for (const m of getLegalMoves(view, { __players: players, chess: view })) offer(m)
    if (pawnConfig) {
      const opponent = (seat + 1) % Math.max(2, config.playerCount || 2)
      const filled = Array.isArray(view.board) ? view.board.slice() : { ...view.board }
      for (const pos of view.hidden) filled[pos] = { type: 'pawn', owner: opponent }
      const filledSlice = { ...view, board: filled }
      const viewBoard = buildViewBoard(filled, seat)
      for (const pos of allPositions()) {
        const piece = getCell(view.board, pos)
        if (!piece || piece.owner !== seat || pieceConfigs[piece.type]?.movement !== 'pawn') continue
        for (const m of generateMovesForPiece(pos, filledSlice, seat, viewBoard)) offer(m)
      }
    }
    return [...seen.values()]
  }

  // The tries that can only be allowed as captures: a Pawn's diagonal onto a
  // square the seat cannot see. The referee refusing one costs nothing (the
  // player "must keep trying until a legal move is made"), and allowing one
  // takes a piece, so a seat loses nothing by making them first. Worked out
  // from the seat's view alone, like the tries themselves.
  function probesForSeat(slice, seat) {
    if (seesItsMoves || !pawnConfig) return []
    const view = projectForSeat(slice, seat)
    const hidden = new Set(view.hidden || [])
    if (!hidden.size) return []
    const opponent = (seat + 1) % Math.max(2, config.playerCount || 2)
    const filled = Array.isArray(view.board) ? view.board.slice() : { ...view.board }
    for (const pos of hidden) filled[pos] = { type: 'pawn', owner: opponent }
    const filledSlice = { ...view, board: filled }
    const viewBoard = buildViewBoard(filled, seat)
    const out = new Map()
    for (const pos of allPositions()) {
      const piece = getCell(view.board, pos)
      if (!piece || piece.owner !== seat || pieceConfigs[piece.type]?.movement !== 'pawn') continue
      for (const m of generateMovesForPiece(pos, filledSlice, seat, viewBoard)) {
        if (!hidden.has(m.to)) continue
        const tried = triedAs(m)
        out.set(JSON.stringify(tried), tried)
      }
    }
    return [...out.values()]
  }

  // A whole position the seat's AI may search, built from nothing but what the
  // seat can see and what every player knows: the opening position
  // (engine#225). A piece the seat sees stands where it is seen. Each of the
  // opponent's pieces it cannot see is assumed to stand on its opening square,
  // unless that square is in view, or one of the seat's own pieces is on it,
  // or a piece of that kind is already accounted for by one in view. Searching
  // the master board instead was an opponent that could see through the fog.
  // `visibility: { announce: captures }`. Kriegspiel: "When a piece is
  // captured, the referee announces the square where the capture occurred",
  // and "All referee announcements are heard by both players". The slice
  // keeps what was announced, and every seat's view shows it: the last
  // capture's square (`_capturedAt`, null after a move that took nothing) and
  // how many pieces each seat has lost (`_announcedLosses`).
  const countOwned = (board, owner) => allPositions().reduce((n, pos) => n + (getCell(board, pos)?.owner === owner ? 1 : 0), 0)
  function applyMoveAnnouncingCaptures(inner, move, slice, full) {
    const result = inner(move, slice, full)
    if (!announcesCaptures) return result
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const losses = { ...(slice._announcedLosses || {}) }
    let took = false
    for (const owner of new Set(allPositions().map(pos => getCell(slice.board, pos)?.owner).filter(o => o !== undefined))) {
      const lost = countOwned(slice.board, owner) - countOwned(state.board, owner)
      if (lost > 0) { losses[owner] = (losses[owner] || 0) + lost; took = true }
    }
    const next = { ...state, _capturedAt: took && move.to !== undefined ? move.to : null, _announcedLosses: losses }
    return result && result.state ? { ...result, state: next } : next
  }

  // `visibility: { announce: captures-and-checks }`. Kriegspiel: "When a move
  // gives check, the referee announces check and specifies the direction":
  // along a rank, a file, either diagonal, or by a Knight, and "The exact
  // location of the checking piece is not revealed". After each move
  // `_checkAxes` holds, for each seat then in check, the line each checking
  // piece attacks along: a direction of the board and its opposite, named by
  // the greater of the two, or 'leap' for a piece not in line with the King.
  //
  // Every seat hears it, so every seat can narrow down where an enemy King
  // stands, move by move. `_kingSquares[seat][owner]` is where `seat` can
  // still place `owner`'s King from what it has been told: its opening square
  // at first, one King's step wider each time that side moves, never a square
  // the seat's own pieces stand on or attack unless a check was announced,
  // and, when one was, only squares one of its pieces attacks along the line
  // announced. A seat's view carries only its own. The AI's belief puts the
  // King there; rebuilt from the opening army each move, it stalemated bare
  // Kings it could not find.
  let announcesChecks = false
  const axisName = (d) => {
    const back = d.map(x => -x)
    return String(d) > String(back) ? String(d) : String(back)
  }
  // The direction that walks from one cell to another over empty cells.
  function lineBetween(board, from, target) {
    const limit = allPositions().length
    for (const d of allDirections()) {
      let at = topology.step(from, d)
      for (let n = 0; at !== null && at !== undefined && n < limit; n++) {
        if (at === target) return d
        if (getCell(board, at)) break
        at = topology.step(at, d)
      }
    }
    return null
  }
  const axisOfAttack = (board, from, target) => {
    const line = lineBetween(board, from, target)
    return line ? axisName(line) : 'leap'
  }
  function checkAxes(board, owner) {
    const axes = new Set()
    for (const royal of allPositions()) {
      const cell = getCell(board, royal)
      if (!cell || cell.owner !== owner || !isRoyal(cell.type, owner)) continue
      for (const pos of allPositions()) {
        const piece = getCell(board, pos)
        if (piece && piece.owner !== owner && pieceAttacks(pos, royal, piece, board)) axes.add(axisOfAttack(board, pos, royal))
      }
    }
    return [...axes].sort()
  }
  const royalOrigins = (owner) => allPositions().filter(pos => {
    const piece = originBoard ? getCell(originBoard, pos) : null
    return piece && piece.owner === owner && isRoyal(piece.type, owner)
  })
  // One King's step wider: every neighbour, and from its opening square the
  // two-cell step castling makes.
  function widen(squares, owner) {
    const out = new Set(squares)
    for (const pos of squares) {
      for (const d of allDirections()) {
        const next = topology.step(pos, d)
        if (next !== null && next !== undefined) out.add(next)
      }
    }
    for (const origin of royalOrigins(owner)) {
      if (!squares.includes(origin)) continue
      for (const d of topology.getDirections('orthogonal')) {
        const one = topology.step(origin, d)
        const two = one !== null && one !== undefined ? topology.step(one, d) : null
        if (two !== null && two !== undefined) out.add(two)
      }
    }
    return [...out]
  }
  // The squares where `owner`'s King can stand, as far as a seat with only
  // `own` (its own pieces) to go on knows: attacked along an announced line
  // when `axes` says it is in check, and not attacked at all when it isn't.
  function kingSquaresFitting(squares, own, axes) {
    const open = squares.filter(pos => !getCell(own, pos))
    if (!axes) return open.filter(pos => !isSquareAttacked(own, pos, -1))
    return open.filter(pos => allPositions().some(from => {
      const piece = getCell(own, from)
      return piece && pieceAttacks(from, pos, piece, own) && axes.includes(axisOfAttack(own, from, pos))
    }))
  }
  function trackKings(previous, state, mover) {
    const seats = [...new Set(allPositions().map(pos => getCell(originBoard, pos)?.owner).filter(o => o !== undefined))]
    const out = {}
    for (const seat of seats) {
      const own = Array.isArray(state.board) ? state.board.map(c => (c && c.owner === seat ? c : null)) : {}
      if (!Array.isArray(state.board)) for (const pos of allPositions()) if (getCell(state.board, pos)?.owner === seat) own[pos] = getCell(state.board, pos)
      out[seat] = {}
      for (const owner of seats) {
        if (owner === seat) continue
        const axes = state._checkAxes?.[owner] || null
        let squares = previous?.[seat]?.[owner] ?? royalOrigins(owner)
        if (mover === owner) squares = widen(squares, owner)
        let fitting = kingSquaresFitting(squares, own, axes)
        // Nothing fits when something the seat could not see blocked one of
        // its lines: start again from every square that fits what it was told.
        if (!fitting.length) fitting = kingSquaresFitting(allPositions(), own, axes)
        out[seat][owner] = fitting.length ? fitting : squares
      }
    }
    return out
  }
  function applyMoveAnnouncingChecks(inner, move, slice, full) {
    const result = inner(move, slice, full)
    // A belief handed to a search carries `_kingSquares: null`: what the
    // referee would say inside a search is no use to it.
    if (!announcesChecks || slice._kingSquares === null || !originBoard) return result
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result
    const checks = {}
    for (const owner of new Set(allPositions().map(pos => getCell(state.board, pos)?.owner).filter(o => o !== undefined))) {
      if (isInCheck(state.board, owner)) checks[owner] = checkAxes(state.board, owner)
    }
    const mover = move.from !== undefined ? getCell(slice.board, move.from)?.owner : undefined
    const next = { ...state, _checkAxes: Object.keys(checks).length ? checks : null }
    next._kingSquares = trackKings(slice._kingSquares, next, mover)
    return result && result.state ? { ...result, state: next } : next
  }

  // Which of the pieces a seat believes in it gives up first when it knows
  // fewer stand: the least valuable, as the captured piece's kind is not
  // announced and a Pawn is the likeliest loss.
  const believedWorth = (type) => PIECE_VALUES_FOR_BELIEF[type] ?? 500
  const PIECE_VALUES_FOR_BELIEF = { pawn: 100, knight: 320, bishop: 330, rook: 500, queen: 900 }

  function beliefForSeat(slice, seat) {
    const view = projectForSeat(slice, seat)
    const board = Array.isArray(view.board) ? view.board.slice() : { ...view.board }
    const hidden = new Set(view.hidden || [])
    const inView = new Map()
    for (const pos of allPositions()) {
      const cell = getCell(board, pos)
      if (!cell || cell.owner === seat) continue
      const kind = `${cell.owner}:${cell.type}`
      inView.set(kind, (inView.get(kind) || 0) + 1)
    }
    const opponents = new Set()
    for (const pos of allPositions()) {
      const piece = originBoard ? getCell(originBoard, pos) : null
      if (!piece || piece.owner === seat) continue
      opponents.add(piece.owner)
      if (!hidden.has(pos) || getCell(board, pos)) continue
      const kind = `${piece.owner}:${piece.type}`
      if ((inView.get(kind) || 0) > 0) { inView.set(kind, inView.get(kind) - 1); continue }
      board[pos] = { ...piece }
    }
    // Where every capture is announced a seat knows how many pieces each
    // opponent has left, though not which. It believes in that many, giving
    // up the least valuable first. It had believed in the whole opening army
    // on its opening squares all game, and played into the enemy camp after
    // pieces taken long before.
    const losses = view._announcedLosses
    for (const owner of losses ? opponents : []) {
      const standing = allPositions().filter(pos => getCell(originBoard, pos)?.owner === owner).length - (losses[owner] || 0)
      const believed = allPositions()
        .filter(pos => getCell(board, pos)?.owner === owner && getCell(board, pos).type !== royalTypeFor(owner))
        .sort((a, b) => believedWorth(getCell(board, a).type) - believedWorth(getCell(board, b).type))
      let excess = believed.length + 1 - standing
      for (const pos of believed) {
        if (excess <= 0) break
        board[pos] = null
        excess--
      }
    }
    // The square a capture was announced on holds the piece that made it,
    // unless that was the seat itself.
    const taken = view._capturedAt
    if (taken !== null && taken !== undefined && !getCell(board, taken)) {
      const owner = [...opponents][0]
      const stand = allPositions().find(pos => getCell(board, pos)?.owner === owner && getCell(board, pos).type !== royalTypeFor(owner))
      if (stand !== undefined) { board[taken] = board[stand]; board[stand] = null }
    }
    // A King the seat cannot place on its opening square still stands
    // somewhere it cannot see: a game without one is not chess to search.
    for (const owner of opponents) {
      const royal = royalTypeFor(owner)
      if (allPositions().some(pos => getCell(board, pos)?.type === royal && getCell(board, pos)?.owner === owner)) continue
      const spot = [...hidden].find(pos => !getCell(board, pos))
      if (spot !== undefined) board[spot] = { type: royal, owner }
    }
    // Where checks are announced, the seat's King track says where each enemy
    // King can be: one outside it is moved to the likeliest square in it,
    // the one with most of the track around it.
    const track = view._kingSquares?.[seat]
    for (const owner of track ? opponents : []) {
      const squares = (track[owner] || []).filter(pos => hidden.has(pos))
      if (!squares.length) continue
      const royal = royalTypeFor(owner)
      const at = allPositions().find(pos => getCell(board, pos)?.type === royal && getCell(board, pos)?.owner === owner)
      if (at !== undefined && squares.includes(at)) continue
      const inTrack = new Set(squares)
      const around = (pos) => allDirections().filter(d => inTrack.has(topology.step(pos, d))).length
      const spot = squares.reduce((best, pos) => (around(pos) > around(best) ? pos : best), squares[0])
      const king = at !== undefined ? board[at] : { type: royal, owner }
      if (at !== undefined) board[at] = getCell(board, spot) || null
      board[spot] = king
    }
    const castlingRights = { ...(view.castlingRights || {}) }
    for (const owner of opponents) castlingRights[owner] = { king: false, queen: false }
    return { ...view, board, castlingRights, halfmoveClock: 0, hidden: undefined, _kingSquares: null }
  }

  // A move as a seat tries it: which piece, where to, and what it becomes.
  // What it would capture is the referee's to say.
  function triedAs(m) {
    const tried = { from: m.from, to: m.to }
    if (m.promotion) tried.promotion = m.promotion
    if (m.castle) tried.castle = m.castle
    return tried
  }

  // The legal move a try stands for, or null when the referee turns it down.
  function matchMove(tried, legal) {
    return legal.find(m => m.from === tried.from && m.to === tried.to
      && (m.promotion || null) === (tried.promotion || null)) || null
  }

  function positionKey(slice, playerIndex) {
    const board = slice.board
    const size = Array.isArray(board) ? board.length : 64
    const cols = topology ? topology.cols : 8
    const rows = topology ? topology.rows : 8
    const parts = []
    // A board without rows is keyed cell by cell. Walking `rows` here wrote
    // nothing at all for a hex or trisected board, so every position of a game
    // on one had the same key.
    if (topology && !topology.rows && topology.getAllCells) {
      for (const pos of allPositions()) {
        const cell = getCell(board, pos)
        if (!cell) continue
        const sym = vocabulary[cell.type]?.symbols?.[cell.owner]
        parts.push(`${pos}:${sym || cell.type[0]}${cell.origin !== undefined ? `~${cell.origin}` : ''},`)
      }
    }
    for (let r = 0; r < rows; r++) {
      let empty = 0
      for (let c = 0; c < cols; c++) {
        const cell = board[r * cols + c]
        if (!cell) { empty++; continue }
        if (empty > 0) { parts.push(empty); empty = 0 }
        const entry = vocabulary[cell.type]
        const sym = entry?.symbols?.[cell.owner]
        parts.push(sym || cell.type[0])
      }
      if (empty > 0) parts.push(empty)
      if (r < rows - 1) parts.push('/')
    }
    parts.push(' ')
    parts.push(seatCount() > 2 ? String(playerIndex) : (playerIndex === 0 ? 'w' : 'b'))
    if (slice.castlingRights) {
      let c = ''
      if (slice.castlingRights[0]?.king) c += 'K'
      if (slice.castlingRights[0]?.queen) c += 'Q'
      if (slice.castlingRights[1]?.king) c += 'k'
      if (slice.castlingRights[1]?.queen) c += 'q'
      for (let seat = 2; seat < seatCount(); seat++) {
        if (slice.castlingRights[seat]?.king) c += `${seat}K`
        if (slice.castlingRights[seat]?.queen) c += `${seat}Q`
      }
      parts.push(' ')
      parts.push(c || '-')
    }
    if (slice.enPassantTarget !== undefined) {
      parts.push(' ')
      parts.push(slice.enPassantTarget !== null ? String(slice.enPassantTarget) : '-')
    }
    if (config.drops || config.randomSetup) {
      parts.push(' +')
      if (config.drops) parts.push('d')
      if (config.randomSetup) parts.push('r')
    }
    return parts.join('')
  }

  // Rules this variant composes from the shared registry rather than
  // implementing here. `checkThreshold` is declared in the variant's own
  // frontmatter - `single-check: 1`, `three-check: 3`, `five-check: 5` - and
  // until now three JavaScript modules existed to restate it, identical apart
  // from that integer (engine#88).
  //
  // The plugin still counts the checks, because counting one requires knowing
  // what a check is. Deciding that N of them ends the game does not, so that
  // half is the registry's.
  const composedRules = []
  // How a chess move reads to the shared rules a variant may switch on in its
  // frontmatter (`rules: [forced-capture]`): a capture takes what stands on
  // the destination, or a pawn en passant.
  const composedRuleDefaults = {
    'forced-capture': {
      captureDetector: (move, state) => {
        const target = state.board[move.to]
        return (target !== null && target !== undefined) || Boolean(move.enPassant)
      },
    },
  }
  // Where a piece arriving wins (`goal:`), and how a chess board reads to the
  // shared zone rule: a region named in frontmatter, cells numbered as the
  // board is, and Rollerball's turn about the centre as a further test. A
  // variant may also switch `win.zone` on itself in `engine.rules`.
  // A turn of several moves (`engine.rules: turn.continuation`): in chess the
  // move that ends a turn early is one that gives check.
  composedRuleDefaults['turn.continuation'] = {
    marked: (move, state, ctx) => givesNewCheck(state.board, move, ctx.playerIndex),
    // The piece that moved (both, castling) and every piece giving check.
    earners: (state, earning, ctx) => {
      const cells = [earning.to, earning.rookTo].filter(cell => cell !== undefined)
      const pc = config.playerCount || 2
      for (let opp = 0; opp < pc; opp++) if (opp !== ctx.playerIndex) cells.push(...checkingCells(state.board, opp))
      return cells
    },
    mover: (move) => move.from,
    movesFor: (state, seat, ctx) => getLegalMoves(state, { ...ctx.fullState, __players: { ...ctx.fullState.__players, currentIndex: seat } }),
  }
  // A side's pieces are read off the board as it stands.
  composedRuleDefaults['win.no-pieces'] = {}
  // A side's pieces all on one line (`engine.rules: win.aligned`, Three
  // Musketeers): the lines run along the board's orthogonal directions, each
  // direction and its opposite one axis.
  composedRuleDefaults['win.aligned'] = {
    axes: () => lineAxes(),
    step: (cell, axis, sign) => topology.step(cell, sign > 0 ? axis : axis.map(v => -v)),
    cells: (state) => allPositions().map(pos => [pos, getCell(state.board, pos)]),
  }
  // A move that checks (`engine.rules: no-check`), and one that mates: it
  // checks, and the side checked has no legal reply. The replies are this
  // plugin's own, so the rule does not judge them again.
  composedRuleDefaults['no-check'] = {
    givesCheck: (move, state, ctx) => givesCheck(state.board, move, ctx.playerIndex),
    mates: (move, state, ctx) => {
      const board = cloneBoard(state.board)
      applyMoveToBoard(board, move)
      const pc = config.playerCount || 2
      for (let opp = 0; opp < pc; opp++) {
        if (opp === ctx.playerIndex || !isInCheck(board, opp)) continue
        const full = { ...ctx.fullState, __players: { ...ctx.fullState.__players, currentIndex: opp } }
        if (getLegalMoves({ ...state, board }, full).length === 0) return true
      }
      return false
    },
  }
  composedRuleDefaults.visibility = {
    everyCell: () => allPositions(),
    cells: (state) => allPositions().map(pos => [pos, getCell(state.board, pos)]),
    reach: (state, cell, seat) => generateMovesForPiece(cell, state, seat).map(move => move.to),
  }
  composedRuleDefaults['win.zone'] = {
    zone: (name, seat) => (name ? regionPredicate(name, seat) : null),
    cells: (state) => allPositions().map(pos => [pos, getCell(state.board, pos)]),
    neighbours: (pos) => topology.neighbours(pos),
    qualifies: (state, pos, seat, rule) => {
      const swept = (state._swept || [0, 0])[seat]
      if (rule.rotation === 'cw') return swept > 0
      if (rule.rotation === 'ccw') return swept < 0
      return true
    },
    canMove: (state, seat, ctx) => {
      if (!ctx.fullState) return true
      return getLegalMoves(state, { ...ctx.fullState, __players: { ...ctx.fullState.__players, currentIndex: seat } }).length > 0
    },
  }
  if (goalRule) {
    composedRules.push('win.zone')
    Object.assign(composedRuleDefaults['win.zone'], goalRule)
  }
  if (config.checkThreshold) {
    composedRules.push('win.threshold')
    composedRuleDefaults['win.threshold'] = {
      counter: 'checkCount',
      threshold: config.checkThreshold,
    }
  }

  // Terrain a piece cannot survive standing on.
  //
  // Congo's river is the middle rank. A piece that moves into it lives there
  // for one turn; if its owner does not move it out again on their very next
  // turn, it drowns. The Crocodile is at home in the water and never drowns.
  //
  // Declared entirely in frontmatter - which rows, and which piece types are
  // immune - so the plugin carries no knowledge of rivers or crocodiles:
  //
  //     terrain:
  //       drown:
  //         rows: [3, 3]
  //         immune: [crocodile]
  //
  // Wrapped at the boundary for the same reason the check counter is: applyMove
  // has several return paths, and the watch list is written onto the new slice
  // rather than the one handed in.
  const drownSpec = config.terrain && config.terrain.drown
  const drownImmune = new Set((drownSpec && drownSpec.immune) || [])

  function inDrownRegion(pos) {
    if (!drownSpec) return false
    const nCols = topology ? topology.cols : 8
    const r = Math.floor(pos / nCols)
    const c = pos % nCols
    if (drownSpec.rows && (r < drownSpec.rows[0] || r > drownSpec.rows[1])) return false
    if (drownSpec.cols && (c < drownSpec.cols[0] || c > drownSpec.cols[1])) return false
    return true
  }

// Alice Chess: "a piece transfers to the matching square on the other board
  // after every move, and the move is legal only if that square is vacant."
  //
  // The geometry does none of this - the topology keeps every ray inside its
  // own plane, so a piece can only ever move on the board it stands on. The
  // crossing is a rule, and it is two rules: a move whose counterpart square is
  // occupied is not legal, and a move that is played ends on the counterpart
  // rather than where it landed.
  const transferSpec = config.transfer || null
  const transferPlane = transferSpec
    ? (topology && topology.rows ? topology.rows : config.rows || 8) * (topology && topology.cols ? topology.cols : config.cols || 8)
    : 0

  // Where a cell's twin sits on the next board round, so this works for two
  // layers and for more.
  function twinOf(cell, board) {
    const layers = Math.round(board.length / transferPlane) || 1
    return (cell + transferPlane) % (transferPlane * layers)
  }

  function transferAllows(move, board) {
    if (!transferSpec || move.to === undefined) return true
    return board[twinOf(move.to, board)] === null
  }

  function applyMoveTransferring(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || move.to === undefined) return result

    const board = state.board
    const landed = board[move.to]
    if (!landed) return result
    const twin = twinOf(move.to, board)
    if (board[twin] !== null) return result      // should not happen: filtered above
    board[twin] = landed
    board[move.to] = null
    return result
  }

  function applyMoveDrowning(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board) return result

    const mover = full.__players.currentIndex
    const watched = (slice._drownWatch && slice._drownWatch[mover]) || []
    const board = state.board.slice()

    const stillThere = []
    for (let pos = 0; pos < board.length; pos++) {
      const piece = board[pos]
      if (!piece || piece.owner !== mover) continue
      if (drownImmune.has(piece.type)) continue
      if (!inDrownRegion(pos)) continue
      // Marked on this player's previous turn and still standing here: they had
      // their one turn to get out.
      if (watched.includes(pos)) board[pos] = null
      else stillThere.push(pos)
    }

    const nextWatch = [
      mover === 0 ? stillThere : ((slice._drownWatch && slice._drownWatch[0]) || []),
      mover === 1 ? stillThere : ((slice._drownWatch && slice._drownWatch[1]) || []),
    ]
    const drowned = { ...state, board, _drownWatch: nextWatch }
    return result && result.state ? { ...result, state: drowned } : drowned
  }

  // Counting a check requires knowing what one is, so it stays here. Deciding
  // that N of them ends the game does not, and that half is `win.threshold`
  // in the shared registry.
  //
  // Wrapped at the boundary rather than edited into applyMove, which has
  // several return paths, and left pure: the counter is written onto the new
  // slice, never onto the one handed in.
  // A position that may not occur a third time. Mansindam: "Neither White nor
  // Black can repeat the same situation three times"; pychess-variants'
  // variants.ini scores it `nFoldValue = win` for the side to move, so the
  // player whose move made the repeat has lost.
  //     repetition: { times: 3, repeater: loses }
  // A position is the board, the hands and the side to move. Each one's count
  // is kept on the slice, the starting position included.
  function repetitionKey(board, hands, toMove) {
    const cells = allPositions().map(pos => {
      const cell = getCell(board, pos)
      return cell ? `${cell.type}${cell.owner}` : ''
    })
    const held = (hands || []).map(h => [...(h || [])].sort().join(',')).join('|')
    return `${toMove}/${cells.join('.')}/${held}`
  }

  function applyMoveCountingRepetitions(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !state.board || (result && result.continueTurn)) return result
    const mover = full.__players.currentIndex
    const seen = { ...(slice._seen || { [repetitionKey(slice.board, slice.hands, mover)]: 1 }) }
    const key = repetitionKey(state.board, state.hands, (mover + 1) % seatCount())
    seen[key] = (seen[key] || 0) + 1
    const counted = { ...state, _seen: seen, _repeatedBy: seen[key] >= config.repetition.times ? mover : null }
    return result && result.state ? { ...result, state: counted } : counted
  }

  function repetitionOutcome(slice) {
    if (!config.repetition || slice._repeatedBy === null || slice._repeatedBy === undefined) return null
    return config.repetition.repeater === 'loses' ? 1 - slice._repeatedBy : 'draw'
  }

  function applyMoveCountingChecks(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state || !slice.checkCount) return result

    const mover = full.__players.currentIndex
    const opponent = 1 - mover
    if ((config.playerCount || 2) > 2) return result

    // The move builds a fresh slice, so the count is carried over every move,
    // not only a checking one: a quiet move dropped it, and nothing counted
    // again for the rest of the game.
    const checks = isInCheck(state.board, opponent)
    const counted = {
      ...state,
      checkCount: checks ? { ...slice.checkCount, [mover]: (slice.checkCount[mover] || 0) + 1 } : slice.checkCount,
    }
    return result && result.state ? { ...result, state: counted } : counted
  }

  // `mateRequires`, Shatar's mate rules. A mate counts only if the mater's
  // unbroken run of checks that ends in it included a check by one of `by`
  // (a shak); otherwise it is settled as `otherwise`. A mate given by Knights
  // alone is settled as `byOnly` says. Fairy-Stockfish's shatarMateRule:
  // "Return mate score if there is at least one shak in series of checks",
  // else "Niol", a draw; the shak is a check by Knight, Rook or Bers.
  //     mateRequires: { by: [queen, rook, knight], otherwise: draw, byOnly: { knight: draw } }
  // The run is kept per side on the slice: the checking types of each move
  // that gave check, cleared by a move that did not.
  // The squares of the pieces giving `defender` check.
  function checkingCells(board, defender) {
    const cells = []
    for (const target of allPositions()) {
      const cell = getCell(board, target)
      if (!cell || cell.owner !== defender || !isRoyal(cell.type, defender)) continue
      for (const pos of allPositions()) {
        const piece = getCell(board, pos)
        if (piece && piece.owner !== defender && pieceAttacks(pos, target, piece, board)) cells.push(pos)
      }
    }
    return cells
  }

  function checkersOf(board, defender) {
    return checkingCells(board, defender).map(pos => getCell(board, pos).type)
  }

  // Whether a move gives a check its opponent was not already under: a piece
  // checking from a square it did not check from before. With no check on the
  // board this is `givesCheck`.
  function givesNewCheck(board, move, playerIdx) {
    const pc = config.playerCount || 2
    let after = null
    for (let opp = 0; opp < pc; opp++) {
      if (opp === playerIdx) continue
      const before = checkingCells(board, opp)
      if (!before.length) {
        if (givesCheck(board, move, playerIdx)) return true
        continue
      }
      if (!after) { after = cloneBoard(board); applyMoveToBoard(after, move) }
      if (checkingCells(after, opp).some(pos => !before.includes(pos))) return true
    }
    return false
  }

  function applyMoveTrackingCheckRuns(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const state = result && result.state ? result.state : result
    if (!state) return result
    const mover = full.__players.currentIndex
    const checkers = checkersOf(state.board, 1 - mover)
    const runs = { ...(slice._checkRuns || {}) }
    if (checkers.length === 0) {
      delete runs[mover]
    } else {
      const shak = config.mateRequires.by.some(t => checkers.includes(t))
      runs[mover] = { shak: !!(runs[mover] && runs[mover].shak) || shak, last: checkers }
    }
    const next = { ...state, _checkRuns: runs }
    return result && result.state ? { ...result, state: next } : next
  }

  function settleMate(slice, mater) {
    const rule = config.mateRequires
    if (!rule) return mater
    const run = (slice._checkRuns || {})[mater]
    const last = run ? run.last : checkersOf(slice.board, 1 - mater)
    for (const [type, outcome] of Object.entries(rule.byOnly || {})) {
      if (last.length && last.every(t => t === type)) return outcome === 'loss' ? 1 - mater : outcome === 'win' ? mater : 'draw'
    }
    if (run && run.shak) return mater
    return rule.otherwise === 'loss' ? 1 - mater : 'draw'
  }

  // Checkmate at a table of more than two (engine#26).
  //
  // Between two players a mate ends the game, and `checkWin` asks the one
  // question that decides it. With three, the game goes on without the mated
  // player, so a mate has to be found, and something has to happen to the army
  // left behind. `matedArmy` says what:
  //
  //     matedArmy: mater     Yalta: "The player who delivered the checkmate
  //                          takes control of all the checkmated player's
  //                          remaining pieces and may use them immediately."
  //     matedArmy: removed   Los Alamos Vierschach: "A player whose King is
  //                          checkmated is eliminated." The whole army leaves
  //                          the board with its King.
  //
  // A mate is judged when the mated player's turn comes, not the moment the
  // check is given, because in between another player may still save them -
  // Yalta again: "The player to their left may attempt to help them by
  // interposing a piece or capturing the checker on that player's own turn."
  // So after every move the seats due to play next are looked at in turn
  // order: the first that has a legal move plays, and any before it that is in
  // check with none is mated.
  //
  // The credit goes to whoever gave the check first, which is the source's
  // rule for two checks at once: "the check delivered first takes priority
  // for determining which player delivers the mate". A check is recorded
  // against the player whose move gave it - their own piece if one of theirs
  // is attacking, otherwise the owner of the piece they uncovered - and kept
  // until the King is out of check.
  //
  // The King leaves the board and the rest of the army changes hands. It
  // changes colour with them: the engine decides whose a piece is by its
  // owner, and a piece that still belonged to the mated seat would be one its
  // new commander's own King could be checked by. Each piece remembers the
  // seat it came from as `origin`, which is what keeps a captured pawn running
  // the way it always did.
  // What the AI adds to its count of material once one side of two has
  // nothing left but its royal pieces: that side can only be mated, and a
  // search a few plies deep, counting material, cannot see how. Every square
  // the bare side can still move to counts against the side hunting it, and
  // so does every step between the hunter's pieces and the bare royal, by the
  // board's own measure of distance where it has one: the search herds the
  // royal and closes in. Without it, Congo's AI reached seven pieces against
  // a lone Lion and drew by the fifty-move rule.
  const HERD = 50
  const CLOSE_IN = 25
  function closeness(slice, hunter, hunted) {
    if (!topology || typeof topology.distance !== 'function') return 0
    const royals = [], pieces = []
    for (const pos of allPositions()) {
      const cell = getCell(slice.board, pos)
      if (!cell) continue
      if (cell.owner === hunted) royals.push(pos)
      else if (cell.owner === hunter) pieces.push(pos)
    }
    if (!royals.length || !pieces.length) return 0
    let steps = 0
    for (const pos of pieces) steps += Math.min(...royals.map(royal => topology.distance(pos, royal)))
    return steps / pieces.length
  }
  // At a table of more than two it applies once two seats are left standing.
  function endgameEvaluate(slice, seat) {
    if (!slice || !Array.isArray(slice.board)) return 0
    let opponent = 1 - seat
    if (config.playerCount > 2) {
      const standing = new Set()
      for (const pos of allPositions()) {
        const cell = getCell(slice.board, pos)
        if (cell) standing.add(cell.owner)
      }
      if (standing.size !== 2 || !standing.has(seat)) return 0
      opponent = [...standing].find(owner => owner !== seat)
    }
    const bare = (side) => {
      let royal = false
      for (const pos of allPositions()) {
        const cell = getCell(slice.board, pos)
        if (!cell || cell.owner !== side) continue
        if (!isRoyal(cell.type, side)) return false
        royal = true
      }
      return royal
    }
    const hunted = bare(opponent) && !bare(seat) ? opponent : bare(seat) && !bare(opponent) ? seat : null
    if (hunted === null) return 0
    const hunter = hunted === opponent ? seat : opponent
    const full = { __players: { currentIndex: hunted, count: config.playerCount || 2 } }
    const room = getLegalMoves({ ...slice, _thrown: undefined }, full).length
    const pressure = HERD * room + CLOSE_IN * closeness(slice, hunter, hunted)
    return hunted === opponent ? -pressure : pressure
  }

  // What the AI adds to the family's count: the worth of pieces the count has
  // no value for, by how far they reach, and on boards its position tables
  // were not drawn for (anything but 8×8), where the pieces stand
  // (piece-behaviour's position-value.js says why). Gygax Chess's Mage had
  // been worth the same as its Warrior, and four armies on its large board
  // shuffled until the quiet-move limit drew every game.
  let reachValue = null
  let standingMade = false
  let standing = null
  function standingFor() {
    if (standingMade) return standing
    standingMade = true
    standing = createStandingFor(topology, teamOf)
    return standing
  }
  function positionEvaluate(slice, seat) {
    if (!slice || !Array.isArray(slice.board)) return 0
    const board = slice.board
    if (!reachValue) {
      reachValue = createReachValue({
        cells: allPositions(),
        boardLength: board.length,
        movesFrom: (cell, board) => generateMovesForPiece(cell, { board }, 0),
      })
    }
    let score = endgameEvaluate(slice, seat)
    const pieces = []
    for (const pos of allPositions()) {
      const cell = board[pos]
      if (!cell) continue
      const royal = isRoyal(cell.type, cell.owner)
      if (!royal && !hasPieceValue(cell.type)) {
        const extra = reachValue(cell.type) - UNVALUED
        score += cell.owner === seat ? extra : -extra
      }
      pieces.push({ pos, owner: cell.owner, royal })
    }
    if (!hasPositionTables(board) && standingFor()) {
      score += standing(pieces, seat)
    }
    if (roomMatters.length) score += roomValue(slice, seat)
    return score
  }

  // Where a seat with no move loses rather than draws, how few moves it has
  // left counts against it. Fox and Hounds: a Fox with no move is trapped.
  // Chess counted no such thing, and the AI as the Hounds marched forward
  // until it had no move and the game was drawn. A seat that wins with no
  // move is left out: counting the Musketeers' moves taught their enemies to
  // hand them pieces, and the enemies lost more often.
  const meaningFor = (owner) => (Array.isArray(config.stalemateMeaning) ? config.stalemateMeaning[owner] : config.stalemateMeaning)
  const roomMatters = Array.from({ length: config.playerCount || 2 }, (_, owner) => owner)
    .filter(owner => meaningFor(owner) === 'loss')
  // Counted only for a side of a few pieces, which is how a side runs out of
  // moves (one Fox, three Musketeers, a bare King): listing every move of a
  // full army in every position searched would halve the search.
  const ROOM_PIECES = 4
  function roomValue(slice, seat) {
    let score = 0
    for (const owner of roomMatters) {
      const own = allPositions().filter(pos => getCell(slice.board, pos)?.owner === owner)
      if (own.length > ROOM_PIECES) continue
      let moves = 0
      for (const pos of own) moves += generateMovesForPiece(pos, slice, owner).length
      score += owner === seat ? -scarcity(moves) : scarcity(moves)
    }
    return score
  }

  function hasRoyal(board, seat) {
    return allPositions().some(pos => {
      const cell = getCell(board, pos)
      return cell && cell.owner === seat && isRoyal(cell.type, seat)
    })
  }

  function checkGivenBy(board, seat, mover) {
    const owners = []
    for (const target of allPositions()) {
      const king = getCell(board, target)
      if (!king || king.owner !== seat || !isRoyal(king.type, seat)) continue
      for (const pos of allPositions()) {
        const piece = getCell(board, pos)
        if (!piece || piece.owner === seat) continue
        if (pieceAttacks(pos, target, piece, board)) owners.push(piece.owner)
      }
    }
    if (owners.includes(mover)) return mover
    return owners.length ? owners[0] : mover
  }

  function handOverArmy(board, seat, heir) {
    const next = cloneBoard(board)
    const removed = config.matedArmy === 'removed'
    for (const pos of allPositions()) {
      const cell = getCell(next, pos)
      if (!cell || cell.owner !== seat) continue
      setCell(next, pos, removed || isRoyal(cell.type, seat)
        ? null
        : { ...cell, owner: heir, origin: cell.origin !== undefined ? cell.origin : seat })
    }
    return next
  }

  function applyMoveSettlingMates(inner, move, slice, full) {
    const result = inner(move, slice, full)
    const wrapped = result && typeof result === 'object' && 'state' in result
    if (wrapped && result.continueTurn) return result
    const state = wrapped ? result.state : result
    if (!state || !state.board) return result

    const mover = full.__players.currentIndex
    const seats = seatCount()
    let board = state.board
    // With three at the table a King can be left where it can be taken: a
    // third player's move uncovers an attack on it, and the attacker moves
    // before its owner does. Taking it ends that player as a mate would, and
    // the army goes the same way, to the player who took it. Left with its
    // owner it would stand on the board with no one to move it.
    for (let seat = 0; seat < seats; seat++) {
      if (seat === mover || hasRoyal(board, seat)) continue
      if (!allPositions().some(pos => getCell(board, pos)?.owner === seat)) continue
      board = handOverArmy(board, seat, mover)
    }
    const checks = { ...(slice._checkedBy || {}) }
    for (let seat = 0; seat < seats; seat++) {
      if (seat === mover || !hasRoyal(board, seat)) { delete checks[seat]; continue }
      if (!isInCheck(board, seat)) { delete checks[seat]; continue }
      if (checks[seat] === undefined) checks[seat] = checkGivenBy(board, seat, mover)
    }

    // The seats still to move, in the order they play. A declared turn order
    // (Vierschach's South, North, West, East) is not the seat numbers, and
    // walking the numbers looked at a seat that had moves and stopped short
    // of the mated one actually due next (engine#246).
    const due = seatsDueAfter ? seatsDueAfter(full.__players) : Array.from({ length: seats - 1 }, (_, k) => (mover + k + 1) % seats)
    let stalemate = null
    for (const seat of due) {
      if (!hasRoyal(board, seat)) continue
      const probe = { ...state, board }
      const asSeat = { ...full, __players: { ...full.__players, currentIndex: seat } }
      if (hasLegalMove(probe, asSeat)) break
      if (!isInCheck(board, seat)) { stalemate = seat; break }
      const heir = checks[seat] !== undefined ? checks[seat] : mover
      board = handOverArmy(board, seat, heir)
      delete checks[seat]
    }

    const settled = { ...state, board, _checkedBy: checks, _stalemate: stalemate }
    return wrapped ? { ...result, state: settled } : settled
  }

  return {
    sliceName: 'chess',
    rules: composedRules,
    ruleDefaults: composedRuleDefaults,
    // `applyMove` returns a new slice and does not touch the one it is handed,
    // so the search does not have to hand it a private copy. Proved rather than
    // asserted: `applymove-is-pure.test.js` plays every playable variant and
    // fails if any of them changes the slice it was given.
    pureApplyMove: true,
    // Whether a seat still has a royal piece on the board.
    hasRoyal,
    pieceTypes: Object.keys(pieceConfigs),
    vocabulary,
    config,
    pieceConfigs,

    init,
    validateMove,
    // Boundary wrappers, composed. A variant can want more than one, and
    // neither has to know the other exists.
    applyMove: [
      config.pull ? applyMovePulling : null,
      hostage ? applyMoveTakingHostages : null,
      config.squareCapture ? applyMoveSquareCapture : null,
      victories || captureValues ? applyMoveJudgingVictories : null,
      throwSpec ? applyMoveThrowing : null,
      pawnOfPawns ? applyMoveOfPawns : null,
      config.kingSwap ? applyMoveSwappingKing : null,
      config.promotionChoices === 'lost' || firstLeap ? applyMoveTrackingLosses : null,
      config.checkThreshold ? applyMoveCountingChecks : null,
      config.repetition ? applyMoveCountingRepetitions : null,
      config.mateRequires ? applyMoveTrackingCheckRuns : null,
      drownSpec ? applyMoveDrowning : null,
      transferSpec ? applyMoveTransferring : null,
      goalRule && goalRule.rotation ? applyMoveTrackingRotation : null,
      config.matedArmy ? applyMoveSettlingMates : null,
      applyMoveAnnouncingCaptures,
      applyMoveAnnouncingChecks,
    ].filter(Boolean).reduce((inner, wrap) =>
      (move, slice, full) => wrap(inner, move, slice, full), applyMove),
    getLegalMoves,
    checkWin,
    // Applied after every move, whether or not it ended anything: who now
    // commands whose pieces, and who plays next. Kept out of `checkWin`, which
    // answers only "is the game over".
    turnEffects: config.turnEffects
      ? (slice, full) => config.turnEffects(slice, {
        currentPlayer: full.__players.currentIndex,
        eliminated: full.__players.eliminated || [],
        config,
      })
      : undefined,
    checkWinConditionOnly,
    positionEvaluate,
    chanceOutcomes: throwSpec ? (move) => throwOutcomes(move) : undefined,
    // What the seat panel shows where a die is thrown or captures are scored:
    // the seat's points, and the throw of the seat to move.
    describeSeat: throwSpec || captureValues ? (slice, seat) => {
      if (!slice) return null
      const parts = []
      if (captureValues) {
        const points = (slice._points || [])[seat] || 0
        parts.push(`${points} point${points === 1 ? '' : 's'}`)
      }
      const last = throwSpec && slice._lastThrows ? slice._lastThrows[seat] : undefined
      if (last !== undefined && last !== null) {
        const named = thrownTypes(last)
        const moved = named === null ? 'any piece' : [...named].join(' or ')
        parts.push(`threw ${describeThrow(last)}: ${moved}`)
      }
      return parts.length ? parts.join(' · ') : null
    } : undefined,
    getVisibility,
    // Declared only by a variant that actually hides something: the registry
    // treats the presence of this function as "this slice holds a secret", and
    // 140 chess variants hide nothing at all.
    // Hidden information is switched on by the shared `visibility` rule; the
    // rule registry calls this with its answer, and the seat methods it
    // returns are what sessions, the referee and the AI read.
    withVisibility(knowledge, settings) {
      knowledgeOf = knowledge
      seesItsMoves = settings.sees === 'own-and-moves'
      announcesCaptures = settings.announce === 'captures' || settings.announce === 'captures-and-checks'
      announcesChecks = settings.announce === 'captures-and-checks'
      return { projectForSeat, legalMovesForSeat, matchMove, beliefForSeat, probesForSeat }
    },
    positionKey,
    isInCheck,
    // A seat is out of a game of more than two once its army has left the
    // board and it holds nothing to drop: the game passes over it, and so
    // must a search (see the simulator's nextPlayer).
    seatOut(slice, seat) {
      if ((config.playerCount || 2) <= 2 || !slice || !slice.board) return false
      for (const piece of Object.values(slice.board)) if (piece && piece.owner === seat) return false
      return !(slice.hands && slice.hands[seat] && slice.hands[seat].length)
    },
    searchMakeMove,
    searchUnmakeMove,
  }
}

// Static capability declarations
createChessPlugin.flags = new Set(['drops', 'random'])
createChessPlugin.configKeys = CONFIG_KEYS
createChessPlugin.interaction = 'drop'
