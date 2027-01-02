import { warnUnknownConfigKeys, readPosition } from '../../../core/index.js'
import { fromConfig, betzaToSpec, orientSpec, UNVALUED, createReachValue, createStandingFor } from '../../../piece-behaviour/index.js'
import { hasPieceValue, HAND_SHARE } from './evaluate.js'
// Boards larger than this search untested moves below the AI's root.
const PSEUDO_LEGAL_SEARCH_CELLS = 400

// Every config key this plugin reads. Exported so the corpus guard and the
// authoring docs share one source of truth, and kept separate from `defaults`,
// which only lists the keys that carry a default value.
export const CONFIG_KEYS = new Set([
  'alsoRoyal',
  'advancement', 'afterMove', 'bareKing', 'borrowFromBehind', 'captureImmunity', 'captureRule', 'cols', 'flipMap',
  'dropCheckmateLimit', 'dropPawnFileLimit', 'drops', 'initialHands', 'moveFilter',
  'burn', 'demotionMap', 'nifuLimit', 'pieceRanks', 'nifuType', 'noDropLastRank', 'noDropSecondRank', 'pieceMoves',
  'campmate', 'noCheck', 'repetition', 'pieceRotations', 'playerCount', 'promoteOnCapture', 'promotionMap', 'promotionPieces', 'promotionZone',
  'rows', 'royalType', 'setup', 'turnLogic', 'winCondition',
])


