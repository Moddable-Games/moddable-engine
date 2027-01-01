import { warnUnknownConfigKeys } from '../../../core/index.js'
import { scoreGame } from './scoring.js'
import { createGoPlayoutPolicy, createGoExpansionPolicy, createGoCandidateMoves } from './playout-policy.js'
// Every config key this plugin reads. Exported so the corpus guard and the
// authoring docs share one source of truth, and kept separate from `defaults`,
// which only lists the keys that carry a default value.
export const CONFIG_KEYS = new Set([
  'allowPass', 'autoScore', 'boardSize', 'captures', 'cols', 'evaluate',
  'announce', 'handicap', 'koRule', 'komi', 'playerColours', 'positionBonus', 'prisoners', 'rows',
  'scoring', 'setup', 'suicideAllowed', 'superko', 'turnLogic', 'winCondition',
])


// b and w match the vocabulary the go hub declares in moddable-rules, so the
// symbol a stone serialises to is the one the piece set resolves. cellStrings
// maps owner index to the raw string the plugin stores on the board, so the
// topology can round-trip string cells through FEN - and so a `setup` written
// as a FEN parses straight into the board the plugin keeps.
const VOCABULARY = {
  stone: { symbols: { 0: 'b', 1: 'w' }, cellStrings: ['black', 'white'] },
}

