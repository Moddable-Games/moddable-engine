import { warnUnknownConfigKeys } from '../../../core/index.js'
// Every config key this plugin reads. Exported so the corpus guard and the
// authoring docs share one source of truth, and kept separate from `defaults`,
// which only lists the keys that carry a default value.
export const CONFIG_KEYS = new Set([
  'captureBackward', 'captureDirections', 'captureMethods', 'captureTiebreaks', 'chain', 'cols', 'directions', 'flyingKings', 'forcedCapture',
  'columns', 'kingMoveLimit', 'phalanx',
  'kingCapturePriority', 'kingLandsBehindCapture', 'kingNoReverse', 'kingVersusManDraws', 'loseOnSinglePiece', 'majorityPrefersKing',
  'manCapture', 'manMove',
  'maximalCapture', 'menCannotCaptureKings', 'piecesPerPlayer', 'playerCount',
  'promotion', 'promotionDuring', 'removeImmediately', 'rows', 'setup', 'turnLogic', 'winCondition',
])

export function createDraughtsPlugin(variantConfig = {}, context = {}) {
  const defaults = {
    rows: 8,
    cols: 8,
    piecesPerPlayer: 12,
    directions: 'diagonal',
    manCapture: 'forward',
    manMove: 'forward',
    kingMove: 'adjacent',
    kingCapture: 'adjacent',
    forcedCapture: true,
    maximalCapture: false,
    captureBackward: false,
    promotionDuring: false,
    flyingKings: false,
    kingLandsBehindCapture: false,
    removeImmediately: true,
    playerNames: null,
  }

  const config = { ...defaults, ...variantConfig }

  warnUnknownConfigKeys('draughts', variantConfig, CONFIG_KEYS)

  const hooks = {
    moveFilter: (moves) => moves,
    winCondition: null,
    ...config.hooks,
  }

  function winnerName(playerIndex) {
    return playerIndex
  }

  let topology = null

  const DEFAULT_VOCABULARY = {
    man: { symbols: { 0: 'w', 1: 'b' } },
    king: { symbols: { 0: 'W', 1: 'B' } },
  }

  const VOCABULARY = config.vocabulary || DEFAULT_VOCABULARY

  function cellIndex(row, col) {
    return row * config.cols + col
  }

  function rowCol(idx) {
    return [Math.floor(idx / config.cols), idx % config.cols]
  }

  function isPlayable(row, col) {
    if (config.directions !== 'diagonal') return true
    return (row + col) % 2 === 1
  }

  function forwardDirs(playerIndex) {
    const fwd = playerIndex === 0 ? -1 : 1
    if (config.directions === 'orthogonal') {
      return [[fwd, 0], [0, -1], [0, 1]]
    }
    // On a board with all eight directions, forward is the three that go
    // forward. Dameo's men move "one square forward - straight ahead or
    // diagonally forward. Never sideways, never backwards."
    if (config.directions === 'all') {
      return [[fwd, 0], [fwd, -1], [fwd, 1]]
    }
    return [[fwd, -1], [fwd, 1]]
  }

  function backwardDirs(playerIndex) {
    const bwd = playerIndex === 0 ? 1 : -1
    if (config.directions === 'orthogonal') return [[bwd, 0]]
    if (config.directions === 'all') return [[bwd, 0], [bwd, -1], [bwd, 1]]
    return [[bwd, -1], [bwd, 1]]
  }

  const ORTHOGONAL_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]
  const DIAGONAL_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]]

  // Frisian moves on the diagonals and captures on all eight, so the direction
  // a piece may travel and the direction it may take on are two questions. Every
  // other variant answers them the same way, which is why one table did.
  function dirSetFor(which) {
    if (which === 'orthogonal') return ORTHOGONAL_DIRS
    if (which === 'all') return [...ORTHOGONAL_DIRS, ...DIAGONAL_DIRS]
    return DIAGONAL_DIRS
  }

  function captureDirs() {
    return dirSetFor(config.captureDirections || config.directions)
  }

  function allDirs() {
    if (config.directions === 'orthogonal') return ORTHOGONAL_DIRS
    // An Alquerque board draws both, and which of them exist at a given point
    // is the topology's answer, not this table's.
    if (config.directions === 'all') return [...ORTHOGONAL_DIRS, ...DIAGONAL_DIRS]
    return DIAGONAL_DIRS
  }

  function inBounds(r, c) {
    return r >= 0 && r < config.rows && c >= 0 && c < config.cols
  }

  // Whether the board draws a line in this direction from this square.
  //
  // Every ordinary draughts board draws all four diagonals at every square, so
  // this is true everywhere and the plugin's own arithmetic was right by
  // accident. An Alquerque board draws its diagonals corner to corner and
  // midpoint to midpoint, which leaves half its points with four and half with
  // none, and a piece may only move along a line that is drawn (engine#161).
  //
  // The topology is what knows, because the topology is what the board is
  // drawn from - asking it is what keeps the played board and the drawn board
  // the same board.
  function directionAvailable(from, dr, dc) {
    if (!topology || !topology.step) return true
    return topology.step(from, [dr, dc]) !== null
  }

  function getMoveDirs(piece, playerIndex) {
    if (piece.type === 'king') {
      return allDirs()
    }
    const fwd = forwardDirs(playerIndex)
    if (config.manMove === 'all') return allDirs()
    return fwd
  }

  function getCaptureDirs(piece, playerIndex) {
    if (piece.type === 'king') {
      return captureDirs()
    }
    if (config.manCapture === 'all' || config.captureBackward) {
      return captureDirs()
    }
    return forwardDirs(playerIndex)
  }

  function getMoveRange(piece) {
    if (piece.type === 'king') {
      return config.flyingKings ? config.rows : 1
    }
    return 1
  }

  function getCaptureRange(piece) {
    if (piece.type === 'king') {
      return config.flyingKings ? config.rows : 1
    }
    return 1
  }

  // What a capture sequence is worth. Counting pieces is the ordinary answer and
  // the default; Frisian weighs them, and not linearly:
  //
  //   "A king is worth more than a man, but less than two men."
  //   1 king = 1.5 men, 2 kings = 3.5, 3 kings = 5.5, i.e. 2n - 0.5
  //
  // so two men and a king (3.5) beats three men (3).
  // Frisian's three-move king limit. "While a player still has at least one man,
  // the same king may not make more than three consecutive non-capturing moves."
  // The king is released by capturing, or by its owner moving anything else, and
  // a player down to kings alone is not restricted at all.
  //
  // The counter is kept per seat as the square the king now stands on and how
  // many quiet moves it has strung together, so it survives the king moving and
  // dies the moment another piece does.
  function applyKingMoveLimit(moves, slice, playerIndex) {
    const limit = config.kingMoveLimit
    if (!limit) return moves
    const streak = (slice._kingStreak || [])[playerIndex]
    if (!streak || streak.count < limit) return moves
    const hasMan = slice.board.some(p => p && p.owner === playerIndex && p.type === 'man')
    if (!hasMan) return moves
    return moves.filter(m => m.from !== streak.at)
  }

  function captureValue(board) {
    if (config.maximalCapture !== 'weighted') return (capture) => capture.captureCount
    return (capture) => {
      let kings = 0
      let men = 0
      for (const index of capture.captures || []) {
        const piece = board[index]
        if (piece && piece.type === 'king') kings++
        else men++
      }
      return men + (kings > 0 ? 2 * kings - 0.5 : 0)
    }
  }

  function findSimpleMoves(board, playerIndex) {
    const moves = []
    for (let i = 0; i < board.length; i++) {
      const piece = board[i]
      if (!piece || piece.owner !== playerIndex) continue
      const [r, c] = rowCol(i)
      const dirs = getMoveDirs(piece, playerIndex)
      const range = getMoveRange(piece)

      for (const [dr, dc] of dirs) {
        if (!directionAvailable(i, dr, dc)) continue
        for (let dist = 1; dist <= range; dist++) {
          const nr = r + dr * dist
          const nc = c + dc * dist
          if (!inBounds(nr, nc)) break
          const target = cellIndex(nr, nc)
          if (board[target] !== null) break
          moves.push({ from: i, to: target })
        }
      }
    }
    return moves
  }

  // Dameo's phalanx: "A straight unbroken line of men of the same colour may
  // slide one square forward along the axis it occupies, provided the square in
  // front of the head of the line is vacant." On the board that reads as the
  // rearmost man relocating to the empty square just beyond the head, which is
  // one piece moving and so needs nothing new from applyMove.
  //
  // Only the three forward axes: a line lying across the board has no forward
  // along itself to slide.
  function findPhalanxMoves(board, playerIndex) {
    if (!config.phalanx) return []
    const moves = []
    for (const [dr, dc] of forwardDirs(playerIndex)) {
      for (let i = 0; i < board.length; i++) {
        const piece = board[i]
        if (!piece || piece.owner !== playerIndex || piece.type !== 'man') continue
        const [r, c] = rowCol(i)

        // Only the rear of a run starts one, or the same line would be offered
        // once per man in it.
        const br = r - dr
        const bc = c - dc
        if (inBounds(br, bc)) {
          const behind = board[cellIndex(br, bc)]
          if (behind && behind.owner === playerIndex && behind.type === 'man') continue
        }

        let length = 0
        let hr = r
        let hc = c
        while (inBounds(hr, hc)) {
          const cell = board[cellIndex(hr, hc)]
          if (!cell || cell.owner !== playerIndex || cell.type !== 'man') break
          length++
          hr += dr
          hc += dc
        }

        // A run of one is an ordinary move and is generated as one.
        if (length < 2) continue
        if (!inBounds(hr, hc)) continue
        if (board[cellIndex(hr, hc)]) continue
        moves.push({ from: i, to: cellIndex(hr, hc), phalanx: true })
      }
    }
    return moves
  }

  function findCaptures(board, playerIndex, fromPos = null) {
    const allCaptures = []
    const positions = fromPos !== null ? [fromPos] : getAllPositions(board, playerIndex)

    for (const pos of positions) {
      const piece = board[pos]
      if (!piece || piece.owner !== playerIndex) continue
      const chains = findCaptureChains(board, pos, piece, playerIndex, [])
      for (const chain of chains) {
        allCaptures.push({
          from: pos,
          to: chain.landing,
          captures: chain.captured,
          path: chain.path,
          captureCount: chain.captured.length,
        })
      }
    }
    return allCaptures
  }

  // `lastDir` is the direction of the capture just made, for
  // `kingNoReverse`: Turkish draughts, "During a multi-capture sequence, a
  // King cannot turn 180 degrees between two consecutive captures."
  function findCaptureChains(board, pos, piece, playerIndex, alreadyCaptured, lastDir = null) {
    const [r, c] = rowCol(pos)
    const dirs = getCaptureDirs(piece, playerIndex)
    const scanRange = piece.type === 'king' && config.flyingKings ? config.rows : 2
    const chains = []

    for (const [dr, dc] of dirs) {
      if (!directionAvailable(pos, dr, dc)) continue
      if (config.kingNoReverse && piece.type === 'king' && lastDir && dr === -lastDir[0] && dc === -lastDir[1]) continue
      let enemyPos = null

      for (let dist = 1; dist <= scanRange; dist++) {
        const mr = r + dr * dist
        const mc = c + dc * dist
        if (!inBounds(mr, mc)) break
        const midIdx = cellIndex(mr, mc)
        const midPiece = board[midIdx]

        if (enemyPos === null) {
          if (midPiece === null) continue
          if (midPiece.owner === playerIndex) break
          if (alreadyCaptured.includes(midIdx)) break
          enemyPos = midIdx
        } else {
          if (midPiece !== null) break

          const landingIdx = midIdx
          const newCaptured = [...alreadyCaptured, enemyPos]
          const tempBoard = [...board]
          tempBoard[pos] = null
          // `removeImmediately: false` means a captured piece stays on the
          // board until the whole chain ends, so it blocks the rest of the
          // chain - a flying king may not pass back over a piece it has
          // already taken. International draughts declares it and nothing read
          // it: the square was emptied here, so the `alreadyCaptured` guard
          // below could never fire, because the piece it was looking for was
          // gone. The declaration was inert and every variant played as if it
          // were true.
          if (config.removeImmediately !== false) tempBoard[enemyPos] = null
          tempBoard[landingIdx] = piece

          let promoted = piece
          if (config.promotionDuring && piece.type === 'man') {
            const [lr] = rowCol(landingIdx)
            if (isPromotionRank(lr, playerIndex)) {
              promoted = { ...piece, type: 'king' }
            }
          }

          const deeper = findCaptureChains(tempBoard, landingIdx, promoted, playerIndex, newCaptured, [dr, dc])
          if (deeper.length === 0) {
            chains.push({ landing: landingIdx, captured: newCaptured, path: [landingIdx] })
          } else {
            for (const sub of deeper) {
              chains.push({
                landing: sub.landing,
                captured: sub.captured,
                path: [landingIdx, ...sub.path],
              })
            }
          }

          // A flying king normally chooses any empty square beyond the piece
          // it took. Thai draughts (Makhos) is the exception: Wikipedia's
          // Draughts article describes "Thai checkers, which has a king that
          // can only land on the vacant square immediately beyond a captured
          // piece". The king still FLIES to reach the capture - the
          // restriction is on where it comes to rest - so this cannot be
          // expressed by turning `flyingKings` off (engine#161).
          if (piece.type !== 'king' || !config.flyingKings || config.kingLandsBehindCapture) break
        }
      }
    }
    return chains
  }

  // Capture by approach and by withdrawal. Fanorona's pieces do not jump:
  // "Move a piece to an adjacent intersection such that an enemy piece occupies
  // the next intersection in the same direction of movement. That enemy piece
  // and all successive enemy pieces in an unbroken line beyond it are
  // captured", and withdrawal is the same taken from the intersection just
  // vacated, in the opposite direction.
  //
  //     captureMethods: [approach, withdrawal]     # default [jump]
  //     chain:
  //       optional: true           # the player may stop after any capture
  //       revisit: false           # nor land where the piece has already been
  //       repeatDirection: false   # nor go the way it just went
  //
  // A step that captures both ways is two moves, told apart by `method`. The
  // lines are the board's own: every step asks the topology, so a diagonal is
  // only followed where one is drawn.
  const captureMethods = config.captureMethods || ['jump']
  const stepCapture = captureMethods.includes('approach') || captureMethods.includes('withdrawal')
  const chainRules = { optional: false, revisit: true, repeatDirection: true, ...config.chain }

  function stepFrom(pos, dr, dc) {
    if (topology && topology.step) return topology.step(pos, [dr, dc])
    const [r, c] = rowCol(pos)
    return inBounds(r + dr, c + dc) ? cellIndex(r + dr, c + dc) : null
  }

  // The unbroken run of enemy pieces starting at `pos` and running on along
  // the direction.
  function enemyLine(board, pos, dr, dc, playerIndex) {
    const line = []
    let at = pos
    while (at !== null && board[at] && board[at].owner !== playerIndex) {
      line.push(at)
      at = stepFrom(at, dr, dc)
    }
    return line
  }

  function findStepCaptures(board, playerIndex, fromPos = null, chain = null) {
    const moves = []
    const positions = fromPos !== null ? [fromPos] : getAllPositions(board, playerIndex)
    for (const from of positions) {
      const piece = board[from]
      if (!piece || piece.owner !== playerIndex) continue
      for (const [dr, dc] of getCaptureDirs(piece, playerIndex)) {
        const to = stepFrom(from, dr, dc)
        if (to === null || board[to] !== null) continue
        if (chain && !chainRules.repeatDirection && chain.dir && chain.dir[0] === dr && chain.dir[1] === dc) continue
        if (chain && !chainRules.revisit && chain.visited.includes(to)) continue
        if (captureMethods.includes('approach')) {
          const ahead = stepFrom(to, dr, dc)
          const line = ahead === null ? [] : enemyLine(board, ahead, dr, dc, playerIndex)
          if (line.length) moves.push({ from, to, captures: line, captureCount: line.length, method: 'approach' })
        }
        if (captureMethods.includes('withdrawal')) {
          const behind = stepFrom(from, -dr, -dc)
          const line = behind === null ? [] : enemyLine(board, behind, -dr, -dc, playerIndex)
          if (line.length) moves.push({ from, to, captures: line, captureCount: line.length, method: 'withdrawal' })
        }
      }
    }
    return moves
  }

  // Every capture the side to move has, however this game captures.
  function capturesFor(board, playerIndex, fromPos = null, chain = null) {
    return stepCapture ? findStepCaptures(board, playerIndex, fromPos, chain) : findCaptures(board, playerIndex, fromPos)
  }

  // Ending a turn mid-chain, where the chain is optional.
  const STOP = { action: 'stop' }

  function getAllPositions(board, playerIndex) {
    const positions = []
    for (let i = 0; i < board.length; i++) {
      if (board[i] && board[i].owner === playerIndex) positions.push(i)
    }
    return positions
  }

  function isPromotionRank(row, playerIndex) {
    // Alquerque has no kings at all: "There are no kings in Alquerque", and a
    // man reaching the far row is just a man on the far row.
    if (config.promotion === false) return false
    return playerIndex === 0 ? row === 0 : row === config.rows - 1
  }

  function buildInitialBoard() {
    const board = new Array(config.rows * config.cols).fill(null)
    let placed = [0, 0]

    for (let r = 0; r < config.rows; r++) {
      for (let c = 0; c < config.cols; c++) {
        if (!isPlayable(r, c)) continue
        const idx = cellIndex(r, c)

        if (r >= config.rows - Math.ceil(config.piecesPerPlayer / (config.cols / 2)) && placed[1] < config.piecesPerPlayer) {
          board[idx] = { type: 'man', owner: 0 }
          placed[0]++
        } else if (r < Math.ceil(config.piecesPerPlayer / (config.cols / 2)) && placed[0] < config.piecesPerPlayer) {
          board[idx] = { type: 'man', owner: 1 }
          placed[1]++
        }
      }
    }

    return board
  }

  function buildSetupBoard() {
    const board = new Array(config.rows * config.cols).fill(null)
    const playableCols = Math.floor(config.cols / 2)
    const rowsNeeded = Math.ceil(config.piecesPerPlayer / playableCols)

    let count0 = 0
    for (let r = config.rows - 1; r >= config.rows - rowsNeeded && count0 < config.piecesPerPlayer; r--) {
      for (let c = 0; c < config.cols && count0 < config.piecesPerPlayer; c++) {
        if (!isPlayable(r, c)) continue
        board[cellIndex(r, c)] = { type: 'man', owner: 0 }
        count0++
      }
    }

    let count1 = 0
    for (let r = 0; r < rowsNeeded && count1 < config.piecesPerPlayer; r++) {
      for (let c = 0; c < config.cols && count1 < config.piecesPerPlayer; c++) {
        if (!isPlayable(r, c)) continue
        board[cellIndex(r, c)] = { type: 'man', owner: 1 }
        count1++
      }
    }

    return board
  }

  // The starting position is content, not code: it lives in the variant's
  // frontmatter in moddable-rules and is the same string the board diagram is
  // drawn from. Parsing it through topology.parsePosition means the played
  // board and the published diagram cannot drift apart. buildSetupBoard below
  // is retained only for callers that supply no setup at all.
  function boardFromSetup(setup) {
    if (!setup) return buildSetupBoard()
    if (Array.isArray(setup)) return setup
    if (topology && topology.parsePosition) {
      return topology.parsePosition(setup, VOCABULARY)
    }
    return buildSetupBoard()
  }

  function chainOf(slice) {
    return { visited: slice._chainVisited || [], dir: slice._chainDir || null }
  }

  function endChain(slice) {
    const { _chainVisited: _v, _chainDir: _d, ...rest } = slice
    return { ...rest, _chainActive: false, _chainFrom: null }
  }

  // Further ways a rulebook narrows captures that tie on count, applied in
  // the order declared. Italian: "the one capturing the most kings must be
  // chosen. If still tied, the one that captures a king first."
  //   mostKings     - the sequences taking the most kings
  //   earliestKing  - the sequences whose first king taken comes soonest
  function breakTie(captures, rule, board) {
    const kingsAt = (c) => (c.captures || []).map(pos => board[pos]?.type === 'king')
    const score = {
      mostKings: c => kingsAt(c).filter(Boolean).length,
      earliestKing: c => { const i = kingsAt(c).indexOf(true); return i < 0 ? -Infinity : -i },
    }[rule]
    if (!score) throw new Error(`draughts: unknown captureTiebreaks rule "${rule}"`)
    const best = Math.max(...captures.map(score))
    return captures.filter(c => score(c) === best)
  }

  function capturesAKing(move, board) {
    const captured = move.captures || move.captured || []
    return captured.some(pos => {
      const piece = board[pos]
      return piece && piece.type === 'king'
    })
  }

  return {
    sliceName: 'draughts',
    // `applyMove` returns a new slice and does not touch the one it is handed,
    // so the search does not have to hand it a private copy. Proved rather than
    // asserted: `applymove-is-pure.test.js` plays every playable variant and
    // fails if any of them changes the slice it was given.
    pureApplyMove: true,
    pieceTypes: ['man', 'king'],
    vocabulary: VOCABULARY,
    config,
    // The shared rules this game composes. A capture is compulsory unless the
    // variant says otherwise; the rule reads a capture's worth and tiebreaks
    // through the functions given here.
    rules: config.forcedCapture ? ['forced-capture'] : [],
    ruleDefaults: {
      'forced-capture': {
        maximalCapture: !!config.maximalCapture,
        captureValue: (capture, state) => captureValue(state.board)(capture),
        tiebreaks: [
          // "With equal captures, a king must capture" (majorityPrefersKing).
          ...(config.maximalCapture && config.majorityPrefersKing
            ? [(captures, state) => {
              const withKing = captures.filter(c => state.board[c.from]?.type === 'king')
              return withKing.length > 0 ? withKing : captures
            }]
            : []),
          ...(config.maximalCapture ? config.captureTiebreaks || [] : []).map(rule => (captures, state) => breakTie(captures, rule, state.board)),
        ],
        // Within a chain, the chain's own rules offer what may follow, an
        // optional stop included.
        appliesWhen: (state) => !state._chainActive,
      },
    },

    init(pluginConfig, { request }) {
      topology = request('core.topology')
      if (topology) {
        if (topology.rows) config.rows = topology.rows
        if (topology.cols) config.cols = topology.cols
      }
      const setup = pluginConfig.setup || config.setup || null
      return {
        board: boardFromSetup(setup),
        _cols: config.cols,
        _chainActive: false,
        _chainFrom: null,
      }
    },

    validateMove(move, slice, full) {
      const playerIndex = full.__players.currentIndex
      if (slice._chainActive) {
        if (move.action === 'stop') return chainRules.optional
        if (move.from !== slice._chainFrom) return false
        const captures = capturesFor(slice.board, playerIndex, move.from, chainOf(slice))
        return captures.some(c => c.to === move.to && (!move.method || c.method === move.method))
      }
      const legal = this.getLegalMoves(slice, full)
      return legal.some(m => m.from === move.from && m.to === move.to)
    },

    applyMove(move, slice, full) {
      const playerIndex = full.__players.currentIndex
      if (move.action === 'stop') return endChain(slice)
      const board = [...slice.board]

      const piece = board[move.from]
      board[move.from] = null

      // Bashni and Lasca take nothing off the board. A captured piece goes to
      // the bottom of the column that took it, and only the TOP piece of a
      // captured column is taken - what it was standing on stays where it is,
      // now commanded by whoever has been uncovered. So a capture never reduces
      // the pieces in play; it moves one from the top of one column to the
      // bottom of another, and may hand the rest to the other player.
      let carried = piece
      if (config.columns && move.captures && move.captures.length > 0) {
        const prisoners = [...(piece.under || [])]
        for (const cap of move.captures) {
          const column = board[cap]
          if (!column) continue
          prisoners.push({ type: column.type, owner: column.owner })
          const beneath = column.under || []
          board[cap] = beneath.length
            ? { type: beneath[0].type, owner: beneath[0].owner, under: beneath.slice(1) }
            : null
        }
        carried = { ...piece, under: prisoners }
      } else if (move.captures && move.captures.length > 0) {
        for (const cap of move.captures) {
          board[cap] = null
        }
      }

      let landingPiece = carried
      const [landingRow] = rowCol(move.to)
      if (piece.type === 'man' && isPromotionRank(landingRow, playerIndex)) {
        landingPiece = { ...carried, type: 'king' }
      }
      board[move.to] = landingPiece

      if (config.kingMoveLimit) {
        const streaks = (slice._kingStreak || [null, null]).slice()
        const quiet = !move.captures || move.captures.length === 0
        if (quiet && landingPiece.type === 'king') {
          const previous = streaks[playerIndex]
          streaks[playerIndex] = previous && previous.at === move.from
            ? { at: move.to, count: previous.count + 1 }
            : { at: move.to, count: 1 }
        } else {
          streaks[playerIndex] = null
        }
        slice = { ...slice, _kingStreak: streaks }
      }

      if (stepCapture) {
        if (!move.captures || move.captures.length === 0) return endChain({ ...slice, board })
        // The chain remembers where the piece has been and which way it went.
        const [fr, fc] = rowCol(move.from)
        const [tr, tc] = rowCol(move.to)
        const chain = {
          visited: [...(slice._chainActive ? slice._chainVisited || [] : [move.from]), move.to],
          dir: [tr - fr, tc - fc],
        }
        if (capturesFor(board, playerIndex, move.to, chain).length === 0) return endChain({ ...slice, board })
        return {
          state: { ...slice, board, _chainActive: true, _chainFrom: move.to, _chainVisited: chain.visited, _chainDir: chain.dir },
          continueTurn: true,
        }
      }

      const furtherCaptures = findCaptures(board, playerIndex, move.to)
      if (move.captures && move.captures.length > 0 && furtherCaptures.length > 0 && landingPiece.type === piece.type) {
        return {
          state: {
            ...slice,
            board,
            _chainActive: true,
            _chainFrom: move.to,
          },
          continueTurn: true,
        }
      }

      return {
        ...slice,
        board,
        _chainActive: false,
        _chainFrom: null,
      }
    },

    getLegalMoves(slice, full) {
      const playerIndex = full.__players.currentIndex

      if (slice._chainActive) {
        const more = capturesFor(slice.board, playerIndex, slice._chainFrom, chainOf(slice))
        return hooks.moveFilter(chainRules.optional ? [...more, STOP] : more, slice, full)
      }

      let captures = capturesFor(slice.board, playerIndex)

      // "Men cannot capture kings (only kings can capture kings)." The filter
      // once dropped every capture of a king, a king's included, so an Italian
      // king could never take one.
      if (config.menCannotCaptureKings) {
        captures = captures.filter(c => slice.board[c.from]?.type === 'king' || !capturesAKing(c, slice.board))
      }

      if (config.kingCapturePriority && captures.length > 0) {
        const kingCaptures = captures.filter(c => {
          const piece = slice.board[c.from]
          return piece && piece.type === 'king'
        })
        if (kingCaptures.length > 0) captures = kingCaptures
      }

      // Whether a capture must be played, and which, is the shared
      // `forced-capture` rule's, configured in ruleDefaults below.
      const simpleMoves = applyKingMoveLimit(findSimpleMoves(slice.board, playerIndex), slice, playerIndex)
      const phalanxMoves = findPhalanxMoves(slice.board, playerIndex)
      return hooks.moveFilter([...captures, ...simpleMoves, ...phalanxMoves], slice, full)
    },

    checkWin(slice, full) {
      const playerIndex = full.__players.currentIndex
      const opponent = 1 - playerIndex

      if (typeof hooks.winCondition === 'function') {
        const outcome = hooks.winCondition(slice, { currentPlayer: playerIndex, winnerName })
        if (outcome !== null && outcome !== undefined) return outcome
      }

      const opponentPieces = slice.board.filter(p => p && p.owner === opponent)
      if (opponentPieces.length === 0) {
        return winnerName(playerIndex)
      }

      if (config.loseOnSinglePiece && opponentPieces.length === 1) {
        return winnerName(playerIndex)
      }

      // Turkish draughts: "A King versus a single man results in a draw."
      if (config.kingVersusManDraws) {
        const left = slice.board.filter(Boolean)
        if (left.length === 2 && left[0].owner !== left[1].owner &&
            left.some(p => p.type === 'king') && left.some(p => p.type === 'man')) return 'draw'
      }

      const opponentMoves = capturesFor(slice.board, opponent)
      if (opponentMoves.length === 0) {
        const opponentSimple = findSimpleMoves(slice.board, opponent)
        if (opponentSimple.length === 0) {
          return winnerName(playerIndex)
        }
      }

      return null
    },
  }
}

createDraughtsPlugin.configKeys = CONFIG_KEYS
createDraughtsPlugin.interaction = 'chain'