export function createShogiPlugin(variantConfig = {}, context = {}) {
  const defPlayers = context.definition?.players
  const derivedPlayerCount = defPlayers ? (defPlayers.names || defPlayers).length : 2

  const defaults = {
    rows: 9,
    cols: 9,
    promotionZone: 3,
    dropPawnFileLimit: true,
    dropCheckmateLimit: true,
    playerCount: derivedPlayerCount,
  }

  const config = { ...defaults, ...variantConfig }

  warnUnknownConfigKeys('shogi', variantConfig, CONFIG_KEYS)

  let topology = null
  // Who plays after the seat a players record names, skipping seats out.
  let nextSeatAfter = null
  let _cachedCells = null

  // A family that captures custodially does not also capture by moving onto a
  // piece. Derived rather than declared twice: `captureRule` already says which
  // it is, and a second key saying the same thing is a second key to get wrong.
  const capturesByDisplacement = config.captureRule !== 'custodian'

  // Every cell that is part of the board, which on a voided topology is not
  // every index in the board array: a hole is stored as null and so reads as an
  // empty square to anything that walks the array by index.
  // A cell key is an integer index on a grid and whatever the topology calls a
  // cell elsewhere - the hex provider hands back axial strings like "-5,5" and
  // stores its board as a map rather than an array. Everything that walks the
  // board goes through here, because `for (let i = 0; i < board.length; i++)`
  // on a map runs zero times and reports no legal moves rather than an error.
  function playableCells(board) {
    if (_cachedCells) return _cachedCells
    _cachedCells = topology && topology.getAllCells
      ? topology.getAllCells()
      : (Array.isArray(board) ? board.map((_, i) => i) : Object.keys(board))
    return _cachedCells
  }

  // Symbols match the setup SFEN/FEN used by the variant frontmatter in
  const DEFAULT_VOCABULARY = {
    king: { symbols: { 0: 'K', 1: 'k' } },
    rook: { symbols: { 0: 'R', 1: 'r' } },
    bishop: { symbols: { 0: 'B', 1: 'b' } },
    gold: { symbols: { 0: 'G', 1: 'g' } },
    silver: { symbols: { 0: 'S', 1: 's' } },
    knight: { symbols: { 0: 'N', 1: 'n' } },
    lance: { symbols: { 0: 'L', 1: 'l' } },
    pawn: { symbols: { 0: 'P', 1: 'p' } },
  }

  const VOCABULARY = config.vocabulary || DEFAULT_VOCABULARY

  function cellIndex(row, col) {
    return row * config.cols + col
  }

  function rowCol(idx) {
    return [Math.floor(idx / config.cols), idx % config.cols]
  }

  function inBounds(r, c) {
    return r >= 0 && r < config.rows && c >= 0 && c < config.cols
  }

  // The rank farthest along a seat's advancement.
  function isOnLastRank(row, col, playerIndex) {
    const advVec = advancementFor(playerIndex)
    if (advVec[0] === -1) return row === 0
    if (advVec[0] === 1) return row === config.rows - 1
    if (advVec[1] === 1) return col === config.cols - 1
    if (advVec[1] === -1) return col === 0
    return false
  }

  function isInPromotionZone(row, col, playerIndex) {
    const advVec = advancementFor(playerIndex)
    if (advVec[0] === -1) return row < config.promotionZone
    if (advVec[0] === 1) return row >= config.rows - config.promotionZone
    if (advVec[1] === 1) return col >= config.cols - config.promotionZone
    if (advVec[1] === -1) return col < config.promotionZone
    return false
  }

  // Piece-behaviour schema definitions for each standard shogi piece type.
  // Directional pieces (all except king) are built per-player with flipped offsets.
  const DEFAULT_PIECE_MOVES = {
    king: { type: 'rider', dirs: 'all', maxSteps: 1 },
    rook: { type: 'rider', dirs: 'orthogonal' },
    bishop: { type: 'rider', dirs: 'diagonal' },
    gold: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]], directional: true },
    silver: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]], directional: true },
    knight: { type: 'leaper', offsets: [[-2, -1], [-2, 1]], directional: true },
    lance: { type: 'rider', dirs: [[-1, 0]], directional: true },
    pawn: { type: 'leaper', offsets: [[-1, 0]], directional: true },
    promoted_rook: { type: 'compose', parts: [{ type: 'rider', dirs: 'orthogonal' }, { type: 'rider', dirs: 'diagonal', maxSteps: 1 }] },
    promoted_bishop: { type: 'compose', parts: [{ type: 'rider', dirs: 'diagonal' }, { type: 'rider', dirs: 'orthogonal', maxSteps: 1 }] },
    promoted_silver: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]], directional: true },
    promoted_knight: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]], directional: true },
    promoted_lance: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]], directional: true },
    promoted_pawn: { type: 'leaper', offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]], directional: true },
  }

  const PIECE_MOVES = config.pieceMoves
    ? { ...DEFAULT_PIECE_MOVES, ...config.pieceMoves }
    : DEFAULT_PIECE_MOVES

  // Cache of built primitives keyed by "type__playerIndex"
  const builtPieces = new Map()

  function advancementFor(playerIndex) {
    const raw = config.advancement ? config.advancement[playerIndex] : (playerIndex === 0 ? -1 : 1)
    return Array.isArray(raw) ? raw : [raw || -1, 0]
  }

  // A piece may declare its movement in the Betza notation its source prints,
  // rather than as offsets. The large variants publish 36, 50 and 207 piece
  // types that way, and transcribing those into offset tables by hand is
  // copying with a chance to err per piece.
  function resolveMoveSpec(pConfig, type) {
    if (!pConfig || !pConfig.betza) return pConfig
    let spec
    try {
      spec = betzaToSpec(pConfig.betza)
    } catch (err) {
      throw new Error(`Piece "${type}": ${err.message}`)
    }
    // Which pieces a range jumper may pass over is a property of the game, not
    // of the notation: Tenjiku's generals "may only jump over other pieces of
    // lower rank". The notation cannot know the ranking, so the variant's table
    // is attached here.
    if (config.pieceRanks) {
      for (const leg of Array.isArray(spec) ? spec : [spec]) {
        if (leg.type === 'rangeCapture') leg.ranks = config.pieceRanks
      }
    }
    return spec
  }

  // Asked for every enemy piece every time check is tested, so the cache is
  // keyed by type and then seat: composing a string key on every call was a
  // sixth of Tenjiku Shogi's search (engine#267).
  function buildPieceForPlayer(type, playerIndex) {
    let bySeat = builtPieces.get(type)
    if (!bySeat) { bySeat = new Map(); builtPieces.set(type, bySeat) }
    if (bySeat.has(playerIndex)) return bySeat.get(playerIndex)
    const pConfig = resolveMoveSpec(PIECE_MOVES[type], type)
    if (!pConfig) return null
    const advVec = advancementFor(playerIndex)
    const forwardIsUp = advVec[0] === -1 && advVec[1] === 0
    // Each leg is judged on its own flag. A Betza string compiles to a list of
    // legs of which only some face a direction - `FAvWvD` is a symmetric ferz
    // and alfil beside a vertical wazir and dabbaba - and rotating the
    // symmetric ones would map them onto themselves for no reason.
    const orient = (spec) => (!forwardIsUp && spec && spec.directional) ? orientSpec(spec, advVec) : spec
    const spec = Array.isArray(pConfig) ? pConfig.map(orient) : orient(pConfig)
    const primitive = fromConfig(spec)
    bySeat.set(playerIndex, primitive)
    return primitive
  }

  // Minimal topology providing rays() and leapTargets() when no external
  // topology is available (tests create the plugin without one).
  function buildInternalTopology() {
    return {
      rays(from, directions, maxSteps) {
        const resolved = typeof directions === 'string' ? resolveDirections(directions) : directions
        return resolved.map(([dr, dc]) => {
          const ray = []
          const [r, c] = rowCol(from)
          const limit = maxSteps || Math.max(config.rows, config.cols)
          for (let i = 1; i <= limit; i++) {
            const nr = r + dr * i, nc = c + dc * i
            if (!inBounds(nr, nc)) break
            ray.push(cellIndex(nr, nc))
          }
          return ray
        })
      },
      leapTargets(from, offsets) {
        const resolved = typeof offsets === 'string' ? resolveDirections(offsets) : offsets
        const [r, c] = rowCol(from)
        const targets = []
        for (const [dr, dc] of resolved) {
          const nr = r + dr, nc = c + dc
          if (inBounds(nr, nc)) targets.push(cellIndex(nr, nc))
        }
        return targets
      },
    }
  }

  const DIRECTIONS = {
    orthogonal: [[-1, 0], [1, 0], [0, -1], [0, 1]],
    diagonal: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
    all: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]],
  }

  function resolveDirections(name) {
    return DIRECTIONS[name] || []
  }

  // A board is an array on a grid and a map elsewhere, and both get copied
  // before a move is tried on them. Only the board is copied: a piece is never
  // changed in place, only replaced by a new one, so the copy shares the
  // pieces it did not replace. Copying all 1,296 of Taikyoku's cells' pieces
  // for every move tried was a quarter of its search (engine#267).
  function cloneBoard(board) {
    if (Array.isArray(board)) return board.slice()
    const out = {}
    for (const key of Object.keys(board)) out[key] = board[key] || null
    return out
  }

  // Creates a board view with .friendly/.enemy properties for piece-behaviour primitives

  const flagged = (cell, playerIndex) => (cell
    ? { friendly: cell.owner === playerIndex, enemy: cell.owner !== playerIndex, ...cell }
    : null)

  function buildViewBoard(board, playerIndex) {
    if (Array.isArray(board)) return board.map(cell => flagged(cell, playerIndex))
    const view = {}
    for (const key of playableCells(board)) view[key] = flagged(board[key] || null, playerIndex)
    return view
  }

  const promotionMap = config.promotionMap || null

  // Two different things are called demotion. Ordinary Shogi's is the inverse
  // of promotion - a captured dragon king is a rook again in hand - and is
  // derived rather than declared. Mortal Shogi's is a ranking of its own, a
  // ladder every captured piece descends by one rung whether it was promoted or
  // not, ending in a rung that leaves the game. A variant that declares
  // `demotionMap` means the second kind; anything else gets the first.
  const capturedescends = Boolean(config.demotionMap)
  const demotionMap = config.demotionMap ||
    (promotionMap ? Object.fromEntries(Object.entries(promotionMap).map(([k, v]) => [v, k])) : null)

  // Mortal Shogi's pawn "is removed from the game permanently", which the
  // corpus writes as a rung mapping to nothing.
  const REMOVED = new Set(['', null, 'none', 'removed'])

  /**
   * What a piece may promote into. Ordinarily one type; in Mortal Shogi a pawn
   * "promotes to Knight, Lance, Silver General, or Gold General", so the mover
   * chooses. Always returns a list so the callers need not know which.
   */
  function getPromotionChoices(type) {
    if (promotionMap) {
      const target = promotionMap[type]
      if (!target) return []
      return Array.isArray(target) ? target.filter(Boolean) : [target]
    }
    if (type.startsWith('promoted_')) return []
    if (type === royalType || type === 'gold') return []
    const promoted = `promoted_${type}`
    if (!PIECE_MOVES[promoted]) return []
    return [promoted]
  }

  function getPromotedType(type) {
    return getPromotionChoices(type)[0] || null
  }

  /**
   * What a captured piece becomes on its way into hand. Returns null when it
   * leaves the game rather than entering a hand at all.
   */
  function getDemotedType(type) {
    if (demotionMap && Object.prototype.hasOwnProperty.call(demotionMap, type)) {
      const next = demotionMap[type]
      return REMOVED.has(next) ? null : next
    }
    // A declared ladder is the whole story: a type it does not name descends no
    // further, rather than falling back to the promoted_ convention that
    // belongs to the other kind of demotion.
    if (capturedescends) return type
    if (type.startsWith('promoted_')) return type.slice(9)
    return type
  }

  // Annan Shogi: "each piece borrows the movement of the friendly piece
  // immediately behind it", behind meaning one rank toward that player's own
  // home. The borrow is not transitive - a piece borrows the rear piece's OWN
  // move, never the move the rear piece is itself borrowing - so this reads one
  // square and stops.
  //
  // Nothing caches it, because it is a property of the position rather than of
  // the piece: moving the rear piece away restores the front piece's own move
  // on the very next ply.
  function effectiveType(board, pos, piece, playerIndex) {
    if (!config.borrowFromBehind) return piece.type
    const [dr, dc] = advancementFor(playerIndex)
    const [r, c] = rowCol(pos)
    const br = r - dr
    const bc = c - dc
    if (!inBounds(br, bc)) return piece.type
    const behind = board[cellIndex(br, bc)]
    if (!behind || behind.owner !== piece.owner) return piece.type
    return behind.type
  }

  // `viewBoard` is the board as `playerIndex` sees it. It is the same for
  // every piece of one seat, so a caller generating every piece's moves builds
  // it once and passes it: built per piece, it was copied 402 times over for
  // one Taikyoku move list (engine#267).
  function generatePieceMoves(board, pos, piece, playerIndex, viewBoard = buildViewBoard(board, playerIndex)) {
    const primitive = buildPieceForPlayer(effectiveType(board, pos, piece, playerIndex), playerIndex)
    if (!primitive) return []
    const topo = topology || buildInternalTopology()
    const rawMoves = primitive.genMoves(topo, pos, viewBoard)
    // Custodial capture is not an addition to capture by displacement, it is
    // instead of it: a Hasami Shogi piece slides through empty squares and may
    // not land on an occupied one at all. The rule was wired into applyMove and
    // not into move generation, so the variant took 12 pieces by displacement
    // against 3 by sandwich and played as ordinary shogi (engine#160).
    const moves = capturesByDisplacement
      ? rawMoves
      : rawMoves.filter(m => board[m.to] === null)
    // `via` is the square an area move steps through, where there may be a
    // second piece to take. Dropping it here is how a Lion's double capture
    // would silently become a single one.
    return moves
      .map(m => (m.via === undefined ? { from: m.from, to: m.to } : { from: m.from, to: m.to, via: m.via }))
      .filter(m => !barredByImmunity(board, m, piece))
  }

  // Captures a variant forbids by who is taking what. Sankaku Shogi has two,
  // one absolute and one conditional:
  //
  //     captureImmunity:
  //       - { by: soldier, target: chariot }                  # "Cannot capture the Chariot"
  //       - { by: emperor, target: emperor, when: defended }  # "may not capture an opponent
  //                                                           #  Emperor which is defended"
  //
  // Defended means a piece of the target's side could take back on that
  // square once the capture is made (engine#173).
  const immunities = Array.isArray(config.captureImmunity) ? config.captureImmunity : []

  function barredByImmunity(board, move, mover) {
    if (!immunities.length) return false
    const victims = []
    if (move.to !== move.from && board[move.to] && board[move.to].owner !== mover.owner) victims.push(board[move.to])
    if (move.via !== undefined && move.via !== move.to && board[move.via]) victims.push(board[move.via])
    for (const victim of victims) {
      for (const rule of immunities) {
        if (rule.by !== mover.type || rule.target !== victim.type) continue
        if (rule.when !== 'defended') return true
        if (isDefendedAfter(board, move, mover, victim.owner)) return true
      }
    }
    return false
  }

  function isDefendedAfter(board, move, mover, side) {
    const after = cloneBoard(board)
    after[move.from] = null
    if (move.via !== undefined && move.via !== move.to) after[move.via] = null
    after[move.to] = mover
    for (const i of playableCells(after)) {
      const piece = after[i]
      if (!piece || piece.owner !== side) continue
      if (canAttack(after, i, move.to, piece, side)) return true
    }
    return false
  }