export function createGoPlugin(variantConfig = {}, context = {}) {
  const { definition } = context

  const defaults = {
    komi: 6.5,
    scoring: 'territory',
    suicideAllowed: false,
    superko: false,
    captures: true,
    allowPass: true,
  }

  const config = { ...defaults, ...variantConfig }

  warnUnknownConfigKeys('go', variantConfig, CONFIG_KEYS)

  const playerColours = config.playerColours || ['black', 'white']

  // A seat is not a side. Pair play seats four people and gives them two
  // colours, partners alternating, so "the other seat's colour" is wrong twice
  // over: with four seats `1 - index` runs off the end of the list, and the
  // seat opposite you is your partner half the time.
  //
  // The board already stores a stone as its colour rather than as whose turn
  // placed it, so the side is the colour and the only thing that had to change
  // is asking which colour is not mine.
  const sides = [...new Set(playerColours)]
  function opponentColourOf(colour) {
    return sides.find(c => c !== colour) || sides[0]
  }

  const hooks = {
    init: defaultInit,
    validateMove: defaultValidateMove,
    applyMove: defaultApplyMove,
    getLegalMoves: defaultGetLegalMoves,
    checkWin: defaultCheckWin,
    moveFilter: passthrough,
    captureEffect: defaultCaptureEffect,
    continueTurn: () => false,
    turnAdvancement: null,
    beforeMove: noop,
    afterMove: noop,
    ...variantConfig.hooks,
  }

  let topology = null

  // Go was the one family that could not open from a position. `setup` was in
  // CONFIG_KEYS and read nowhere, so every variant started from an empty board
  // however its frontmatter opened, and Sunjang Baduk's sixteen pre-placed
  // stones and Tibetan Go's twelve were declared and discarded (engine#162).
  //
  // The stones are written as an ordinary position string and parsed by the
  // topology, the same path every other family uses, which is why the plugin
  // needs no notion of what a handicap or an opening pattern is.
  function openingBoard(pluginConfig, boardSize) {
    const empty = new Array(boardSize).fill(null)
    const setup = pluginConfig.setup || config.setup
    if (!setup || !topology || !topology.parsePosition) return empty

    const cells = topology.parsePosition(setup, VOCABULARY)
    // A shorter position leaves the rest of the board empty rather than
    // shrinking it: the board's size is the topology's business, not the FEN's.
    for (let i = 0; i < Math.min(cells.length, boardSize); i++) {
      if (cells[i]) empty[i] = cells[i]
    }
    return empty
  }

  function defaultInit(pluginConfig, { request }) {
    topology = request('core.topology')
    let boardSize
    if (topology) {
      boardSize = topology.size
    } else {
      const dim = pluginConfig.size || 19
      boardSize = dim * dim
    }
    const cols = topology && topology.cols
      ? topology.cols
      : (pluginConfig.cols || pluginConfig.size || Math.round(Math.sqrt(boardSize)))
    const rows = topology && topology.rows
      ? topology.rows
      : (pluginConfig.rows || Math.round(boardSize / cols))

    return {
      board: openingBoard(pluginConfig, boardSize),
      passes: 0,
      ko: null,
      captures: { 0: 0, 1: 0 },
      komi: config.komi,
      scoring: config.scoring,
      previousStates: config.superko ? [] : null,
      rows,
      cols,
      lastPlaced: null,
      lastCaptureBy: null,
      deadStones: [],
      playerColours,
    }
  }

  function defaultValidateMove(move, slice, full) {
    if (move.action === 'pass') return config.allowPass !== false
    if (move.action === 'resign') return true

    const coord = move.coord
    if (coord < 0 || coord >= slice.board.length) return false
    if (slice.board[coord] !== null) return false
    if (Array.isArray(slice.ko) ? slice.ko.includes(coord) : coord === slice.ko) return false

    if (!config.suicideAllowed) {
      if (wouldBeSuicide(coord, slice, full)) return false
    }

    if (config.superko && slice.previousStates && violatesSuperko(coord, slice, full)) {
      return false
    }

    return true
  }

  function violatesSuperko(coord, slice, full) {
    const { board } = simulatePlacement(coord, slice, full)
    return slice.previousStates.includes(boardKey(board))
  }

  // The same question asked against a set built once, rather than a linear scan
  // of the history for every candidate on the board. The history grows as the
  // game goes on, so the old shape was cells times history, per move
  // generation.
  function violatesSuperkoIn(previous, board) {
    return previous.has(boardKey(board))
  }

  function simulatePlacement(coord, slice, full) {
    const board = [...slice.board]
    const playerIndex = full && full.__players ? full.__players.currentIndex : 0
    const currentColour = playerColours[playerIndex]
    const opponentColour = opponentColourOf(playerColours[playerIndex])
    board[coord] = currentColour
    const captured = config.captures === false
      ? []
      : hooks.captureEffect(coord, board, opponentColour, slice)
    return { board, captured, playerIndex }
  }

  function defaultApplyMove(move, slice, full) {
    const result = hooks.beforeMove(move, slice, full)
    if (result !== undefined) slice = result

    if (move.action === 'pass') {
      return { ...slice, passes: slice.passes + 1, ko: null }
    }

    if (move.action === 'resign') {
      return slice
    }

    const board = [...slice.board]
    const playerIndex = full.__players.currentIndex
    const currentColour = playerColours[playerIndex]
    const opponentColour = opponentColourOf(playerColours[playerIndex])

    board[move.coord] = currentColour

    const captured = config.captures === false
      ? []
      : hooks.captureEffect(move.coord, board, opponentColour, slice)
    const captureCount = captured.length
    const captures = { ...slice.captures }
    captures[playerIndex] = (captures[playerIndex] || 0) + captureCount

    const ko = determineKo(captured, move.coord, board)

    let previousStates = slice.previousStates
    if (config.superko && previousStates) {
      previousStates = [...previousStates, boardKey(slice.board)]
    }

    const newSlice = {
      ...slice,
      board,
      passes: 0,
      ko,
      captures,
      previousStates,
      lastPlaced: move.coord,
      lastCaptureBy: captureCount > 0 ? playerIndex : null,
    }

    // "When a capture occurs, the referee announces that a player has captured
    // the following stones, and points out exactly which stones were captured
    // to both players." Both, so the announcement is addressed to everyone -
    // it is the one thing a phantom player learns for certain about the board.
    if (knowledgeOf && captureCount > 0 && config.announce !== false) {
      newSlice.announcements = announce(slice, {
        kind: 'capture',
        by: playerIndex,
        stones: [...captured],
        seats: 'all',
      })
    }

    hooks.afterMove(move, newSlice, full)
    return newSlice
  }

  function defaultCaptureEffect(coord, board, opponentColour, slice) {
    const captured = []
    const neighbours = topology ? topology.neighbours(coord) : gridNeighbours(coord, slice)

    for (const n of neighbours) {
      if (board[n] === opponentColour) {
        if (!hasLiberties(n, board, slice)) {
          const { group } = getGroupCells(n, board, slice)
          for (const s of group) {
            board[s] = null
            captured.push(s)
          }
        }
      }
    }
    return captured
  }

  function defaultGetLegalMoves(slice, full) {
    const moves = config.allowPass === false ? [] : [{ action: 'pass' }]

    const previous = (config.superko && slice.previousStates)
      ? new Set(slice.previousStates)
      : null
    const annotates = config.captures !== false

    for (let i = 0; i < slice.board.length; i++) {
      if (slice.board[i] !== null || i === slice.ko) continue
      if (!config.suicideAllowed && wouldBeSuicide(i, slice, full)) continue

      // One simulation per candidate. The superko test and the capture
      // annotation both need to know what the board would look like after this
      // stone, and each used to work it out for itself, so every playable point
      // was simulated twice on the way to being offered once.
      const sim = (previous || annotates) ? simulatePlacement(i, slice, full) : null

      if (previous && violatesSuperkoIn(previous, sim.board)) continue

      if (!annotates || sim.captured.length === 0) moves.push({ coord: i })
      else moves.push({ coord: i, wouldCapture: true, captures: sim.captured })
    }

    return hooks.moveFilter(moves, slice, full)
  }

  function annotateMove(coord, slice, full) {
    if (config.captures === false) return { coord }
    const { captured } = simulatePlacement(coord, slice, full)
    if (captured.length === 0) return { coord }
    return { coord, wouldCapture: true, captures: captured }
  }

  function defaultCheckWin(slice, full) {
    if (typeof config.winCondition === 'function') {
      const outcome = config.winCondition(slice, {
        currentPlayer: full && full.__players ? full.__players.currentIndex : 0,
      })
      if (outcome !== null && outcome !== undefined) return outcome
    }

    // Without passing, a full board leaves the player to move with nothing to
    // do, so the game is drawn (Capture Go, the Gomoku family). Their wins (a
    // capture, a line) are shared rules, read before this.
    if (config.allowPass === false && Array.isArray(slice.board) && slice.board.every(cell => cell !== null)) return 'draw'

    if (config.allowPass !== false && slice.passes >= 2) {
      if (config.autoScore === true) return score(slice).winner
      return 'scoring'
    }

    return null
  }

  function score(slice, opts = {}) {
    return scoreGame(slice, {
      getNeighbours: (pos) => neighboursOf(pos, slice),
      method: opts.method || config.scoring || slice.scoring,
      prisoners: config.prisoners,
      positionBonus: config.positionBonus,
      cols: topology ? topology.cols : (config.cols || slice.cols),
      rows: topology ? topology.rows : (config.rows || slice.rows),
      komi: opts.komi !== undefined ? opts.komi : (slice.komi !== undefined ? slice.komi : config.komi),
      deadStones: opts.deadStones || slice.deadStones || [],
      captures: slice.captures,
    })
  }

  function neighboursOf(pos, slice) {
    return topology ? topology.neighbours(pos) : gridNeighbours(pos, slice)
  }

  function passthrough(moves) { return moves }
  function noop() {}

  function wouldBeSuicide(coord, slice, full) {
    const board = [...slice.board]
    const playerIndex = full.__players.currentIndex
    const currentColour = playerColours[playerIndex]
    const opponentColour = opponentColourOf(playerColours[playerIndex])

    board[coord] = currentColour

    const neighbours = topology ? topology.neighbours(coord) : gridNeighbours(coord, slice)
    for (const n of neighbours) {
      if (board[n] === opponentColour) {
        if (!hasLibertiesOnBoard(n, board, slice)) {
          return false
        }
      }
    }

    return !hasLibertiesOnBoard(coord, board, slice)
  }

  function hasLiberties(coord, board, slice) {
    return hasLibertiesOnBoard(coord, board, slice)
  }

  function hasLibertiesOnBoard(coord, board, slice) {
    const colour = board[coord]
    if (!colour) return true
    const visited = new Set()
    const stack = [coord]
    while (stack.length > 0) {
      const pos = stack.pop()
      if (visited.has(pos)) continue
      visited.add(pos)
      const neighbours = topology ? topology.neighbours(pos) : gridNeighbours(pos, slice)
      for (const n of neighbours) {
        if (board[n] === null) return true
        if (board[n] === colour && !visited.has(n)) stack.push(n)
      }
    }
    return false
  }

  function getGroupCells(coord, board, slice) {
    const colour = board[coord]
    if (!colour) return { group: new Set(), boundary: new Set() }

    if (topology && topology.getGroup) {
      return topology.getGroup(coord, c => board[c] === colour)
    }

    const group = new Set()
    const boundary = new Set()
    const stack = [coord]
    group.add(coord)
    while (stack.length > 0) {
      const pos = stack.pop()
      const neighbours = gridNeighbours(pos, slice)
      for (const n of neighbours) {
        if (group.has(n)) continue
        if (board[n] === colour) {
          group.add(n)
          stack.push(n)
        } else {
          boundary.add(n)
        }
      }
    }
    return { group, boundary }
  }

  function gridNeighbours(idx, slice) {
    if (topology && topology.neighbours) return topology.neighbours(idx)
    const cols = slice._cols || Math.round(Math.sqrt(slice.board.length))
    const rows = Math.round(slice.board.length / cols)
    const row = Math.floor(idx / cols)
    const col = idx % cols
    const n = []
    if (row > 0) n.push(idx - cols)
    if (row < rows - 1) n.push(idx + cols)
    if (col > 0) n.push(idx - 1)
    if (col < cols - 1) n.push(idx + 1)
    return n
  }

  // Which points the opponent may not answer on.
  //
  // The ordinary rule forbids one: recapturing the single stone just taken
  // would repeat the position. Tibetan Go forbids every point the opponent has
  // just cleared, which is a broader rule and a different one - it makes
  // snapback illegal and suicide useless as a ko threat, neither of which
  // follows from the ordinary rule.
  function determineKo(captured, playedCoord, board) {
    if (config.koRule === 'any-removed') return captured.length ? [...captured] : null
    if (captured.length !== 1) return null
    return captured[0]
  }

  // One character per point, for the superko history.
  //
  // This was `board.map(...).join('')`, which allocates an array of 361
  // one-character strings and throws it away, and it is called once per
  // candidate move per move generation. It was the single largest cost in a Go
  // search, at a quarter of the whole profile.
  function boardKey(board) {
    let key = ''
    for (let i = 0; i < board.length; i++) {
      const cell = board[i]
      key += cell === null ? '.' : cell[0]
    }
    return key
  }

  // Phantom Go: the players sit back to back and see only their own stones. A
  // referee keeps the master board, rules on legality without saying why, and
  // announces captures to both. engine#155.
  //
  // Unlike fog-of-war chess there is nothing to draw where an opponent's stone
  // stands: an empty point and a hidden stone are indistinguishable, which is
  // the game. So the projection nulls the point rather than marking it, and
  // there is no `hidden` list to leak a count from.
  //
  // What a seat sees is the shared `visibility` rule's to say (Phantom Go:
  // `sees: own`); the rule registry hands its answer to withVisibility, below.
  let knowledgeOf = null

  function projectForSeat(slice, seat) {
    if (!Array.isArray(slice.board)) return slice
    const known = knowledgeOf(slice, seat)
    const board = slice.board.map((cell, point) => (known.get(point) === 'known' ? cell : null))
    // The announcement log is the referee speaking. Each entry says who may
    // hear it, and a seat is handed only its own.
    const announcements = Array.isArray(slice.announcements)
      ? slice.announcements.filter(a => a.seats === 'all' || (Array.isArray(a.seats) && a.seats.includes(seat)))
      : slice.announcements
    // The point last played is the opponent's secret when it was his, and the
    // superko record is every earlier master board, stones and all (engine#224).
    const lastPlaced = slice.lastPlaced !== null && slice.lastPlaced !== undefined && known.get(slice.lastPlaced) === 'known'
      ? slice.lastPlaced : null
    return { ...slice, board, announcements, lastPlaced, previousStates: undefined }
  }

  // What a seat may try (engine#177). The legal list is worked out on the
  // master board, so it leaves out every point an opponent's hidden stone
  // fills, and annotates captures with the stones they would take: both name
  // what the seat cannot see. "A player places a stone on their own board. The
  // referee checks legality on the master board ... If illegal, the player
  // tries again." So a seat is offered every point empty on its own board, and
  // a try on a taken point is answered "Illegal move".
  function legalMovesForSeat(slice, seat) {
    const board = projectForSeat(slice, seat).board
    const moves = config.allowPass === false ? [] : [{ action: 'pass' }]
    for (let i = 0; i < board.length; i++) if (board[i] === null) moves.push({ coord: i })
    return moves
  }

  // Tries worth making before a pass: every point empty on the seat's own
  // board but its own eyes. A try on a hidden stone is refused at no cost,
  // and searched from a board without the opponent's stones a pass looks
  // safe: the AI passed with the board its own as far as it could see, while
  // a random mover's stones filled it, and lost most games (engine#282).
  const searchCandidates = createGoCandidateMoves()
  function probesForSeat(slice, seat) {
    const view = projectForSeat(slice, seat)
    const points = legalMovesForSeat(slice, seat).filter(m => m.action !== 'pass')
    return searchCandidates(view, seat, points)
  }

  // The legal move a try stands for, or null when the referee turns it down.
  function matchMove(tried, legal) {
    if (tried.action === 'pass') return legal.find(m => m.action === 'pass') || null
    return legal.find(m => m.coord === tried.coord) || null
  }

  // What a seat is told of a move (engine#224). A seat sees its own moves in
  // full. Of the opponent's it hears what the referee says: "The referee
  // announces passes to both players", and captures with the stones taken.
  // `seen: false` says the point played is not known, so nothing marks it.
  function describeMoveForSeat(move, prev, next, seat) {
    if (!move || move.pass || move.coord === undefined || move.coord === null) return null
    const mover = playerColours.indexOf(next?.board?.[move.coord])
    if (mover === seat || mover < 0) return null
    const before = Array.isArray(prev?.announcements) ? prev.announcements.length : 0
    const heard = (Array.isArray(next?.announcements) ? next.announcements.slice(before) : [])
      .filter(a => a.kind === 'capture' && (a.seats === 'all' || (Array.isArray(a.seats) && a.seats.includes(seat))))
    const stones = heard.flatMap(a => a.stones || [])
    return stones.length ? { seen: false, text: 'captures', cells: stones } : { seen: false, text: '?' }
  }

  // A Go board as the shared rules read it: each point with its stone, whose
  // seat is its colour's place in playerColours.
  function stonesOf(slice) {
    return slice.board.map((cell, point) => [point, cell === null ? null : { owner: playerColours.indexOf(cell) }])
  }

  function boardCols(slice) {
    return topology ? topology.cols : (config.cols || slice.cols || Math.round(Math.sqrt(slice.board.length)))
  }

  // What the referee says, appended to the slice rather than emitted, because
  // a player who reconnects mid-game has to be able to hear it again.
  function announce(slice, entry) {
    const log = Array.isArray(slice.announcements) ? slice.announcements : []
    return [...log, entry]
  }

  return {
    sliceName: 'go',
    // `applyMove` returns a new slice and does not touch the one it is handed,
    // so the search does not have to hand it a private copy. Proved rather than
    // asserted: `applymove-is-pure.test.js` plays every playable variant and
    // fails if any of them changes the slice it was given.
    pureApplyMove: true,
    pieceTypes: ['stone'],
    vocabulary: VOCABULARY,
    config,
    // Partners, where seats share a colour (pair play): [[0, 2], [1, 3]].
    // A side wins as one, so whoever measures a seat measures its side. The
    // search is not handed these: it already plays a colour, not a seat.
    teams: sides.length < playerColours.length
      ? sides.map(colour => playerColours.map((c, seat) => (c === colour ? seat : -1)).filter(seat => seat >= 0))
      : null,

    init(pluginConfig, capabilities) {
      return hooks.init(pluginConfig, capabilities)
    },

    validateMove(move, slice, full) {
      return hooks.validateMove(move, slice, full)
    },

    applyMove(move, slice, full) {
      return hooks.applyMove(move, slice, full)
    },

    getLegalMoves(slice, full) {
      return hooks.getLegalMoves(slice, full)
    },

    checkWin(slice, full) {
      return hooks.checkWin(slice, full)
    },

    score(slice, opts) {
      return score(slice, opts)
    },

    evaluate(slice, playerIndex) {
      if (typeof config.evaluate === 'function') return config.evaluate(slice, playerIndex)
      return null
    },

    markDead(slice, deadStones) {
      return { ...slice, deadStones }
    },

    // How the shared rules read a Go board: points are indices, and a stone
    // is its colour, whose seat is its place in playerColours.
    ruleDefaults: {
      visibility: { everyCell: (slice) => slice.board.map((cell, point) => point), cells: stonesOf },
      // A line runs along a row, a column or either diagonal, whether or not
      // the board draws its diagonals.
      'win.line': {
        axes: [[0, 1], [1, 0], [1, 1], [1, -1]],
        step: (point, [dr, dc], sign, slice) => {
          const cols = boardCols(slice), rows = slice.board.length / cols
          const r = Math.floor(point / cols) + dr * sign, c = point % cols + dc * sign
          return r >= 0 && r < rows && c >= 0 && c < cols ? r * cols + c : null
        },
        last: (slice) => slice.lastPlaced ?? null,
        cells: stonesOf,
      },
      'win.threshold': { counter: 'captures' },
      'win.no-pieces': { cells: stonesOf },
    },

    // Called by the rule registry when a variant switches on the shared
    // `visibility` rule. The seat methods are installed only then: the
    // registry reads projectForSeat's presence as "this slice holds a
    // secret", and ordinary Go holds none.
    withVisibility(knowledge) {
      knowledgeOf = knowledge
      return { projectForSeat, describeMoveForSeat, legalMovesForSeat, matchMove, probesForSeat }
    },
  }
}

// MCTS rollout and expansion policies for this family. sdk.js used to test
// `family === 'go'` for these, which left a new territorial game no way to
// bring its own.
createGoPlugin.searchPolicies = ({ random } = {}) => ({
  rolloutPolicy: createGoPlayoutPolicy(random),
  expansionPolicy: createGoExpansionPolicy(),
  candidateMoves: createGoCandidateMoves(),
})

createGoPlugin.configKeys = CONFIG_KEYS

// What a puzzle is in this game (engine#178). "A move that wins at once"
// barely exists here, so a puzzle is the one move that does best by a measure
// the game itself keeps, found and proved by scripts/generate-puzzles.mjs.
// `measure(before, after, mover)` compares the slice before a turn with the
// slice after it, from the mover's side.
createGoPlugin.puzzleObjective = {
  name: 'capture',
  theme: 'capture',
  label: 'capture the most stones',
  measure: (before, after, mover) => (after.captures?.[mover] || 0) - (before.captures?.[mover] || 0),
}
createGoPlugin.interaction = 'place'
createGoPlugin.mcts = true