// Tenjiku's fire demon: "Wherever the fire demon stops, all adjacent opposing
  // pieces except fire demons are removed from the board, in addition to any
  // piece on the square it lands on", and "Any piece stopping next to an
  // opposing fire demon is removed from the board (after making its capture)".
  //
  // Those read as two rules and are one. Sweeping every demon on the board
  // after every move covers both: a demon that moved is now beside its victims,
  // and a piece that moved beside a demon is now beside it too. Nothing needs
  // remembering between turns, which is what the variant meant by "burning is
  // positional, not a status effect". It also gets promotion for free - a water
  // buffalo that promotes into a demon burns on arrival, because by the time
  // this runs it is a demon standing where it stopped.
  function applyBurn(board, hands) {
    const burner = config.burn && config.burn.type
    if (!burner) return
    const topo = topology || buildInternalTopology()
    const NEIGHBOURS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]

    const doomed = new Set()
    for (const i of playableCells(board)) {
      const demon = board[i]
      if (!demon || demon.type !== burner) continue
      for (const offset of NEIGHBOURS) {
        const pos = topo.leapTargets(i, [offset])[0]
        if (pos === undefined) continue
        const victim = board[pos]
        if (!victim || victim.owner === demon.owner) continue
        if (victim.type === burner) continue          // demons do not burn each other
        doomed.add(pos)
      }
    }

    for (const pos of doomed) {
      const victim = board[pos]
      board[pos] = null
      // Burned pieces leave the board. Where a variant banks captures they go
      // to the player whose demon did it, which in a game with no drops is
      // bookkeeping rather than material.
      if (config.drops !== false) {
        const demoted = getDemotedType(victim.type)
        if (demoted !== null && demoted !== royalType) hands[1 - victim.owner].push(demoted)
      }
    }
  }

  function generateDropMoves(board, hand, playerIndex) {
    const moves = []
    const uniqueTypes = [...new Set(hand)]

    // Walked `board` by index, so a void was a legal drop square: four-player
    // shogi offered 324 drops into the corners that are not part of its board
    // over 150 plies, and left three pieces standing in them (engine#158).
    const cells = playableCells(board)

    // "A captured piece may be dropped with either side facing up", so a piece
    // in hand is two moves rather than one.
    const faces = config.flipMap
      ? [...new Set(uniqueTypes.flatMap(t => (config.flipMap[t] ? [t, config.flipMap[t]] : [t])))]
      : uniqueTypes

    for (const type of faces) {
      for (const i of cells) {
        if (board[i] !== null) continue

        const nifuType = config.nifuType || 'pawn'
        const nifuLimit = config.nifuLimit || 1
        if (config.dropPawnFileLimit && type === nifuType) {
          const [, col] = rowCol(i)
          let count = 0
          for (const idx of playableCells(board)) {
            const cell = board[idx]
            if (!cell || cell.owner !== playerIndex || cell.type !== nifuType) continue
            const [, cellCol] = rowCol(idx)
            if (cellCol === col) count++
          }
          if (count >= nifuLimit) continue
        }

        const [row, col] = rowCol(i)
        const advVec = advancementFor(playerIndex)
        const isVertical = advVec[0] !== 0
        const coordVal = isVertical ? row : col
        const maxCoord = isVertical ? config.rows - 1 : config.cols - 1
        const advancing = isVertical ? advVec[0] : advVec[1]
        const lastRank = advancing === -1 ? 0 : maxCoord
        const secondRank = advancing === -1 ? 1 : maxCoord - 1
        const noLastRank = config.noDropLastRank || ['pawn', 'lance']
        const noSecondRank = config.noDropSecondRank || ['knight']
        if (noLastRank.includes(type)) {
          if (coordVal === lastRank) continue
        }
        if (noSecondRank.includes(type)) {
          if (advancing === -1 ? coordVal <= secondRank : coordVal >= secondRank) continue
        }

        moves.push({ action: 'drop', type, to: i })
      }
    }

    return moves
  }

  const royalType = config.royalType || 'king'

  function isRoyalless() {
    return config.royalType === null || config.royalType === 'none'
  }

  // Custodian capture: after a move, any enemy piece flanked on two opposite
  // sides along a rank or file is removed. The mover must close the trap, so
  // moving between two enemies is safe, and a player never loses their own
  // piece on their own turn.
  function applyCustodianCapture(board, to, playerIndex) {
    const [r, c] = rowCol(to)
    const removed = []
    for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const vr = r + dr, vc = c + dc
      const fr = r + dr * 2, fc = c + dc * 2
      if (!inBounds(vr, vc) || !inBounds(fr, fc)) continue
      const victim = board[cellIndex(vr, vc)]
      const anchor = board[cellIndex(fr, fc)]
      if (!victim || victim.owner === playerIndex) continue
      if (!anchor || anchor.owner !== playerIndex) continue
      removed.push(cellIndex(vr, vc))
    }
    // Corner capture: a piece in a corner falls when both of its neighbours
    // along the edge are enemies.
    const corners = [
      [0, 0, [[0, 1], [1, 0]]],
      [0, config.cols - 1, [[0, -1], [1, 0]]],
      [config.rows - 1, 0, [[0, 1], [-1, 0]]],
      [config.rows - 1, config.cols - 1, [[0, -1], [-1, 0]]],
    ]
    for (const [cr, cc, neighbours] of corners) {
      const idx = cellIndex(cr, cc)
      const occupant = board[idx]
      if (!occupant || occupant.owner === playerIndex) continue
      const trapped = neighbours.every(([dr, dc]) => {
        const n = board[cellIndex(cr + dr, cc + dc)]
        return n && n.owner === playerIndex
      })
      if (trapped) removed.push(idx)
    }
    for (const idx of removed) board[idx] = null
    return removed.length
  }

  // `alsoRoyal` names pieces that are royal beside the `royalType`: the large
  // shogi variants' Crown Prince, the promoted Drunk Elephant. "A side ...
  // requires both the King and Crown Prince to be neutralised before that side
  // loses", and "while a player holds more than one royal there is no check
  // obligation; royals are simply capturable" (Tai Shogi).
  const royals = new Set([royalType, ...(config.alsoRoyal || [])])

  function royalCells(board, playerIndex) {
    const out = []
    for (const i of playableCells(board)) {
      if (board[i] && board[i].owner === playerIndex && royals.has(board[i].type)) out.push(i)
    }
    return out
  }

  // A side's royal, or -1 once it has none left.
  function findKing(board, playerIndex) {
    const cells = royalCells(board, playerIndex)
    return cells.length ? cells[0] : -1
  }

  function canAttack(board, from, target, piece, playerIndex) {
    const primitive = buildPieceForPlayer(piece.type, playerIndex)
    if (!primitive) return false
    const topo = topology || buildInternalTopology()
    // attacks() needs the board to check for blocking pieces on sliding paths
    return primitive.attacks(topo, from, target, board)
  }

  // `cells` is `playerIndex`'s royals on `board`, for a caller that knows
  // them without looking.
  function isInCheck(board, playerIndex, cells = royalCells(board, playerIndex)) {
    if (cells.length === 0) return true
    if (cells.length > 1) return false
    const kingPos = cells[0]
    for (const i of playableCells(board)) {
      if (!board[i] || board[i].owner === playerIndex) continue
      if (canAttack(board, i, kingPos, board[i], board[i].owner)) return true
    }
    return false
  }

  // What the AI adds to the family's count: the worth of pieces the count has
  // no value for, by how far they reach, and where the pieces stand
  // (piece-behaviour's position-value.js says why). Taikyoku Shogi's two
  // hundred piece types had counted alike, and its armies went thousands of
  // plies without a capture.
  let reachValue = null
  const extras = new Map()
  let standingMade = false
  let standing = null
  function standingFor() {
    if (standingMade) return standing
    standingMade = true
    standing = createStandingFor(topology, teamOf)
    return standing
  }
  const teamOf = (seat) => (config.teams || []).find(team => team.includes(seat)) || [seat]
  function extraFor(board, type) {
    let value = extras.get(type)
    if (value !== undefined) return value
    if (!reachValue) {
      reachValue = createReachValue({
        cells: playableCells(board),
        boardLength: board.length,
        movesFrom: (cell, board) => generatePieceMoves(board, cell, board[cell], 0),
      })
    }
    extras.set(type, value = hasPieceValue(type) ? 0 : reachValue(type) - UNVALUED)
    return value
  }
  // Every type in the opening position is valued as the game is set up, so
  // the first move's clock is not spent on it: Taikyoku's two hundred types
  // take a sixth of the easiest level's time for a move.
  function valuePieces(board) {
    for (const pos of playableCells(board)) if (board[pos]) extraFor(board, board[pos].type)
  }
  function positionEvaluate(slice, seat) {
    if (!slice || !Array.isArray(slice.board)) return 0
    const board = slice.board
    const extra = (type) => extraFor(board, type)
    let score = 0
    const pieces = []
    for (const pos of playableCells(board)) {
      const cell = board[pos]
      if (!cell) continue
      const royal = royals.has(cell.type)
      if (!royal) score += cell.owner === seat ? extra(cell.type) : -extra(cell.type)
      pieces.push({ pos, owner: cell.owner, royal })
    }
    for (const [owner, hand] of (slice.hands || []).entries()) {
      for (const type of hand || []) score += (owner === seat ? 1 : -1) * Math.round(extra(type) * HAND_SHARE)
    }
    if (standingFor()) {
      score += standing(pieces, seat)
    }
    return score
  }

  const plugin = {
    positionEvaluate,
    sliceName: 'shogi',
    // `applyMove` returns a new slice and does not touch the one it is handed,
    // so the search does not have to hand it a private copy. Proved rather than
    // asserted: `applymove-is-pure.test.js` plays every playable variant and
    // fails if any of them changes the slice it was given.
    pureApplyMove: true,
    // Whether a seat still has a royal piece on the board.
    hasRoyal: (board, seat) => royalCells(board, seat).length > 0,
    pieceTypes: ['king', 'rook', 'bishop', 'gold', 'silver', 'knight', 'lance', 'pawn'],
    vocabulary: VOCABULARY,
    config,

    init(pluginConfig, { request }) {
      topology = request('core.topology')
      nextSeatAfter = request('core.players')?.nextSeat || null
      _cachedCells = null
      if (topology) {
        if (topology.rows) config.rows = topology.rows
        if (topology.cols) config.cols = topology.cols
      }
      // On the largest boards (Tai, Taikyoku) testing every move for leaving
      // the King attacked re-reads every enemy piece once per move: 100 ms for
      // one move list in a Taikyoku middlegame, against well under 1 ms to
      // make them. The AI's search then scored three positions a move, and the
      // armies shuffled for 6,000 plies. There the search is offered the moves
      // untested, and a move that loses the King loses it a ply later.
      if (config.rows * config.cols > PSEUDO_LEGAL_SEARCH_CELLS) {
        plugin.pseudoLegalMoves = (slice, full) => generateMoves(slice, full.__players.currentIndex).generated
      } else {
        delete plugin.pseudoLegalMoves
      }
      const setup = pluginConfig.setup || config.setup || null
      const board = setup ? parseSetup(setup) : buildDefaultBoard()

      // Validate: every board cell type must have a movement definition
      for (const i of playableCells(board)) {
        if (board[i] && !PIECE_MOVES[board[i].type]) {
          throw new Error(`Unmapped piece type "${board[i].type}" at cell ${i}. Declare its movement in pieceMoves or remove it from setup.`)
        }
      }
      reachValue = null
      extras.clear()
      if (config.rows * config.cols > PSEUDO_LEGAL_SEARCH_CELLS) valuePieces(board)

      // Validate: vocabulary entries with player ownership must have piece definitions
      for (const [type, def] of Object.entries(VOCABULARY)) {
        const owners = def.symbols ? Object.keys(def.symbols) : []
        const hasPlayerOwner = owners.some(o => o === '0' || o === '1')
        if (hasPlayerOwner && !PIECE_MOVES[type]) {
          throw new Error(`Vocabulary declares "${type}" but no matching entry in pieceMoves. Declare its movement or remove it from vocabulary.`)
        }
      }

      const hands = Array.from({ length: config.playerCount }, (_, i) =>
        config.initialHands?.[i]?.slice() || []
      )
      const opening = { board, hands, _cols: config.cols }
      if (config.repetition) {
        const first = (request('core.players')?.startIndex) || 0
        opening._positions = [{ key: positionKey(board, hands, first), mover: null, check: false }]
      }
      return opening
    },

    validateMove(move, slice, full) {
      const legal = this.getLegalMoves(slice, full)
      if (move.action === 'drop') {
        return legal.some(m => m.action === 'drop' && m.type === move.type && m.to === move.to)
      }
      return legal.some(m => m.from === move.from && m.to === move.to && !!m.promote === !!move.promote)
    },

    applyMove(move, slice, full) {
      const playerIndex = full.__players.currentIndex
      const board = cloneBoard(slice.board)
      const hands = slice.hands.map(h => h.slice())

      if (move.action === 'drop') {
        board[move.to] = { type: move.type, owner: playerIndex }
        // The hand holds one face and the drop may show the other, so the piece
        // being spent is the one under either name. Looking only for the face
        // dropped left the counterpart in hand and put a second copy of it on
        // the board.
        let idx = hands[playerIndex].indexOf(move.type)
        if (idx === -1 && config.flipMap && config.flipMap[move.type]) {
          idx = hands[playerIndex].indexOf(config.flipMap[move.type])
        }
        if (idx !== -1) hands[playerIndex].splice(idx, 1)
        let droppedSlice = { ...slice, board, hands }
        if (config.afterMove) {
          const result = config.afterMove({
            move, board, hands, piece: board[move.to], captured: null, playerIndex,
            topology, slice: droppedSlice, cellIndex, rowCol, rows: config.rows, cols: config.cols,
          })
          if (result) droppedSlice = { ...droppedSlice, ...result }
        }
        return droppedSlice
      }

      const piece = board[move.from]
      // Igui and jitto end where they began, so the cell at `to` holds the
      // mover itself. Reading that as the victim would demote a Lion into its
      // own hand and leave the board a piece short.
      const captured = move.to === move.from ? null : board[move.to]

      board[move.from] = null

      // An area move may have taken a piece on the square it stepped through,
      // which is a second capture and not the same one seen again: igui is a
      // capture at `via` with `to` back at the origin.
      if (move.via !== undefined && move.via !== move.to) {
        const passed = board[move.via]
        if (passed && passed.owner !== playerIndex) {
          board[move.via] = null
          const demoted = getDemotedType(passed.type)
          if (demoted !== null && demoted !== royalType) hands[playerIndex].push(demoted)
        }
      }

      if (captured) {
        const demoted = getDemotedType(captured.type)
        if (demoted !== null && demoted !== royalType) {
          hands[playerIndex].push(demoted)
        }
      }

      let newType = piece.type
      if (move.promote) {
        // A move may name which promotion it meant, for the variants that offer
        // more than one. Anything it names must be one this piece is actually
        // offered, or a hand-written move could promote a pawn into a king.
        const choices = getPromotionChoices(piece.type)
        const asked = typeof move.promote === 'string' ? move.promote : null
        const promoted = asked && choices.includes(asked) ? asked : choices[0]
        if (promoted) newType = promoted
      }
      // Kyoto Shogi has no promotion zone: "every time a piece makes a move it
      // alternately promotes and reverts". The flip is a property of having
      // moved, not of where the piece started or landed, so it is applied here
      // rather than offered as a choice.
      if (config.flipMap && config.flipMap[newType]) {
        newType = config.flipMap[newType]
      }

      // Sankaku Shogi's Soldier and Cavalry "mandatorily promote to General
      // upon performing any capture" - wherever it happens, so this is a
      // property of the move rather than of a zone.
      const tookSomething = !!captured || (move.via !== undefined && move.via !== move.to && slice.board[move.via] && slice.board[move.via].owner !== playerIndex)
      if (tookSomething && config.promoteOnCapture && config.promoteOnCapture[newType]) {
        newType = config.promoteOnCapture[newType]
      }

      board[move.to] = { type: newType, owner: playerIndex }

      if (config.captureRule === 'custodian') {
        applyCustodianCapture(board, move.to, playerIndex)
      }

      applyBurn(board, hands)

      let newSlice = { ...slice, board, hands }
      if (config.afterMove) {
        const result = config.afterMove({
          move, board, hands, piece, captured, playerIndex,
          topology, slice: newSlice, cellIndex, rowCol, rows: config.rows, cols: config.cols,
        })
        if (result) newSlice = { ...newSlice, ...result }
      }
      return newSlice
    },

    getLegalMoves(slice, full) {
      const playerIndex = full.__players.currentIndex
      const { generated, tested } = generateMoves(slice, playerIndex)
      if (!tested) return generated
      const royalsBefore = royalCells(slice.board, playerIndex)
      return generated.filter(m => isLegalMove(slice, m, playerIndex, royalsBefore))
    },

    // Which moves take something, for the search's quiescence: besides the
    // piece on the square moved to, one on the square an area move steps
    // through, and the neighbours a demon burns where it stops (a piece
    // promoting into a demon included). A burner moving onto an empty square
    // took nothing by the board's first reading, and the search never looked
    // at the reply that burned three pieces and won.
    isCapture(move, board) {
      if (!board || move.from === undefined || move.from === null) return false
      const mover = board[move.from]
      if (!mover) return false
      const enemy = (cell) => cell !== undefined && cell !== move.from && board[cell] && board[cell].owner !== mover.owner
      if (move.to !== move.from && enemy(move.to)) return true
      if (move.via !== undefined && move.via !== move.to && enemy(move.via)) return true
      const burner = config.burn && config.burn.type
      if (!burner) return false
      const type = move.promote ? (typeof move.promote === 'string' ? move.promote : getPromotedType(mover.type) || mover.type) : mover.type
      if (type !== burner) return false
      const topo = topology || buildInternalTopology()
      for (const offset of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
        const cell = topo.leapTargets(move.to, [offset])[0]
        if (cell === move.via) continue
        if (enemy(cell) && board[cell].type !== burner) return true
      }
      return false
    },

    checkWin(slice, full) {
      const playerIndex = full.__players.currentIndex
      const eliminated = full.__players.eliminated || []
      const isMultiplayer = config.playerCount > 2

      if (config.winCondition === 'reduced-to-one') {
        const counts = Array.from({ length: config.playerCount }, () => 0)
        for (const cell of slice.board) if (cell) counts[cell.owner]++
        if (isMultiplayer) {
          for (let opp = 0; opp < config.playerCount; opp++) {
            if (opp === playerIndex || eliminated.includes(opp)) continue
            if (counts[opp] <= 1) return { eliminate: opp }
          }
          return null
        }
        const opponent = 1 - playerIndex
        if (counts[opponent] <= 1) return playerIndex
        if (counts[playerIndex] <= 1) return opponent
        return null
      }

      if (typeof config.winCondition === 'function') {
        const result = config.winCondition(slice, {
          currentPlayer: playerIndex, config, rows: config.rows, cols: config.cols,
        })
        if (result !== null && result !== undefined) return result
      }

      if (isRoyalless()) return null

      if (isMultiplayer) {
        for (let opp = 0; opp < config.playerCount; opp++) {
          if (opp === playerIndex || eliminated.includes(opp)) continue
          if (findKing(slice.board, opp) === -1) return { eliminate: opp }
        }
        // The seat due next with no legal move is out, mated or not: Shogi
        // has no stalemate, and "a player with no legal move loses". Four
        // Player Shogi lets the mating player take the King on its next
        // turn; until then the mated seat has nothing it may play, and the
        // game had stopped there.
        const next = nextSeatAfter ? nextSeatAfter({ ...full.__players, eliminated }) : null
        if (next !== null && next !== undefined && next !== playerIndex && !eliminated.includes(next) &&
            !hasLegalMove(slice, next)) return { eliminate: next }
        return null
      }

      const opponent = 1 - playerIndex
      if (findKing(slice.board, opponent) === -1) return playerIndex

      // `campmate: true`, Dobutsu Shogi's try: "Move your own Lion to the
      // opponent's last rank without it being on a square the opponent can
      // immediately capture it on. This wins the game."
      if (config.campmate) {
        const royal = findKing(slice.board, playerIndex)
        if (royal !== -1) {
          const [r, c] = rowCol(royal)
          if (isOnLastRank(r, c, playerIndex) && !isInCheck(slice.board, playerIndex)) return playerIndex
        }
      }

      // `bareKing: win`, Heian Shogi's rule as Shatranj's: capturing every
      // piece but the King wins, but "a bare King may secure a draw by also
      // baring the opponent's King on the immediately following move".
      // `playerIndex` has just moved; pieces in hand do not count, being
      // off the board.
      if (config.bareKing === 'win') {
        const army = seat => slice.board.flatMap((cell, pos) =>
          cell && cell.owner === seat && cell.type !== royalType ? [pos] : [])
        const moverArmy = army(playerIndex)
        const nextBare = army(opponent).length === 0
        if (!moverArmy.length) return nextBare ? 'draw' : opponent
        if (nextBare) {
          const last = moverArmy.length === 1 ? moverArmy[0] : null
          const reply = last === null ? [] : this.getLegalMoves(slice, { __players: { currentIndex: opponent } })
          if (!reply.some(m => m.to === last)) return playerIndex
        }
      }

      const repeated = config.repetition ? repetitionOutcome(slice) : null
      if (config.noCheck) return repeated

      // "A player with no legal move loses", in check or not: Shogi has no
      // stalemate, and Dobutsu's Lion can be boxed in without being attacked
      // (engine#244). Checking only a side in check left that game hanging.
      if (!hasLegalMove(slice, opponent)) return playerIndex

      return repeated
    },
  }

  // Every move `playerIndex` could make before any is tested for leaving its
  // royal piece attacked, and whether those must be tested at all.
  function generateMoves(slice, playerIndex) {
    const allMoves = []
    const viewBoard = buildViewBoard(slice.board, playerIndex)

    for (const i of playableCells(slice.board)) {
      const piece = slice.board[i]
      if (!piece || piece.owner !== playerIndex) continue
      const pieceMoves = generatePieceMoves(slice.board, i, piece, playerIndex, viewBoard)

      for (const m of pieceMoves) {
        const [fromRow, fromCol] = rowCol(m.from)
        const [toRow, toCol] = rowCol(m.to)
        const canPromote = isInPromotionZone(toRow, toCol, playerIndex) || isInPromotionZone(fromRow, fromCol, playerIndex)
        const choices = getPromotionChoices(piece.type)

        if (canPromote && choices.length) {
          // One move per target a piece may become. Mortal Shogi's pawn
          // "promotes to Knight, Lance, Silver General, or Gold General", and
          // offering only the first would quietly make three of those
          // unreachable. A single-target promotion keeps `promote: true` so
          // nothing that reads existing moves has to change.
          if (choices.length === 1) allMoves.push({ ...m, promote: true })
          else for (const target of choices) allMoves.push({ ...m, promote: target })
          const advVec = advancementFor(playerIndex)
          const isVertical = advVec[0] !== 0
          const lastRank = isVertical ? (advVec[0] === -1 ? 0 : config.rows - 1) : (advVec[1] === -1 ? 0 : config.cols - 1)
          const secondRank = isVertical ? (advVec[0] === -1 ? 1 : config.rows - 2) : (advVec[1] === -1 ? 1 : config.cols - 2)
          const coordVal = isVertical ? toRow : toCol
          const mustPromote = (piece.type === 'pawn' || piece.type === 'lance') && coordVal === lastRank
          const mustPromoteKnight = piece.type === 'knight' &&
            (advVec[0] === -1 || advVec[1] === -1 ? coordVal <= secondRank : coordVal >= secondRank)
          if (!mustPromote && !mustPromoteKnight) {
            allMoves.push(m)
          }
        } else {
          allMoves.push(m)
        }
      }
    }

    if (config.drops !== false) {
      const drops = generateDropMoves(slice.board, slice.hands[playerIndex], playerIndex)
      allMoves.push(...drops)
    }

    const generated = config.moveFilter
      ? config.moveFilter(allMoves, slice, { currentPlayer: playerIndex, config })
      : allMoves

    // With no royal piece there is no check to legalise against, so the
    // generated list is already the legal list. Nor is there where the game
    // is won by taking the royal rather than by mate - Sankaku Shogi "is won
    // by capturing the opponent Emperor" - and leaving it en prise is a
    // legal, losing move (`noCheck`).
    return { generated, tested: !(isRoyalless() || config.noCheck) }
  }

  // Whether a move leaves `playerIndex`'s royal piece safe (and, where the
  // variant says so, is not a pawn drop that mates).
  //
  // `royalsBefore` is where `playerIndex`'s royals stand before the move. A
  // move changes only the cells it touches, so the royals after it are those
  // still standing plus the one it lands, where it lands one: worked out once
  // for a whole move list rather than by searching the board for every move.
  function isLegalMove(slice, m, playerIndex, royalsBefore = royalCells(slice.board, playerIndex)) {
    const testBoard = cloneBoard(slice.board)
    if (m.action === 'drop') {
      testBoard[m.to] = { type: m.type, owner: playerIndex }
    } else {
      const mover = testBoard[m.from]
      testBoard[m.from] = null
      // The piece an area move takes on the way is gone in the position
      // this is judging. Leaving it standing would test a board applyMove
      // never produces: a Lion's second capture would not count towards
      // getting out of check, and a piece it removed would still seem to
      // give it.
      if (m.via !== undefined && m.via !== m.to) testBoard[m.via] = null
      testBoard[m.to] = mover
      if (m.promote) {
        const target = typeof m.promote === 'string' ? m.promote : getPromotedType(mover.type)
        if (target) testBoard[m.to] = { ...testBoard[m.to], type: target }
      }
    }
    const isOwnRoyal = (cell) => testBoard[cell] && testBoard[cell].owner === playerIndex && royals.has(testBoard[cell].type)
    const royalsAfter = royalsBefore.filter(isOwnRoyal)
    if (isOwnRoyal(m.to) && !royalsAfter.includes(m.to)) royalsAfter.push(m.to)
    if (isInCheck(testBoard, playerIndex, royalsAfter)) return false
    if (config.dropCheckmateLimit && config.playerCount <= 2 && m.action === 'drop' && m.type === 'pawn') {
      const opponent = 1 - playerIndex
      if (isInCheck(testBoard, opponent)) {
        const testSlice = { ...slice, board: testBoard }
        const oppFull = { __players: { currentIndex: opponent } }
        const oppMoves = plugin.getLegalMoves(testSlice, oppFull)
        if (oppMoves.length === 0) return false
      }
    }
    return true
  }

  // Whether `playerIndex` has a legal move: the first one found will do.
  function hasLegalMove(slice, playerIndex) {
    const { generated, tested } = generateMoves(slice, playerIndex)
    if (!tested) return generated.length > 0
    const royalsBefore = royalCells(slice.board, playerIndex)
    return generated.some(m => isLegalMove(slice, m, playerIndex, royalsBefore))
  }

  function buildDefaultBoard() {
    return new Array(config.rows * config.cols).fill(null)
  }

  // The starting position comes from the variant's frontmatter in
  // moddable-rules, the same string the published board diagram is drawn from.
  // A "+" prefix marks a promoted piece. The plugin models promotion as a
  // distinct piece type rather than a flag, so the marker is resolved to the
  // promoted type: a piece carrying only a flag would be moved as though it
  // were unpromoted.
  function parseSetup(setup) {
    if (Array.isArray(setup)) return setup
    if (!setup || !topology || !topology.parsePosition) {
      return new Array(config.rows * config.cols).fill(null)
    }

    // Strip the promotion markers so the notation is plain enough for
    // parsePosition, and find the cells they applied to with core's reader.
    // Counting characters here put the marker on the wrong piece whenever a
    // symbol was bracketed, and the serialiser once wrote a promoted pawn as
    // `[+P]`, so a bracketed marker counts too (engine#202).
    const board = topology.parsePosition(setup.replace(/\+/g, ''), VOCABULARY)

    // Only a FEN has a reading order. A topology whose setup names its cells -
    // hex writes "-5,5:L,-4,5:N" - has no `+` markers either.
    if (!setup.includes('+') || !Array.isArray(board)) return board

    const cols = topology.cols || config.cols
    for (const cell of readPosition(setup).cells) {
      if (!cell.promoted && !cell.symbol.startsWith('+')) continue
      const i = cell.row * cols + cell.col
      const promotedType = board[i] && getPromotedType(board[i].type)
      if (promotedType) board[i] = { ...board[i], type: promotedType }
    }
    return board
  }

  // `repetition`, the rule a variant states for a position seen again:
  //
  //     repetition: { count: 4, result: draw, perpetualCheck: loss }  # sennichite
  //     repetition: { count: 3, result: loss }                         # Tori Shogi
  //
  // A position is the board, both hands and the side to move. `result: loss`
  // is a loss for the side whose move made the repetition. `perpetualCheck:
  // loss` makes it a loss for a side that gave check with every move since
  // the first of the counted occurrences.
  function positionKey(board, hands, toMove) {
    const cells = board.map(c => (c ? `${c.owner}${c.type}` : '')).join(',')
    const inHand = hands.map(h => [...h].sort().join('.')).join('/')
    return `${cells}|${inHand}|${toMove}`
  }

  function repetitionOutcome(slice) {
    const seen = slice._positions || []
    if (seen.length < 2) return null
    const last = seen[seen.length - 1]
    const at = []
    seen.forEach((p, i) => { if (p.key === last.key) at.push(i) })
    const { count = 4, result = 'draw', perpetualCheck = null, attacker = null, bothAttacked = null } = config.repetition
    if (at.length < count) return null
    const since = seen.slice(at[at.length - count] + 1)
    if (perpetualCheck === 'loss') {
      for (const side of [0, 1]) {
        const own = since.filter(p => p.mover === side)
        if (own.length && own.every(p => p.check)) return 1 - side
      }
    }
    // `attacker: loss`, the Japanese Chu Shogi Association's rule: "in case
    // one side attacked pieces (no matter how futile) with any of his moves
    // since the previous occurrence, and the other doesn't, the attacker must
    // change his move or lose" (Chess Variant Pages); "the attacking side must
    // deviate" (Wikipedia, Chu, Dai and Tenjiku shogi). A move attacks when the
    // piece it moved then attacks an enemy piece.
    if (attacker === 'loss') {
      const attacked = [0, 1].filter(side => since.some(p => p.mover === side && p.attack))
      if (attacked.length === 1) return 1 - attacked[0]
      // Both sides attacked: "Otherwise, the side whose move caused the
      // repetition loses" (Chu's prose); "In all other cases ... the side
      // playing the move that brought it on the board will lose" (Chess
      // Variant Pages). Wikipedia has it a draw; recorded as disputed.
      if (attacked.length === 2 && bothAttacked === 'loss') return 1 - last.mover
    }
    return result === 'loss' ? 1 - last.mover : 'draw'
  }

  // Whether the piece a move put down attacks an enemy piece where it stands.
  function movedPieceAttacks(board, move, mover) {
    const at = move && move.to
    const piece = at === undefined || at === null ? null : board[at]
    if (!piece || piece.owner !== mover) return false
    for (const i of playableCells(board)) {
      if (!board[i] || board[i].owner === mover) continue
      if (canAttack(board, at, i, piece, mover)) return true
    }
    return false
  }

  if (config.repetition) {
    const play = plugin.applyMove
    plugin.applyMove = function applyMoveRecordingPosition(move, slice, full) {
      const next = play.call(this, move, slice, full)
      const mover = full.__players.currentIndex
      const toMove = 1 - mover
      const entry = { key: positionKey(next.board, next.hands, toMove), mover, check: isInCheck(next.board, toMove) }
      if (config.repetition.attacker) entry.attack = movedPieceAttacks(next.board, move, mover)
      return { ...next, _positions: [...(slice._positions || []), entry] }
    }
  }

  return plugin
}

createShogiPlugin.configKeys = CONFIG_KEYS
createShogiPlugin.interaction = 'drop'
