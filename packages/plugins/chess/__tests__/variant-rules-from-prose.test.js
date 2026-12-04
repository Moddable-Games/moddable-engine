import '../../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk, definitionFromResolved, getVariantConfig } from '../../../play/index.js'

// engine#213's second pass: each variant's prose against what it plays. Every
// case here quotes the rule from the variant's own file and checks the game
// does it.

function game(variant, position) {
  const resolved = resolveFromDisk('chess', variant)
  return createGameForFamily('chess', {
    variant, rngSeed: 1,
    definition: definitionFromResolved('chess', variant, resolved, getVariantConfig('chess', variant) || {}, position ? { position } : {}),
  })
}
// A White pawn on the second rank from the top (index `cols`) and what it may
// become on the corner square above it.
function promotionsOffered(variant, position, cols) {
  return game(variant, position).getLegalMoves()
    .filter(m => m.from === cols && m.to === 0)
    .map(m => m.promotion)
    .sort()
}

describe('promotion choices the prose names', () => {
  it.each([
    ['archchess', '4k5/P9/10/10/10/10/10/10/10/5K4', 10, ['queen']],
    ['los-alamos', '4k1/P5/6/6/6/5K', 6, ['knight', 'queen', 'rook']],
    ['diana', '4k1/P5/6/6/6/5K', 6, ['bishop', 'rook']],
  ])('%s', (variant, position, cols, expected) => {
    expect(promotionsOffered(variant, position, cols)).toEqual(expected)
  })

  it('mini-hexchess: "Rook, Bishop, or Knight"', () => {
    // A hex board: read what the game is handed rather than walk a pawn there.
    const def = definitionFromResolved('chess', 'mini-hexchess', resolveFromDisk('chess', 'mini-hexchess'), {})
    expect([...def.engine.plugins.chess.promotionChoices].sort()).toEqual(['bishop', 'knight', 'rook'])
  })
})

describe('Breakthrough: "Pawns may also MOVE one square diagonally forward"; first to the far rank wins', () => {
  it('moves straight or diagonally forward, one square', () => {
    const g = game('breakthrough')
    // 7 pawns on the front rank: 7 forward moves and 12 diagonal ones.
    expect(g.getLegalMoves().length).toBe(19)
  })

  it('a pawn reaching the far rank wins, and stays a pawn', () => {
    const g = game('breakthrough', '7/P6/7/7/7/6p/7')
    g.applyMove(g.getLegalMoves().find(m => m.from === 7 && m.to === 0))
    expect(g.getState().slice.board[0]).toMatchObject({ type: 'pawn', owner: 0 })
    expect(g.checkWin()).toBe(0)
  })
})

describe('Pawns Only: "First player to promote a pawn wins immediately"', () => {
  it('a pawn reaching the far rank wins', () => {
    const g = game('pawns-only', '4k3/P7/8/8/8/8/7p/4K3')
    g.applyMove(g.getLegalMoves().find(m => m.from === 8 && m.to === 0))
    expect(g.checkWin()).toBe(0)
  })
})

// Hex boards. Source: Wikipedia, Hexagonal chess (fetched 2026-12-03).
describe('Gliński: a pawn on a starting cell may advance two cells, and be taken en passant', () => {
  it('every unmoved pawn may double-step', () => {
    const g = game('glinski')
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    // Nine pawns, each with a single and a double step, except the centre
    // pawn: its two-cell advance lands on Black's centre pawn.
    expect(pawnMoves.length).toBe(17)
  })

  it('a double step past an enemy pawn can be taken en passant', () => {
    const g = game('glinski')
    for (const [from, to] of [['-4,5', '-4,4'], ['-2,-1', '-2,1'], ['-1,2', '-1,0']]) {
      g.applyMove(g.getLegalMoves().find(m => m.from === from && m.to === to))
    }
    expect(g.getLegalMoves().find(m => m.enPassant)).toMatchObject({ from: '-2,1', to: '-1,1', captured: '-1,0' })
  })

  it("search records the square a hex double step passed over, as the game's move does", () => {
    const g = game('glinski')
    const plugin = g.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
    const state = structuredClone(g.getState().slice)
    plugin.searchMakeMove(state, { from: '-2,-1', to: '-2,1' }, 1)
    expect(state.enPassantTarget).toBe('-2,0')
  })
})

describe('McCooey: "The f-file pawn may not make an initial double step. All other pawns may."', () => {
  it('six pawns double-step and the f-file pawn does not', () => {
    const g = game('mccooey')
    const fromCentre = g.getLegalMoves().filter(m => m.from === '0,1')
    expect(fromCentre).toEqual([{ from: '0,1', to: '0,0' }])
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    expect(pawnMoves.length).toBe(7 + 6)
  })

  it('"En passant applies"', () => {
    const g = game('mccooey')
    for (const [from, to] of [['-3,4', '-3,3'], ['-3,-1', '-3,0'], ['-1,2', '-1,0']]) {
      g.applyMove(g.getLegalMoves().find(m => m.from === from && m.to === to))
    }
    expect(g.getLegalMoves().some(m => m.enPassant && m.from === '0,-1')).toBe(true)
  })
})

describe('De Vasa and Brusky: an initial double step; Brusky: "En passant applies"', () => {
  // De Vasa's pawns have one forward cell; Brusky's two, forward left and
  // forward right, each with its own double step.
  it.each([['de-vasa', 9, 2], ['brusky', 10, 4]])('%s: every pawn may advance one or two cells', (variant, pawns, each) => {
    const g = game(variant)
    const pawnMoves = g.getLegalMoves().filter(m => g.getState().slice.board[m.from]?.type === 'pawn')
    expect(pawnMoves.length).toBe(pawns * each)
  })

  it('brusky: a double step past a pawn is taken en passant', () => {
    // Black's pawn double-steps from 0,1 over 0,2; White's on 1,3 captures
    // there along a Bishop line.
    const g = game('brusky', '1,3:P,0,1:p,-3,7:K,4,0:k')
    g.applyMove(g.getLegalMoves().find(m => m.from === '-3,7'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '0,1' && m.to === '0,3'))
    expect(g.getLegalMoves().filter(m => m.enPassant)).toEqual([
      { from: '1,3', to: '0,2', capture: true, enPassant: true, captured: '0,3' },
    ])
  })
})

// White's back rank emptied of everything but King and Rooks, then the
// castling moves as files: "K f-i R j-h". Files count from the board's own
// left edge, so Omega's wizard file is "a" here.
function castlingFromOpening(variant) {
  const g = game(variant)
  const cols = g.topology.cols
  const slice = structuredClone(g.getState().slice)
  const kingAt = slice.board.findIndex(p => p && p.type === 'king' && p.owner === 0)
  const row = Math.floor(kingAt / cols)
  for (let c = 0; c < cols; c++) {
    const p = slice.board[row * cols + c]
    if (p && p.owner === 0 && p.type !== 'king' && p.type !== 'rook') slice.board[row * cols + c] = null
  }
  g.loadState({ slice, players: { currentIndex: 0 } })
  const file = i => String.fromCharCode(97 + (i % cols))
  return g.getLegalMoves().filter(m => m.castle)
    .map(m => `K ${file(m.from)}-${file(m.to)} R ${file(m.rookFrom)}-${file(m.rookTo)}`).sort()
}

describe('castling as each variant describes it', () => {
  it.each([
    // "Castling moves the King three squares toward the Rook."
    ['capablanca', ['K f-c R a-d', 'K f-i R j-h']],
    // "King moves f1→c1; Rook moves a1→d1" and "f1→i1; Rook moves j1→h1".
    ['birds-chess', ['K f-c R a-d', 'K f-i R j-h']],
    // "King moves from e1 to b1. Rook moves from a1 to c1" and "e1 to i1. Rook j1 to h1".
    ['janus', ['K e-b R a-c', 'K e-i R j-h']],
    // "King f0→h0, Rook i0→g0" and "King f0→d0, Rook b0→e0", one file in.
    ['omega-chess', ['K g-e R c-f', 'K g-i R j-h']],
    // "Kingside castling: King moves from f1 to h1".
    ['shako', ['K f-d R a-e', 'K f-h R j-g']],
    // "the King moves two squares toward the Rook, and the Rook moves three".
    ['chancellor-chess', ['K e-c R a-d', 'K e-g R i-f']],
    ['standard', ['K e-c R a-d', 'K e-g R h-f']],
  ])('%s', (variant, expected) => {
    expect(castlingFromOpening(variant)).toEqual(expected)
  })

  it.each(['los-alamos-vierschach', 'mansindam', 'turkish-great-chess-ii', 'wildebeest'])(
    '%s: "No castling"', (variant) => {
      expect(castlingFromOpening(variant)).toEqual([])
    })
})

// Wikipedia (Hexagonal chess), De Vasa and Brusky: "the king slides two cells
// when castling short; three cells when castling long". White's King and
// Rooks alone on its back rank; a Black King and pawn so the game stands.
describe('hex castling: two cells short, three long', () => {
  it.each([
    ['de-vasa', '5,8:K,0,8:R,8,8:R,3,0:k,4,2:p', [
      { from: '5,8', to: '7,8', castle: true, rookFrom: '8,8', rookTo: '6,8' },
      { from: '5,8', to: '2,8', castle: true, rookFrom: '0,8', rookTo: '3,8' },
    ]],
    ['brusky', '-3,7:K,-7,7:R,1,7:R,0,0:k,0,1:p', [
      { from: '-3,7', to: '-1,7', castle: true, rookFrom: '1,7', rookTo: '-2,7' },
      { from: '-3,7', to: '-6,7', castle: true, rookFrom: '-7,7', rookTo: '-5,7' },
    ]],
  ])('%s', (variant, position, expected) => {
    const g = game(variant, position)
    expect(g.getLegalMoves().filter(m => m.castle)).toEqual(expected)
    g.applyMove(expected[0])
    const board = g.getState().slice.board
    expect([board[expected[0].to]?.type, board[expected[0].rookTo]?.type]).toEqual(['king', 'rook'])
  })

  it('a Rook that has moved may not castle', () => {
    const g = game('de-vasa', '5,8:K,0,8:R,8,8:R,3,0:k,4,2:p')
    g.applyMove(g.getLegalMoves().find(m => m.from === '8,8' && m.to === '7,8'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '4,2'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '7,8' && m.to === '8,8'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '4,3'))
    expect(g.getLegalMoves().filter(m => m.castle).map(m => m.to)).toEqual(['2,8'])
  })
})

// Shafran castles short or long with either Rook. Greenchess: "When castling
// short the king moves two fields and the rook moves three, when castling long
// it is the other way around"; Wikipedia: long, "the king moves next to the
// rook and the rook jumps over it". The King stands where the two back edges
// meet, three cells from each Rook.
describe('Shafran castling: short and long, either Rook', () => {
  it('offers all four from a clear back rank', () => {
    const g = game('shafran', '0,5:K,-4,5:R,4,1:R,0,-4:k,0,-3:p')
    const castles = g.getLegalMoves().filter(m => m.castle)
      .map(m => `${m.from}>${m.to} ${m.rookFrom}>${m.rookTo}`).sort()
    expect(castles).toEqual([
      '0,5>-2,5 -4,5>-1,5',
      '0,5>-3,5 -4,5>-2,5',
      '0,5>2,3 4,1>1,4',
      '0,5>3,2 4,1>2,3',
    ])
  })

  it('long castling puts the King beside the Rook and the Rook over it', () => {
    const g = game('shafran', '0,5:K,-4,5:R,4,1:R,0,-4:k,0,-3:p')
    g.applyMove(g.getLegalMoves().find(m => m.castle && m.to === '3,2'))
    const board = g.getState().slice.board
    expect([board['3,2']?.type, board['2,3']?.type, board['4,1']]).toEqual(['king', 'rook', null])
  })
})

// Wikipedia (Hexagonal chess), Shafran: "When a pawn makes a multi-step move,
// it is subject to being captured en passant"; its worked example: after
// 1...d5 (three cells from d8) "it can be captured en passant by either pawn",
// one of which can only reach d7 and the other d6. Jocly: "'En passant'
// captures apply for 2 or 3 steps first moves". So either cell crossed.
describe('Shafran: a three-cell advance is taken en passant on either cell crossed', () => {
  it('two White pawns, one on each crossed cell', () => {
    const g = game('shafran', '0,5:K,0,-4:k,-1,-2:p,0,-1:P,-2,1:P')
    g.applyMove(g.getLegalMoves().find(m => m.from === '0,5'))
    g.applyMove(g.getLegalMoves().find(m => m.from === '-1,-2' && m.to === '-1,1'))
    const ep = g.getLegalMoves().filter(m => m.enPassant).map(m => `${m.from}>${m.to}x${m.captured}`).sort()
    expect(ep).toEqual(['-2,1>-1,0x-1,1', '0,-1>-1,-1x-1,1'])
    g.applyMove(g.getLegalMoves().find(m => m.enPassant && m.from === '0,-1'))
    expect(g.getState().slice.board['-1,1']).toBeNull()
  })
})

// Brusky's board points up, so a pawn has two forward cells. Wikipedia: "A
// pawn moves forward to an adjacent cell, or (as its first-move option), two
// cells forward in the same direction"; "A pawn captures diagonally forward, to
// a cell of the same colour ... only a pawn on its initial cell may capture
// straight forward"; "If an enemy man blocks a pawn from moving in one of its
// two forward move directions, that pawn is automatically blocked from moving
// in the other direction as well." White pawns start on row 6.
describe("Brusky's pawn", () => {
  const kings = '-3,7:K,0,0:k'
  const from = (g, cell) => g.getLegalMoves().filter(m => m.from === cell).map(m => m.to).sort()

  it('an unmoved pawn steps or double-steps forward left or right', () => {
    expect(from(game('brusky', `${kings},-3,6:P`), '-3,6')).toEqual(['-1,4', '-2,5', '-3,4', '-3,5'])
  })

  it('captures to the sides, and straight forward only from its initial cell', () => {
    const targets = '-1,5:p,-4,5:p,-2,4:p'
    expect(from(game('brusky', `${kings},-3,6:P,${targets}`), '-3,6')).toEqual(['-1,4', '-1,5', '-2,4', '-2,5', '-3,4', '-3,5', '-4,5'])
    // The same pawn one row up, off its initial cell: sides only.
    expect(from(game('brusky', `${kings},-3,5:P,-1,4:p,-4,4:p,-2,3:p`), '-3,5')).toEqual(['-1,4', '-2,4', '-3,4', '-4,4'])
  })

  it('an enemy in one forward cell blocks both; a friend blocks only its own', () => {
    expect(from(game('brusky', `${kings},-3,6:P,-3,5:p`), '-3,6')).toEqual([])
    expect(from(game('brusky', `${kings},-3,6:P,-3,5:N`), '-3,6')).toEqual(['-1,4', '-2,5'])
  })
})

// Berolina: "En passant applies to Berolina pawn double-moves." The pawn
// double-steps diagonally, so it is taken on the diagonal cell it crossed.
describe('Berolina: en passant on the diagonal cell crossed', () => {
  it('a straight capture onto the crossed cell takes the pawn', () => {
    // Black's c7 pawn goes to a5 over b6; White's b5 pawn captures straight on b6.
    const g = game('berolina-chess', '4k3/2p5/8/1P6/8/8/8/4K3')
    g.applyMove(g.getLegalMoves().find(m => m.from === 60 && m.to === 59))
    g.applyMove(g.getLegalMoves().find(m => m.from === 10 && m.to === 24))
    const ep = g.getLegalMoves().filter(m => m.enPassant)
    expect(ep.map(m => [m.from, m.to, m.captured])).toEqual([[25, 17, 24]])
  })
})

// Wikipedia (Hexagonal chess), Shafran: "the d-, e-, and f-pawns can make a
// three-step initial move; the b-, c-, g-, and h-pawns can make a double-step
// initially; and the a- and i-pawns can advance only one step."
describe('Shafran: the initial step depends on the file', () => {
  it('from the opening, files a to i', () => {
    const g = game('shafran')
    const board = g.getState().slice.board
    const reach = {}
    for (const m of g.getLegalMoves()) if (board[m.from]?.type === 'pawn') reach[m.from] = (reach[m.from] || 0) + 1
    const files = ['-4,4', '-3,4', '-2,4', '-1,4', '0,4', '1,3', '2,2', '3,1', '4,0']
    expect(files.map(c => reach[c])).toEqual([1, 2, 2, 3, 3, 3, 2, 2, 1])
  })
})

// Balbo's Chess: "Rank 10 (e10, f10, g10), d9, or h9 ...: Pawn promotes to
// any piece"; "c8 or i8 ...: Pawn may only promote to a minor piece".
// 11 columns, row 0 is rank 10.
describe('Balbo: promotion depends on the square', () => {
  function arrivals(row, col) {
    const g = game('balbos-chess')
    const s = g.getState().slice
    const board = s.board.map(() => null)
    board[9 * 11 + 4] = { type: 'king', owner: 0 }
    board[2 * 11 + 5] = { type: 'king', owner: 1 }
    const from = row * 11 + col
    board[from] = { type: 'pawn', owner: 0 }
    g.loadState({ slice: { ...s, board, castlingRights: { 0: { king: false, queen: false }, 1: { king: false, queen: false } } }, players: { currentIndex: 0 } })
    return g.getLegalMoves().filter(m => m.from === from).map(m => m.promotion || null)
  }

  it.each([['c7-c8', 3, 2], ['i7-i8', 3, 8]])('%s: a minor piece only', (_, row, col) => {
    expect(arrivals(row, col)).toEqual(['bishop', 'knight'])
  })

  it.each([['d8-d9', 2, 3], ['h8-h9', 2, 7], ['f9-f10', 1, 5]])('%s: any piece', (_, row, col) => {
    expect(arrivals(row, col)).toEqual(['queen', 'rook', 'bishop', 'knight'])
  })
})

// Carrera: "a double move is forbidden if it would simultaneously block a
// check ... AND would land on a square where an enemy Pawn in an adjacent file
// could capture it"; Archchess: "the pawn could be captured en passant by the
// standard rules, and the double step would block a check". The Bishop on a5
// checks e1; b2-b4 would block; the pawn on c4 attacks b3.
describe('Carrera and Archchess: no double step past a pawn to block a check', () => {
  const doubleSteps = (variant, position, from, to) =>
    game(variant, position).getLegalMoves().filter(m => m.from === from && m.to === to).length

  it('carrera: b2-b4 is not allowed', () => {
    expect(doubleSteps('carrera', '9k/10/10/b9/2p7/10/1P8/4K5', 61, 41)).toBe(0)
  })

  it('carrera: without the check it is', () => {
    expect(doubleSteps('carrera', '9k/10/10/10/2p7/10/1P8/4K5', 61, 41)).toBe(1)
  })

  it('carrera: with no pawn beside it, the block stands', () => {
    expect(doubleSteps('carrera', '9k/10/10/b9/10/10/1P8/4K5', 61, 41)).toBe(1)
  })

  it('archchess: b2-b4 is not allowed', () => {
    expect(doubleSteps('archchess', '9k/10/10/10/10/b9/2p7/10/1P8/4K5', 81, 61)).toBe(0)
  })
})

// Archchess's starting position as its prose gives it.
describe('Archchess: the starting position', () => {
  it('"Rook a1 · Knight b1 · Bishop c1 · Centurion d1 · King e1 · Queen f1 · Decurion g1"', () => {
    const board = game('archchess').getState().slice.board
    const rank = (row, owner) => board.slice(row * 10, row * 10 + 10).map(p => p && p.owner === owner ? p.type : null)
    const army = ['rook', 'knight', 'bishop', 'centurion', 'king', 'queen', 'decurion', 'bishop', 'knight', 'rook']
    expect(rank(9, 0)).toEqual(army)
    expect(rank(0, 1)).toEqual(army)
  })
})

describe('Metamachy: "the double push is available from any rank"; promotion "to Queen, Lion, or Eagle only"', () => {
  it('a pawn far from its first rank may still advance two squares', () => {
    // The rest of the pawns on their starting rank, so that rank is where an
    // ordinary pawn's double step would be allowed from.
    const g = game('metamachy', '5k6/12/12/12/12/12/12/P11/12/1PPPPPPPPPPP/12/6K5')
    expect(g.getLegalMoves().filter(m => m.from === 84).map(m => m.to).sort()).toEqual([60, 72])
  })

  it('promotes to Queen, Lion or Eagle', () => {
    const g = game('metamachy', '5k6/P11/12/12/12/12/12/12/12/12/12/6K5')
    expect(g.getLegalMoves().filter(m => m.from === 12).map(m => m.promotion).sort()).toEqual(['eagle', 'lion', 'queen'])
  })
})

// Shatar: a mate counts only if the run of checks that ends in it included a
// shak, a check by Bers, Rook or Knight; otherwise it is niol, a draw
// (Fairy-Stockfish's shatarMateRule and this file's prose). A mate by a Knight
// alone is a draw (the prose; disputed). White mates in one each time.
describe('Shatar: mates', () => {
  const sq = (n) => (8 - Number(n[1])) * 8 + (n.charCodeAt(0) - 97)
  const mateIn1 = (position, from, to) => {
    const g = game('shatar', position)
    g.applyMove(g.getLegalMoves().find(m => m.from === sq(from) && m.to === sq(to)))
    return g.checkWin()
  }

  it('a Rook mate, a shak: White wins', () => {
    expect(mateIn1('6k1/5ppp/8/8/8/8/8/R5K1', 'a1', 'a8')).toBe(0)
  })

  it('a Bishop mate with no shak before it: niol, a draw', () => {
    expect(mateIn1('6bk/7p/8/8/8/8/3B4/K7', 'd2', 'c3')).toBe('draw')
  })

  it('a mate by the Knight alone: a draw', () => {
    expect(mateIn1('6rk/6pp/8/4N3/8/8/8/K7', 'e5', 'f7')).toBe('draw')
  })

  it('the game opens after 1.d4 d5, with White to move and no double step', () => {
    const g = game('shatar')
    const board = g.getState().slice.board
    expect([board[sq('d4')]?.type, board[sq('d5')]?.type]).toEqual(['pawn', 'pawn'])
    expect(g.getLegalMoves().some(m => m.from === sq('e2') && m.to === sq('e4'))).toBe(false)
  })
})

// Oblong chess, setup #1 on the Chess Variant Pages (historic.dir/oblong.html):
// "Knight (b2,c2; b15,c15) Elephant (a1,d1; a16,d16) Rook (a3,d3; a14,d14)
// General (b1; b16) King (c1; c16)"; "the elephant on a1 may jump to c3";
// "The player that mates the opponent wins". Four files, sixteen ranks.
describe('Oblong chess', () => {
  const sq = (n) => (16 - Number(n.slice(1))) * 4 + (n.charCodeAt(0) - 97)
  const at = (g, n) => { const p = g.getState().slice.board[sq(n)]; return p ? `${p.owner}${p.type}` : null }

  it('setup #1, square by square', () => {
    const g = game('oblong-chess')
    expect(['a1', 'b1', 'c1', 'd1', 'b2', 'c2', 'a3', 'd3'].map(n => at(g, n)))
      .toEqual(['0alfil', '0ferz', '0king', '0alfil', '0knight', '0knight', '0rook', '0rook'])
    expect(['a16', 'b16', 'c16', 'b15', 'a14'].map(n => at(g, n)))
      .toEqual(['1alfil', '1ferz', '1king', '1knight', '1rook'])
    for (const rank of [5, 7]) expect(['a', 'b', 'c', 'd'].map(f => at(g, f + rank))).toEqual(Array(4).fill('0pawn'))
    for (const rank of [10, 12]) expect(['a', 'b', 'c', 'd'].map(f => at(g, f + rank))).toEqual(Array(4).fill('1pawn'))
  })

  it('"the elephant on a1 may jump to c3"', () => {
    const g = game('oblong-chess')
    expect(g.getLegalMoves().some(m => m.from === sq('a1') && m.to === sq('c3'))).toBe(true)
  })

  it('a mate wins: check is played', () => {
    // Black's King on a16, its own pawns on a15 and b15; a White Rook mates on the 16th rank.
    const g = game('oblong-chess', 'k3/pp2/4/4/4/4/4/4/4/4/4/4/4/4/3R/2K1')
    g.applyMove(g.getLegalMoves().find(m => m.from === sq('d2') && m.to === sq('d16')))
    expect(g.checkWin()).toBe(0)
  })
})

// Flip Chess (chessvariants.com/38.dir/flip.html): seven files by six ranks,
// corners missing; "B/R F/N K F/N B/R" behind "P/XP"; "Non-King pieces may flip
// over at the close of their moves (or as a move in itself) and become their
// alternate-side piece"; "Pawns promote to Princes on the last rank"; "A bare
// King loses".
describe('Flip Chess', () => {
  const COLS = 7
  const sq = (n) => (6 - Number(n.slice(1))) * COLS + (n.charCodeAt(0) - 97)
  const at = (g, n) => { const p = g.getState().slice.board[sq(n)]; return p ? `${p.owner}${p.type}` : null }
  const movesFrom = (g, n) => g.getLegalMoves().filter(m => m.from === sq(n))

  it('38 squares, the faces turned up at the start', () => {
    const g = game('flip-chess')
    expect(g.raw.topology.getAllCells().length).toBe(38)
    expect(['b1', 'c1', 'd1', 'e1', 'f1'].map(n => at(g, n))).toEqual(['0bishop', '0ferz', '0king', '0ferz', '0bishop'])
    expect(['b6', 'c6', 'd6'].map(n => at(g, n))).toEqual(['1bishop', '1ferz', '1king'])
    expect(['a2', 'b2', 'f2', 'g2'].map(n => at(g, n))).toEqual([null, '0pawn', '0pawn', null])
  })

  it('a piece may flip at the close of its move', () => {
    const g = game('flip-chess')
    // A Pawn's step offers both faces: c2-c3 as a Pawn or as a Berlin Pawn.
    const steps = movesFrom(g, 'c2').filter(m => m.to === sq('c3'))
    expect(steps.map(m => m.becomes).sort()).toEqual(['berolina', 'pawn'])
    g.applyMove(steps.find(m => m.becomes === 'berolina'))
    expect(at(g, 'c3')).toBe('0berolina')
  })

  it('or flip as a move in itself', () => {
    const g = game('flip-chess')
    const turn = movesFrom(g, 'b1').find(m => m.to === sq('b1'))
    expect(turn.becomes).toBe('rook')
    g.applyMove(turn)
    expect(at(g, 'b1')).toBe('0rook')
    expect(g.getState().players.currentIndex).toBe(1)
  })

  it('the King never flips', () => {
    const g = game('flip-chess', '3k3/7/7/7/7/1R1K3')
    expect(movesFrom(g, 'd1').every(m => m.becomes === undefined)).toBe(true)
  })

  it('a Knight flipped from a Fers moves as a Knight', () => {
    // Black keeps a Pawn, or its bare King would already have lost.
    const g = game('flip-chess', '3k3/6p/7/7/7/2F1K2')
    g.applyMove(movesFrom(g, 'c1').find(m => m.to === sq('c1')))
    g.applyMove(g.getLegalMoves().find(m => m.from === sq('d6')))
    expect(movesFrom(g, 'c1').some(m => m.to === sq('d3'))).toBe(true)
  })

  it('a Berlin Pawn steps diagonally and captures straight ahead', () => {
    const g = game('flip-chess', '3k3/7/7/3p3/3X3/4K2')
    const targets = movesFrom(g, 'd2').map(m => m.to)
    expect(new Set(targets)).toEqual(new Set([sq('c3'), sq('e3'), sq('d3'), sq('d2')]))
  })

  it('both kinds of Pawn promote to a Prince', () => {
    const pawn = game('flip-chess', '1k5/3P3/7/7/7/4K2')
    expect(movesFrom(pawn, 'd5').filter(m => m.to === sq('d6')).map(m => m.promotion)).toEqual(['prince'])
    const berlin = game('flip-chess', '1k5/3X3/7/7/7/4K2')
    expect(movesFrom(berlin, 'd5').filter(m => m.to === sq('e6')).map(m => m.promotion)).toEqual(['prince'])
  })

  it('a bare King loses', () => {
    // White's Rook takes Black's last piece; Black's King is left alone, out of check.
    const g = game('flip-chess', '3k3/7/7/7/2p4/2R1K2')
    expect(g.checkWin()).toBe(null)
    g.applyMove(movesFrom(g, 'c1').find(m => m.to === sq('c2') && m.becomes === 'rook'))
    expect(g.checkWin()).toBe(0)
  })
})

// Archchess (chessvariants.com/historic.dir/arch.html): "the rook moves one or
// more squares towards the original position of the king; the king moves one
// or more squares towards the original position of the rook. Instead, the king
// could make a jump of two squares straight forward or horizontally ... the
// king may not have moved earlier in the game; ... no square crossed by the
// king is attacked".
describe('Archchess castling and the King\'s leap', () => {
  const sq = (n) => (10 - Number(n.slice(1))) * 10 + (n.charCodeAt(0) - 97)
  const castles = (g) => g.getLegalMoves().filter(m => m.castle)
  const kingTargets = (g) => g.getLegalMoves().filter(m => m.from === sq('e1') && !m.castle).map(m => m.to)

  it('King and Rook each land anywhere between their starting squares', () => {
    const g = game('archchess', '4k5/10/10/10/10/10/10/10/10/R3K4R')
    const c = castles(g)
    // Kingside: four squares f1-i1 between them, King and Rook on different ones.
    // Queenside: three, b1-d1.
    expect(c.length).toBe(4 * 3 + 3 * 2)
    const has = (to, rookTo) => c.some(m => m.to === sq(to) && m.rookTo === sq(rookTo))
    expect(has('g1', 'f1')).toBe(true)   // the orthodox castling is one of them
    expect(has('f1', 'i1')).toBe(true)   // King one square, Rook three
    expect(has('i1', 'f1')).toBe(true)   // the Rook passing the King
    expect(has('c1', 'd1')).toBe(true)
    expect(c.some(m => m.to === sq('e1') || m.rookTo === sq('e1') || m.to === sq('j1'))).toBe(false)
    g.applyMove(c.find(m => m.to === sq('f1') && m.rookTo === sq('i1')))
    expect(g.getState().slice.board[sq('f1')].type).toBe('king')
    expect(g.getState().slice.board[sq('i1')].type).toBe('rook')
    expect(g.getState().slice.board[sq('j1')]).toBe(null)
  })

  it('no castling across a square the King would cross under attack', () => {
    // A Black Rook on the g-file: the King may stop on f1 but go no further.
    const g = game('archchess', '4k1r3/10/10/10/10/10/10/10/10/4K4R')
    expect([...new Set(castles(g).map(m => m.to))]).toEqual([sq('f1')])
  })

  it('the King\'s leap: two squares forward or sideways, over a piece', () => {
    const g = game('archchess')
    // From the opening array only e3 is free: c1 and g1 hold White's own pieces.
    expect(kingTargets(g)).toContain(sq('e3'))
    const bare = game('archchess', '4k5/10/10/10/10/10/10/10/10/4K5')
    expect(kingTargets(bare)).toEqual(expect.arrayContaining([sq('e3'), sq('c1'), sq('g1')]))
  })

  it('not over an attacked square', () => {
    const g = game('archchess', 'k4r4/10/10/10/10/10/10/10/10/4K5')
    expect(kingTargets(g)).not.toContain(sq('g1'))
    expect(kingTargets(g)).toContain(sq('c1'))
  })

  it('not once the King has moved', () => {
    const g = game('archchess', '4k5/10/10/10/10/10/10/10/10/4K5')
    const step = (from, to) => g.applyMove(g.getLegalMoves().find(m => m.from === sq(from) && m.to === sq(to)))
    step('e1', 'e2'); step('e10', 'd10'); step('e2', 'e1'); step('d10', 'e10')
    expect(kingTargets(g)).not.toContain(sq('e3'))
    expect(kingTargets(g)).not.toContain(sq('g1'))
  })
})

// Atranj / Qatranj (Turkish Great Chess II), Murray, A History of Chess (1913),
// III (13), the corrected diagram: "Wazir on d1 (g10); Shahzada on e1 (f10);
// Padshah (K) on f1 (e10); Kotwal ... on g1"; Ghora "b1, i1, e3, f3";
// Urdabegini e2, f2, "with move 'one square towards the opponent's King'".
describe('Turkish Great Chess II (Atranj)', () => {
  const sq = (n) => (10 - Number(n.slice(1))) * 10 + (n.charCodeAt(0) - 97)
  const at = (g, n) => { const p = g.getState().slice.board[sq(n)]; return p ? `${p.owner}${p.type}` : null }
  const targets = (g, n) => g.getLegalMoves().filter(m => m.from === sq(n)).map(m => m.to).sort((a, b) => a - b)

  it('the corrected array, Black turned round', () => {
    const g = game('turkish-great-chess-ii')
    expect(['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1', 'h1', 'i1', 'j1'].map(n => at(g, n))).toEqual(
      ['0rook', '0knight', '0bishop', '0queen', '0amazon', '0king', '0archbishop', '0bishop', '0knight', '0rook'])
    expect(['d10', 'e10', 'f10', 'g10'].map(n => at(g, n))).toEqual(['1archbishop', '1king', '1amazon', '1queen'])
    expect(['e2', 'f2', 'e3', 'f3', 'e9', 'f9', 'e8', 'f8'].map(n => at(g, n))).toEqual(
      ['0urdabegini', '0urdabegini', '0knight', '0knight', '1urdabegini', '1urdabegini', '1knight', '1knight'])
  })

  it('no initial double step', () => {
    expect(targets(game('turkish-great-chess-ii'), 'a2')).toEqual([sq('a3')])
  })

  it('an Urdabegini steps only towards the enemy King', () => {
    // King on e10; Urdabegini on b4: e10 is six ranks up and three files right.
    const g = game('turkish-great-chess-ii', '4k5/10/10/10/10/10/1U8/10/10/9K')
    expect(targets(g, 'b4')).toEqual([sq('a5'), sq('b5'), sq('c5')].sort((a, b) => a - b))
  })

  it('the enemy King may not step beside an Urdabegini', () => {
    // White's Urdabegini on d8; after a quiet White move, Black's King on e10
    // may not go to d9 or e9, where the Urdabegini's step towards it would take it.
    const g = game('turkish-great-chess-ii', '4k5/10/3U6/10/10/10/10/10/10/9K')
    g.applyMove(g.getLegalMoves().find(m => m.from === sq('j1') && m.to === sq('i1')))
    const king = targets(g, 'e10')
    expect(king).not.toContain(sq('d9'))
    expect(king).not.toContain(sq('e9'))
    expect(king).toEqual(expect.arrayContaining([sq('d10'), sq('f9'), sq('f10')]))
  })
})

// Chak (engine#214), from pychess.org/variants/chak and its definition in
// pychess-variants' and Fairy-Stockfish's variants.ini, which are identical.
// Squares are named as on the board: a9 is index 0, i1 is 80.
describe('Chak', () => {
  const at = (s) => (9 - Number(s[1])) * 9 + (s.charCodeAt(0) - 97)
  const name = (i) => String.fromCharCode(97 + (i % 9)) + (9 - Math.floor(i / 9))
  const from = (g, s) => g.getLegalMoves().filter(m => m.from === at(s))
  const targets = (g, s) => from(g, s).map(m => name(m.to) + (m.promotion ? '=' + m.promotion : '')).sort()

  it('the Pawn steps forward or sideways; the Quetzal hops a piece to move', () => {
    const g = game('chak')
    expect(targets(g, 'e3')).toEqual(['d3', 'e4', 'f3'])
    // f1 to e2 holds the Offering: past it the Quetzal may go any distance.
    expect(targets(g, 'f1')).toEqual(['a6', 'b5', 'c4', 'd3'])
  })

  it('a Pawn that reaches the river must become a Warrior', () => {
    const g = game('chak', '4k4/9/9/9/9/4P4/9/9/4K4')
    expect(targets(g, 'e4')).toEqual(['d4', 'e5=warrior', 'f4'])
  })

  it('a Warrior may not go back behind the river', () => {
    const g = game('chak', '4k4/9/9/9/4W4/9/9/9/4K4')
    expect(targets(g, 'e5')).toEqual(['d6', 'e6', 'f6'])
  })

  it('the King becomes the Divine King at the river, which moves two and stays beyond it', () => {
    const g = game('chak', '4k4/9/9/9/9/4K4/9/9/9')
    expect(targets(g, 'e4').filter(t => t.includes('='))).toEqual(['d5=divineKing', 'e5=divineKing', 'f5=divineKing'])
    const d = game('chak', '4k4/9/9/9/4D4/9/9/9/9')
    const reach = targets(d, 'e5')
    expect(reach).toContain('e7')
    expect(reach).toContain('c7')
    expect(reach.some(t => Number(t[1]) < 5)).toBe(false)
  })

  it('the Divine King is royal: it may not move into check', () => {
    // The Serpent on a6 sweeps rank 6; the Divine King may pass over it to e7.
    const g = game('chak', '4k4/9/9/r8/4D4/9/9/9/9')
    const reach = targets(g, 'e5')
    expect(reach.some(t => t[1] === '6')).toBe(false)
    expect(reach).toContain('e7')
  })

  it('"Move your promoted king to the opponent\'s altar without being in check to win"', () => {
    const g = game('chak', 'k8/9/4D4/9/9/9/9/9/9')
    g.applyMove(from(g, 'e7').find(m => m.to === at('e8')))
    expect(g.checkWin()).toBe(0)
    const guarded = game('chak', 'k8/r8/4D4/9/9/9/9/9/9')
    expect(targets(guarded, 'e7')).not.toContain('e8')
  })

  it('"A player with no legal moves loses"', () => {
    // After the Serpent reaches i8, Black's King on a9 has no move and is not
    // in check.
    const g = game('chak', 'k8/9/8R/9/9/9/9/9/1R2K4')
    g.applyMove(from(g, 'i7').find(m => m.to === at('i8')))
    expect(g.checkWin()).toBe(0)
  })

  it('the fifty-move count runs on through Pawn moves: "no capture ... in the last 50 moves"', () => {
    const g = game('chak')
    g.applyMove(from(g, 'a3').find(m => m.to === at('a4')))
    expect(g.getState().slice.halfmoveClock).toBe(1)
  })
})

// Chennis (engine#214), from pychess.org/variants/chennis and its definition
// in pychess-variants' and Fairy-Stockfish's variants.ini, which are identical.
// Squares as on the board: a7 is index 0, g1 is 48.
describe('Chennis', () => {
  const at = (s) => (7 - Number(s[1])) * 7 + (s.charCodeAt(0) - 97)
  const name = (i) => String.fromCharCode(97 + (i % 7)) + (7 - Math.floor(i / 7))
  const from = (g, s) => g.getLegalMoves().filter(m => m.from === at(s))
  const targets = (g, s) => from(g, s).map(m => name(m.to)).sort()

  it('"after each move, the piece changes to its counterpart piece", with no choice', () => {
    const g = game('chennis')
    const moves = from(g, 'f2')
    expect(moves).toHaveLength(1)
    expect(moves[0].becomes).toBe('rook')
    g.applyMove(moves[0])
    expect(g.getState().slice.board[at('f3')].type).toBe('rook')
  })

  it('a King keeps to its court and the net, never the sidelines', () => {
    // On the net, White's King may not cross into Black's court.
    expect(targets(game('chennis', '2k4/7/7/4K2/7/7/7'), 'e4')).toEqual(['d3', 'd4', 'e3', 'f3', 'f4'])
    // On b2 it may not step onto the a-file.
    expect(targets(game('chennis', '2k4/7/7/7/7/1K5/7'), 'b2')).toEqual(['b1', 'b3', 'c1', 'c2', 'c3'])
  })

  it('a captured piece drops back as either side of its pair', () => {
    // The Rook takes the Pawn on a5 (and turns into a Pawn itself); the Pawn
    // goes into White's hand.
    const g = game('chennis', '2k4/7/p6/7/7/7/R3K2')
    g.applyMove(from(g, 'a1').find(m => m.to === at('a5')))
    expect(g.getState().slice.hands[0]).toEqual(['pawn'])
    g.applyMove(from(g, 'c7')[0])
    const drops = g.getLegalMoves().filter(m => m.action === 'drop' && m.to === at('d3'))
    expect(drops.map(m => m.type).sort()).toEqual(['pawn', 'rook'])
    g.applyMove(drops.find(m => m.type === 'rook'))
    const s = g.getState().slice
    expect(s.board[at('d3')]).toMatchObject({ type: 'rook', owner: 0 })
    expect(s.hands[0]).toEqual([])
  })

  it('a Pawn may be dropped on the far rank: it is not the crazyhouse pawn', () => {
    const g = game('chennis', '2k4/7/p6/7/7/7/R3K2')
    g.applyMove(from(g, 'a1').find(m => m.to === at('a5')))
    g.applyMove(from(g, 'c7')[0])
    const pawnDrops = g.getLegalMoves().filter(m => m.action === 'drop' && m.type === 'pawn').map(m => name(m.to))
    expect(pawnDrops).toContain('a7')
  })

  it('the Cannon moves as a Rook and captures by hopping, as in Xiangqi', () => {
    const g = game('chennis', '2k4/7/p6/7/P6/7/C3K2')
    expect(targets(g, 'a1')).toEqual(['a2', 'a5', 'b1', 'c1', 'd1'])
    expect(from(g, 'a1').find(m => m.to === at('a5')).becomes).toBe('ferz')
  })
})

// Mansindam (engine#214), from pychess.org/variants/mansindam and its
// definition in pychess-variants' variants.ini; Fairy-Stockfish's differs only
// in the repetition result, recorded as a dispute in the rules file.
describe('Mansindam', () => {
  const at = (s) => (9 - Number(s[1])) * 9 + (s.charCodeAt(0) - 97)
  const from = (g, s) => g.getLegalMoves().filter(m => m.from === at(s))
  const move = (g, a, b) => {
    const m = from(g, a).find(x => x.to === at(b))
    expect(m).toBeDefined()
    g.applyMove(m)
    return m
  }

  it('"A piece is promoted when it moves to, from, or within the enemy camp"', () => {
    const g = game('mansindam', '4k4/R8/9/9/1R7/9/9/9/4K4')
    expect(from(g, 'a8').find(m => m.to === at('a5')).promotion).toBe('tiger')
    expect(from(g, 'a8').find(m => m.to === at('a9')).promotion).toBe('tiger')
    expect(from(g, 'b5').find(m => m.to === at('b7')).promotion).toBe('tiger')
    expect(from(g, 'b5').find(m => m.to === at('b6')).promotion).toBeUndefined()
  })

  it('a captured promoted piece goes into hand unpromoted', () => {
    const g = game('mansindam', '4k4/9/9/9/t8/9/9/9/R3K4')
    move(g, 'a1', 'a5')
    expect(g.getState().slice.hands[0]).toEqual(['rook'])
  })

  it('no second own Pawn on a file, and no Pawn drop on the last rank', () => {
    const g = game('mansindam', '4k4/9/9/9/p8/9/4P4/9/R3K4')
    move(g, 'a1', 'a5')
    move(g, 'e9', 'd9')
    const pawnDrops = g.getLegalMoves().filter(m => m.action === 'drop' && m.type === 'pawn')
    expect(pawnDrops.length).toBeGreaterThan(0)
    expect(pawnDrops.some(m => m.to % 9 === 4)).toBe(false)
    expect(pawnDrops.some(m => m.to < 9)).toBe(false)
  })

  it('"The player whose King reaches last rank first wins"', () => {
    const g = game('mansindam', '9/4K4/9/9/9/9/9/9/k8')
    move(g, 'e8', 'e9')
    expect(g.checkWin()).toBe(0)
  })

  it('the player who makes a position occur a third time loses', () => {
    const g = game('mansindam', 'k8/9/9/9/9/9/9/9/8K')
    const cycle = [['i1', 'h1'], ['a9', 'b9'], ['h1', 'i1'], ['b9', 'a9']]
    for (let ply = 0; ply < 8; ply++) {
      expect(g.checkWin()).toBe(null)
      move(g, ...cycle[ply % 4])
    }
    // Black's eighth-ply move brought the start round the third time.
    expect(g.checkWin()).toBe(0)
  })

  it('"There is no 50-move rule"', () => {
    const g = game('mansindam', 'k8/9/9/9/9/9/9/9/8K')
    const { slice } = g.getState()
    g.loadState({ slice: { ...slice, halfmoveClock: 400 }, players: { currentIndex: 0 } })
    expect(g.checkWin()).toBe(null)
  })
})

// Anti-King Chess II (engine#214), from Peter Aronson's page,
// chessvariants.com/diffobjective.dir/anti-king-chess.html, as captured 2026-12-04.
describe('Anti-King Chess II', () => {
  const at = (s) => (8 - Number(s[1])) * 8 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 8) + (8 - Math.floor(i / 8))
  const targets = (g, s) => g.getLegalMoves().filter(m => m.from === at(s)).map(m => nm(m.to)).sort()

  it('"in check whenever it is not attacked": the Anti-King may only step where it stays attacked', () => {
    const g = game('anti-king-chess-2')
    // c7 and e7 guard d6; d5 is guarded by nothing, and c7/e7 are enemy pieces.
    expect(targets(g, 'd6')).toEqual(['c6', 'e6'])
  })

  it('"they may not be captured, only mated"', () => {
    const g = game('anti-king-chess-2')
    g.applyMove(g.getLegalMoves().find(m => m.from === at('d6') && m.to === at('c6')))
    expect(targets(g, 'b7')).not.toContain('c6')
    expect(targets(g, 'd7')).not.toContain('c6')
  })

  it('"may not capture opposing pieces, only friendly ones", never its own King', () => {
    const g = game('anti-king-chess-2', '4k3/8/8/8/2r5/2N5/1A6/K7')
    // c3 is guarded by the Rook on c4: the Anti-King may take its own Knight there.
    expect(targets(g, 'b2')).toContain('c3')
    expect(targets(g, 'b2')).not.toContain('a1')
  })

  it('"Kings do not attack Anti-Kings": beside a hostile King alone it is in check', () => {
    const g = game('anti-king-chess-2', 'k7/1A6/6r1/8/8/8/8/7K')
    const moves = g.getLegalMoves().map(m => `${nm(m.from)}${nm(m.to)}`).sort()
    expect(moves).toEqual(['b7a6', 'b7b6', 'b7c6'])
  })

  it('an Anti-King with no attacked square to reach is mated, and its side loses', () => {
    const g = game('anti-king-chess-2', 'k7/1A6/8/8/8/8/8/7K')
    expect(g.getLegalMoves()).toEqual([])
    // As the position stands after Black's move: White, to move, is mated.
    g.loadState({ slice: g.getState().slice, players: { currentIndex: 1 } })
    expect(g.checkWin()).toBe(1)
  })

  it('an Anti-King gives no check: a King may stand beside it', () => {
    const g = game('anti-king-chess-2', 'k7/1A6/6r1/8/8/8/8/7K')
    g.applyMove(g.getLegalMoves().find(m => m.to === at('b6')))
    expect(targets(g, 'a8')).toContain('a7')
  })
})

// Hole Chess (engine#214), from Gary K. Gifford's page,
// chessvariants.com/44.dir/hole-chess.html, as captured 2026-12-04.
describe('Hole Chess', () => {
  const at = (s) => (10 - Number(s.slice(1))) * 7 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 7) + (10 - Math.floor(i / 7))
  const play = (g, from, to, pulled) => {
    const m = g.getLegalMoves().find(x => x.from === at(from) && x.to === at(to) &&
      (pulled === undefined ? x.pulled === undefined && x.captured === undefined : (x.pulled ?? x.captured) === at(pulled)))
    expect(m).toBeDefined()
    g.applyMove(m)
  }

  it('the page\'s sample game: 11.Qd6/@d10 pulls the Red King through the hole and Yellow wins', () => {
    const g = game('hole-chess')
    const moves = [
      ['c3', 'c4'], ['e8', 'e6'],
      ['e3', 'e4'], ['d9', 'g6'],
      ['b3', 'b5'], ['g6', 'e8', 'b5'],
      ['c2', 'c3'], ['b8', 'b7'],
      ['c3', 'b3'], ['c9', 'b8'],
      ['e2', 'e3'], ['f8', 'f7'],
      ['d2', 'b4'], ['e8', 'd9'],
      ['e3', 'g5'], ['d10', 'c9'],
      ['b4', 'd6', 'd8'], ['c9', 'd10'],
      ['d6', 'b8'], ['d9', 'c9'],
    ]
    for (const [from, to, pulled] of moves) {
      play(g, from, to, pulled)
      expect(g.checkWin()).toBe(null)
    }
    play(g, 'b8', 'd6', 'd10')
    expect(g.checkWin()).toBe(0)
  })

  it('"Action 2 cannot be performed if two holes exist between the attacker and the target"', () => {
    const two = game('hole-chess', '3k3/7/3p3/7/7/7/7/3Q3/7/3K3')
    expect(two.getLegalMoves().some(m => m.pulled !== undefined || m.captured !== undefined)).toBe(false)
    const one = game('hole-chess', '3k3/7/7/7/7/3p3/7/3Q3/7/3K3')
    // Standing still it pulls d5 through d4; it cannot move through the hole to take it.
    expect(one.getLegalMoves().some(m => m.from === at('d3') && m.to === at('d3') && m.captured === at('d5'))).toBe(true)
    expect(one.getLegalMoves().some(m => m.from === at('d3') && m.to === at('d5'))).toBe(false)
  })

  it('the centre Pawns "cannot advance two spaces as they\'d fall through the hole"', () => {
    const g = game('hole-chess')
    expect(g.getLegalMoves().filter(m => m.from === at('d3'))).toEqual([])
  })

  it('a Pawn promotes on the opponent\'s third rank, to Queen, Rook or PS-Bishop', () => {
    const g = game('hole-chess', '3k3/7/7/2P4/7/7/7/7/7/3K3')
    const promotions = g.getLegalMoves().filter(m => m.from === at('c7')).map(m => m.promotion).sort()
    expect(promotions).toEqual(['psBishop', 'queen', 'rook'])
  })
})

// Fanorona Chess (engine#214), from Peter Aronson's page,
// chessvariants.com/other.dir/fanorona-chess.html, as captured 2026-12-04. The
// page's board runs left to right; here Yellow (White) moves up the files.
describe('Fanorona Chess', () => {
  const at = (s) => (9 - Number(s[1])) * 5 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 5) + (9 - Math.floor(i / 5))
  const options = (g, from, to) => g.getLegalMoves()
    .filter(m => m.from === at(from) && m.to === at(to))
    .map(m => (m.captured === undefined ? '-' : nm(m.captured))).sort()

  it('the Pawn example: approach on the diagonal, withdrawal straight on, nothing on the other diagonal', () => {
    // The Yellow Pawn on c5; the Red Pawn at "A1" (e7) and Bishop at "B1" (c4).
    const g = game('fanorona-chess', '4k/5/4p/5/2P2/2b2/5/5/K4')
    expect(options(g, 'c5', 'd6')).toEqual(['e7'])
    expect(options(g, 'c5', 'c6')).toEqual(['c4'])
    expect(options(g, 'c5', 'b6')).toEqual(['-'])
    // "If there was an opposing piece at B2, then a Yellow pawn moving to B
    // would be required to capture it or the Bishop at B1, but could not
    // capture both."
    const both = game('fanorona-chess', '4k/5/2p2/5/2P2/2b2/5/5/K4')
    expect(options(both, 'c5', 'c6')).toEqual(['c4', 'c7'])
  })

  it('the Knight example: "the choice of capturing either the Red Pawn at A1 by approach or the Red Rook at A2 by withdrawal"', () => {
    // The Knight on c5 steps diagonally to d6 first: to d7 ("A") it approaches
    // d8; to e6 ("AA") it approaches nothing. Behind its first step is b4.
    // b5, beside it orthogonally ("C"), it can never take.
    const g = game('fanorona-chess', '4k/3p1/5/5/1bN2/1r3/5/5/K4')
    expect(options(g, 'c5', 'd7')).toEqual(['b4', 'd8'])
    expect(options(g, 'c5', 'e6')).toEqual(['b4'])
    expect(g.getLegalMoves().some(m => m.captured === at('b5'))).toBe(false)
  })

  it('"It is never possible in Fanorona Chess to move into an occupied square", so check is what a move would take', () => {
    // The Rook beside the King cannot move onto it, and with its own Pawn
    // behind it cannot withdraw from it: the King is not in check, and White
    // may push a Pawn.
    const g = game('fanorona-chess', '4k/5/5/5/5/5/p3P/r4/K4')
    expect(g.getLegalMoves().some(m => m.from === at('e3') && m.to === at('e4'))).toBe(true)
    // Nor can the King take the Rook by moving onto it.
    expect(g.getLegalMoves().some(m => m.from === at('a1') && m.to === at('a2'))).toBe(false)
    // With nothing behind it the Rook withdraws along the file and takes the King.
    const open = game('fanorona-chess', '4k/5/5/5/5/5/4P/r4/K4')
    expect(open.getLegalMoves().some(m => m.from === at('e3') && m.to === at('e4'))).toBe(false)
  })

  it('"Kings may make a noncapturing Knight\'s move as their first move"', () => {
    const g = game('fanorona-chess')
    expect(g.getLegalMoves().filter(m => m.from === at('c1')).map(m => nm(m.to)).sort()).toEqual(['a2', 'e2'])
    g.applyMove(g.getLegalMoves().find(m => m.from === at('c1') && m.to === at('a2')))
    g.applyMove(g.getLegalMoves().find(m => m.from === at('a7') && m.to === at('a6')))
    // Its first move made, it has no leap left: c1 and b4 are empty but are a
    // Knight's move away, and every step from a2 is onto its own pieces.
    expect(g.getLegalMoves().filter(m => m.from === at('a2'))).toEqual([])
  })

  it('"it promotes, changing into any piece previously lost ... If there are no pieces to promote to, the Pawn may not enter the back rank"', () => {
    const g = game('fanorona-chess', '1k3/P3r/5/5/4N/5/5/5/K4')
    expect(g.getLegalMoves().some(m => m.from === at('a8'))).toBe(false)
    g.applyMove(g.getLegalMoves().find(m => m.from === at('a1') && m.to === at('a2')))
    g.applyMove(g.getLegalMoves().find(m => m.from === at('e8') && m.to === at('e6') && m.captured === at('e5')))
    expect(g.getLegalMoves().filter(m => m.from === at('a8')).map(m => m.promotion)).toEqual(['knight'])
  })
})

// Metamachy (engine#217), from H. G. Muller and Jean-Louis Cazaux's page,
// chessvariants.com/rules/metamachy, as captured 2026-12-04.
describe('Metamachy', () => {
  const at = (s) => (12 - Number(s.slice(1))) * 12 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 12) + (12 - Math.floor(i / 12))
  const targets = (g, s) => g.getLegalMoves().filter(m => m.from === at(s)).map(m => nm(m.to)).sort()
  const distant = (from, to) => Math.max(Math.abs(at(from) % 12 - at(to) % 12), Math.abs(Math.floor(at(from) / 12) - Math.floor(at(to) / 12))) === 2

  it('the Prince\'s "non-capturing double push anywhere", taken en passant by a Pawn and never by a Prince', () => {
    const g = game('metamachy', '11k/12/12/12/12/3p1s6/12/4S7/12/12/12/K11')
    g.applyMove(g.getLegalMoves().find(m => m.from === at('e5') && m.to === at('e7')))
    const byPawn = g.getLegalMoves().find(m => m.from === at('d7') && m.to === at('e6'))
    expect(byPawn).toBeDefined()
    g.applyMove(byPawn)
    expect(g.getState().slice.board[at('e7')]).toBe(null)
    const g2 = game('metamachy', '11k/12/12/12/12/3p1s6/12/4S7/12/12/12/K11')
    g2.applyMove(g2.getLegalMoves().find(m => m.from === at('e5') && m.to === at('e7')))
    g2.applyMove(g2.getLegalMoves().find(m => m.from === at('f7') && m.to === at('e6')))
    expect(g2.getState().slice.board[at('e7')]).toMatchObject({ type: 'prince' })
  })

  it('"Pawns and Princes must promote upon reaching the final rank, to Queen, Lion or Eagle"', () => {
    const g = game('metamachy', '11k/2S9/12/12/12/12/12/12/12/12/12/K11')
    const promotions = g.getLegalMoves().filter(m => m.from === at('c11') && m.to === at('c12')).map(m => m.promotion).sort()
    expect(promotions).toEqual(['eagle', 'lion', 'queen'])
  })

  it('the King\'s first move may be a non-capturing leap of two squares, the Knight\'s included', () => {
    // From g1 every other square two away is taken; h1 is an ordinary step.
    const g = game('metamachy')
    expect(targets(g, 'g1')).toEqual(['e1', 'h1', 'i1'])
  })

  it('the leap may not pass a square the King could not step to, nor leave check', () => {
    // The Rook on f8 holds the f-file: e1 passes f1, and e2 passes f1 and f2,
    // all attacked; i1 passes h1, which is not.
    const g = game('metamachy', '11k/12/12/12/5r6/12/12/12/12/12/12/6K5')
    const leaps = targets(g, 'g1').filter(to => distant('g1', to))
    expect(leaps).toContain('i1')
    expect(leaps).not.toContain('e1')
    expect(leaps).not.toContain('e2')
    // The Bishop on h4 attacks f2 alone. The leap to e3 passes only f2 and is
    // barred; the Knight's leap to f3 may pass g2 instead, so it stands.
    const bishop = game('metamachy', '11k/12/12/12/12/12/12/12/7b4/12/12/6K5')
    const around = targets(bishop, 'g1').filter(to => distant('g1', to))
    expect(around).toContain('f3')
    expect(around).not.toContain('e3')
    const checked = game('metamachy', '11k/12/12/12/6r5/12/12/12/12/12/12/6K5')
    expect(targets(checked, 'g1').filter(to => distant('g1', to))).toEqual([])
  })
})

// Vierschach (engine#217), from Jörg Knappen's page,
// chessvariants.com/multiplayer.dir/vierschach.html, as captured 2026-12-04.
// Seats: 0 White A (south), 1 Black A (north), 2 Black B (east), 3 White B (west).
describe('Vierschach', () => {
  const F = 'abcdefghiklmno'
  const at = (s) => (14 - Number(s.slice(1))) * 14 + F.indexOf(s[0])
  const nm = (i) => F[i % 14] + (14 - Math.floor(i / 14))
  const arm = (r, c) => (r < 3 || r > 10) && (c < 3 || c > 10)
  // A position from { square: symbol }, voids counted like the setup string.
  const position = (pieces) => {
    const rows = []
    for (let r = 0; r < 14; r++) {
      const out = []
      let run = 0
      for (let c = 0; c < 14; c++) {
        const p = pieces[F[c] + (14 - r)]
        if (p && !arm(r, c)) { if (run) out.push(run); run = 0; out.push(p) } else run++
      }
      if (run) out.push(run)
      rows.push(out.join(','))
    }
    return rows.join('/')
  }
  const play = (g, from, to) => {
    const m = g.getLegalMoves().find(m => m.from === at(from) && m.to === at(to))
    expect(m).toBeDefined()
    g.applyMove(m)
  }

  it('"The Batting Order: White A -- Black A -- White B -- Black B"', () => {
    const g = game('vierschach')
    const seats = []
    for (let k = 0; k < 5; k++) {
      seats.push(g.getState().players.currentIndex)
      const pawn = g.getLegalMoves().find(m => g.getState().slice.board[m.from].type === 'pawn')
      g.applyMove(pawn)
    }
    expect(seats).toEqual([0, 1, 3, 2, 0])
  })

  it('"the first King can just be captured like any other piece", and its army plays on', () => {
    const g = game('vierschach', position({ e1: 'rK', h2: 'rP', e10: 'yR', g14: 'yK', a7: 'bK', o7: 'gK' }))
    // White A ignores the Rook on its King: no check while White B has a King.
    play(g, 'h2', 'h3')
    play(g, 'e10', 'e1')
    expect(g.getState().slice.board[at('e1')]).toMatchObject({ type: 'rook', owner: 1 })
    expect(g.checkWin()).toBe(null)
    play(g, 'a7', 'a6')
    play(g, 'o7', 'o6')
    expect(g.getState().players.currentIndex).toBe(0)
    play(g, 'h3', 'h4')
  })

  it('"to checkmate the second King of the other team"', () => {
    // White A's King is gone. Black A's Rook comes to a10: White B's King on
    // a4 cannot reach a5, b4 or b5, and White B plays next.
    const g = game('vierschach', position({ h2: 'rP', d10: 'yR', b11: 'yR', g14: 'yK', a4: 'bK', o7: 'gK' }))
    play(g, 'h2', 'h3')
    play(g, 'd10', 'a10')
    expect(g.checkWin()).toEqual({ team: [1, 2] })
  })

  it('"until the allied King is also taken": a team with no King has lost', () => {
    // White B's last King on a4 stands attacked; White A, with no King, moves
    // first and need not save it. Black A takes it.
    const g = game('vierschach', position({ h2: 'rP', a10: 'yR', g14: 'yK', a4: 'bK', o7: 'gK' }))
    play(g, 'h2', 'h3')
    play(g, 'a10', 'a4')
    expect(g.checkWin()).toEqual({ team: [1, 2] })
  })

  it('a King attacked while its partner\'s King stands is not mated', () => {
    const g = game('vierschach', position({ h2: 'rP', e1: 'rK', d10: 'yR', b11: 'yR', g14: 'yK', a4: 'bK', o7: 'gK' }))
    g.applyMove(g.getLegalMoves().find(m => m.from === at('e1')))
    play(g, 'd10', 'a10')
    // White B's King is in check, but White A's King still stands: not mate.
    expect(g.checkWin()).toBe(null)
  })

  it('an army whose King has gone and that cannot move sits out its turns', () => {
    const g = game('vierschach', position({ h2: 'rP', h4: 'yP', g14: 'yK', a7: 'bK', o7: 'gK' }))
    play(g, 'h2', 'h3')
    play(g, 'g14', 'g13')
    play(g, 'a7', 'a6')
    play(g, 'o7', 'o6')
    expect(g.checkWin()).toBe(null)
    expect(g.getState().players.eliminated).toContain(0)
    expect(g.getState().players.currentIndex).toBe(1)
  })

  it('"Castling: Allowed in both directions", for all four armies', () => {
    const g = game('vierschach', position({ d1: 'rR', g1: 'rK', l1: 'rR', d14: 'yR', g14: 'yK', l14: 'yR', a11: 'bR', a7: 'bK', a4: 'bR', o11: 'gR', o7: 'gK', o4: 'gR' }))
    const castles = {}
    for (let k = 0; k < 4; k++) {
      const seat = g.getState().players.currentIndex
      const moves = g.getLegalMoves()
      castles[seat] = moves.filter(m => m.castle).map(m => nm(m.to)).sort()
      g.applyMove(moves.find(m => !m.castle && g.getState().slice.board[m.from].type === 'king'))
    }
    expect(castles).toEqual({ 0: ['e1', 'i1'], 1: ['e14', 'i14'], 2: ['o5', 'o9'], 3: ['a5', 'a9'] })
  })

  it('White A\'s pawn on l2 is taken en passant by Black B\'s pawn on m4: "1. l2-l4 ... m4xl3 ep"', () => {
    const g = game('vierschach', position({ l2: 'rP', m4: 'gP', e1: 'rK', g14: 'yK', a7: 'bK', o7: 'gK' }))
    play(g, 'l2', 'l4')
    play(g, 'g14', 'g13')
    play(g, 'a7', 'a6')
    play(g, 'm4', 'l3')
    expect(g.getState().slice.board[at('l4')]).toBe(null)
  })

  it('"Pawns promote on the following fields (here for White A) a11, b11, c11 ..."', () => {
    const g = game('vierschach', position({ b10: 'rP', e1: 'rK', g14: 'yK', a7: 'bK', o7: 'gK' }))
    const promotions = g.getLegalMoves().filter(m => m.from === at('b10') && m.to === at('b11'))
    expect(promotions.length).toBeGreaterThan(1)
    expect(promotions.every(m => m.promotion)).toBe(true)
  })
})

// Hostage Chess (engine#217), from John Leslie's page,
// chessvariants.com/difftaking.dir/hostage.html, as captured 2026-12-04.
describe('Hostage Chess', () => {
  const at = (s) => (8 - Number(s[1])) * 8 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 8) + (8 - Math.floor(i / 8))
  const play = (g, from, to, extra = {}) => {
    const m = g.getLegalMoves().find(m => m.from === at(from) && m.to === at(to) &&
      Object.entries(extra).every(([k, v]) => m[k] === v))
    expect(m).toBeDefined()
    g.applyMove(m)
  }
  const withPrisons = (g, prisons, hands = [[], []], currentIndex = 0) =>
    g.loadState({ slice: { ...g.getState().slice, prisons, hands }, players: { currentIndex } })

  it('"Captured men ... are held hostage in the prison of whoever captured them"', () => {
    const g = game('hostage-chess', '4k3/8/3p4/8/4N3/8/8/4K3')
    play(g, 'e4', 'd6')
    const slice = g.getState().slice
    expect(slice.prisons).toEqual([['pawn'], []])
    expect(slice.hands).toEqual([[], []])
  })

  it('a rescue releases a hostage "of equal or greater value" and parachutes the man at once', () => {
    const g = game('hostage-chess', '4k3/8/8/8/8/8/8/4K3')
    // White holds a Black Bishop and a Black Pawn; Black holds a White Knight
    // and a White Rook.
    withPrisons(g, [['bishop', 'pawn'], ['knight', 'rook']])
    const rescues = g.getLegalMoves().filter(m => m.release !== undefined)
    const pairs = [...new Set(rescues.map(m => `${m.release}->${m.type}`))].sort()
    expect(pairs).toEqual(['bishop->knight'])
    g.applyMove(rescues.find(m => m.to === at('a3')))
    const slice = g.getState().slice
    expect(slice.board[at('a3')]).toMatchObject({ type: 'knight', owner: 0 })
    expect(slice.prisons).toEqual([['pawn'], ['rook']])
    // "placing it in your opponent's airfield. It may later be parachuted".
    expect(slice.hands).toEqual([[], ['bishop']])
    expect(g.getState().players.currentIndex).toBe(1)
    expect(g.getLegalMoves().some(m => m.action === 'drop' && m.type === 'bishop' && m.release === undefined)).toBe(true)
  })

  it('"A pawn cannot be dropped onto an eighth-rank square ... Again, it cannot be dropped onto a first-rank square"', () => {
    const g = game('hostage-chess', '4k3/8/8/8/8/8/8/4K3')
    withPrisons(g, [[], []], [['pawn'], []])
    const rows = new Set(g.getLegalMoves().filter(m => m.action === 'drop').map(m => nm(m.to)[1]))
    expect([...rows].sort()).toEqual(['2', '3', '4', '5', '6', '7'])
  })

  it('a pawn promotes "only if your opponent\'s prison contains a queen, rook, bishop or knight", which it replaces', () => {
    const g = game('hostage-chess', '4k3/1P6/8/8/8/8/8/4K3')
    expect(g.getLegalMoves().some(m => m.from === at('b7'))).toBe(false)
    withPrisons(g, [[], ['rook', 'pawn', 'rook']])
    const choices = g.getLegalMoves().filter(m => m.from === at('b7') && m.to === at('b8')).map(m => m.promotion)
    expect(choices).toEqual(['rook'])
    play(g, 'b7', 'b8', { promotion: 'rook' })
    expect(g.getState().slice.board[at('b8')]).toMatchObject({ type: 'rook', owner: 0 })
    expect(g.getState().slice.prisons[1].sort()).toEqual(['pawn', 'pawn', 'rook'])
  })

  it('"Castling and pawn jumps from the second rank are permitted even when involving dropped men"', () => {
    // White's h1 Rook was taken; one dropped back on h1 castles with the
    // unmoved King.
    const g = game('hostage-chess', '4k2r/8/8/8/8/8/8/4K2R')
    play(g, 'h1', 'h8')
    play(g, 'e8', 'd7')
    g.loadState({ slice: { ...g.getState().slice, hands: [['rook', 'pawn'], []] }, players: { currentIndex: 0 } })
    expect(g.getLegalMoves().some(m => m.castle)).toBe(false)
    const drop = g.getLegalMoves().find(m => m.action === 'drop' && m.type === 'rook' && m.to === at('h1'))
    g.applyMove(drop)
    play(g, 'd7', 'd6')
    expect(g.getLegalMoves().some(m => m.castle && m.to === at('g1'))).toBe(true)
    // A pawn dropped on the second rank may advance two.
    g.applyMove(g.getLegalMoves().find(m => m.action === 'drop' && m.type === 'pawn' && m.to === at('b2')))
    play(g, 'd6', 'd5')
    expect(g.getLegalMoves().some(m => m.from === at('b2') && m.to === at('b4'))).toBe(true)
  })

  it('"any seventh-rank pawn of yours cannot attack the squares diagonally in front ... your opponent\'s king is not checked by the pawn"', () => {
    // The Black King on c8 stands diagonally in front of the White pawn on b7.
    // Black is not in check, so its h7 pawn may move.
    const g = game('hostage-chess', '2k5/1P5p/8/8/8/8/8/R3K3')
    withPrisons(g, [[], []], [[], []], 1)
    expect(g.getLegalMoves().some(m => m.from === at('h7'))).toBe(true)
    // "until the king moves off the square no queen, rook, bishop or knight of
    // yours can be captured": Black's Rook may not take a Rook on d8, since the
    // Rook in Black's prison would let the pawn promote onto c8. The King,
    // leaving c8, may.
    const h = game('hostage-chess', '2k4r/1P6/8/8/8/8/8/3RK3')
    play(h, 'd1', 'd8')
    expect(h.getLegalMoves().some(m => m.from === at('h8') && m.to === at('d8'))).toBe(false)
    expect(h.getLegalMoves().some(m => m.from === at('c8') && m.to === at('d8'))).toBe(true)
    // With a Bishop already in Black's prison the pawn attacks, and the King on
    // c8 is in check from the start.
    const k = game('hostage-chess', '2k5/1P6/8/8/8/8/8/4K3')
    withPrisons(k, [[], ['bishop']], [[], []], 1)
    expect(k.getLegalMoves().every(m => m.from === at('c8'))).toBe(true)
  })
})

// Chaturaji (engine#217): Raghunandana's account in H. J. R. Murray, A History
// of Chess (1913), pp. 68-75, with al-Biruni's piece values. Seats in turn
// order: 0 red (south), 1 black (west), 2 yellow (north), 3 green (east).
describe('Chaturaji', () => {
  const at = (s) => (8 - Number(s[1])) * 8 + (s.charCodeAt(0) - 97)
  const nm = (i) => String.fromCharCode(97 + i % 8) + (8 - Math.floor(i / 8))
  const position = (pieces) => {
    const rows = []
    for (let r = 0; r < 8; r++) {
      const out = []
      let run = 0
      for (let c = 0; c < 8; c++) {
        const p = pieces[String.fromCharCode(97 + c) + (8 - r)]
        if (p) { if (run) out.push(run); run = 0; out.push(p) } else run++
      }
      if (run) out.push(run)
      rows.push(out.join(','))
    }
    return rows.join('/')
  }
  const throwing = (g, value) => g.applyMove({ action: 'throw', value })
  const play = (g, from, to, extra = {}) => {
    const m = g.getLegalMoves().find(m => m.from === at(from) && m.to === at(to) &&
      Object.entries(extra).every(([k, v]) => m[k] === v))
    expect(m).toBeDefined()
    g.applyMove(m)
  }
  const piece = (g, sq) => g.getState().slice.board[at(sq)]
  // Kings on their thrones and nothing else, plus what a test adds.
  const kings = { d1: 'rK', a5: 'bK', e8: 'yK', h4: 'gK' }

  it('"place the Elephant, then the Horse, then the Boat, and then four Pawns in front" (slokas 3-5)', () => {
    const g = game('four-handed-chess')
    const army = (squares) => squares.map(sq => [piece(g, sq)?.type, piece(g, sq)?.owner])
    expect(army(['a1', 'b1', 'c1', 'd1', 'a2', 'd2'])).toEqual([['boat', 0], ['horse', 0], ['elephant', 0], ['king', 0], ['pawn', 0], ['pawn', 0]])
    expect(army(['a8', 'a7', 'a6', 'a5', 'b8', 'b5'])).toEqual([['boat', 1], ['horse', 1], ['elephant', 1], ['king', 1], ['pawn', 1], ['pawn', 1]])
    expect(army(['h8', 'g8', 'f8', 'e8', 'h7', 'e7'])).toEqual([['boat', 2], ['horse', 2], ['elephant', 2], ['king', 2], ['pawn', 2], ['pawn', 2]])
    expect(army(['h1', 'h2', 'h3', 'h4', 'g1', 'g4'])).toEqual([['boat', 3], ['horse', 3], ['elephant', 3], ['king', 3], ['pawn', 3], ['pawn', 3]])
  })

  it('"On throwing 5, play Pawn or King; if 4, the Elephant; if 3, the Horse; if 2, then the Boat must move"', () => {
    const g = game('four-handed-chess')
    expect(g.getLegalMoves()).toEqual([{ action: 'throw' }])
    throwing(g, 3)
    expect([...new Set(g.getLegalMoves().map(m => nm(m.from)))]).toEqual(['b1'])
    // The seat panel says what was thrown.
    const plugin = g.raw.registry.getPlugins().find(p => p.sliceName === 'chess')
    expect(plugin.describeSeat(g.getState().slice, 0)).toBe('0 points · threw 3: horse')
    play(g, 'b1', 'c3')
    // The turn goes round clockwise, to black on the west.
    expect(g.getState().players.currentIndex).toBe(1)
    throwing(g, 5)
    const movers = new Set(g.getLegalMoves().map(m => piece(g, nm(m.from)).type))
    expect([...movers].sort()).toEqual(['king', 'pawn'])
    // The Boat "moves aslant two squares at a time".
    const h = game('four-handed-chess', position({ ...kings, d4: 'rB', c3: 'bP' }))
    throwing(h, 2)
    expect(h.getLegalMoves().map(m => nm(m.to)).sort()).toEqual(['b2', 'b6', 'f2', 'f6'])
  })

  it('a throw no piece can use passes the turn', () => {
    // At the start the Elephant is shut in.
    const g = game('four-handed-chess')
    throwing(g, 4)
    expect(g.getState().players.currentIndex).toBe(1)
    expect(g.getLegalMoves()).toEqual([{ action: 'throw' }])
  })

  it('"the King is not obliged to move when attacked, and ... is liable to capture"; captures score al-Biruni\'s values', () => {
    const g = game('four-handed-chess', position({ ...kings, a2: 'rE', c2: 'rP' }))
    // The Elephant on a2 attacks Black's King on a5, and Red may ignore it.
    throwing(g, 5)
    play(g, 'c2', 'c3')
    throwing(g, 2)
    throwing(g, 2)
    throwing(g, 2)
    throwing(g, 4)
    play(g, 'a2', 'a5')
    expect(piece(g, 'a5')).toMatchObject({ type: 'elephant', owner: 0 })
    expect(g.getState().slice._points).toEqual([5, 0, 0, 0])
    expect(g.checkWin()).toBe(null)
    // Black, with no King, plays on.
    expect(g.getState().players.currentIndex).toBe(1)
  })

  it('Sinhasana: "If a King enters the square of another King"; taking that King there is "a double stake"', () => {
    // Green's King has left h4; Red's King on g3 steps onto Green's throne.
    const g = game('four-handed-chess', position({ g3: 'rK', a5: 'bK', e8: 'yK', f6: 'gK' }))
    throwing(g, 5)
    play(g, 'g3', 'h4')
    expect(g.checkWin()).toBe(0)
    expect(g.getState().slice._victory).toEqual({ seat: 0, form: 'sinhasana', stake: 1 })
    const h = game('four-handed-chess', position({ g3: 'rK', a5: 'bK', e8: 'yK', h4: 'gK' }))
    throwing(h, 5)
    play(h, 'g3', 'h4')
    expect(h.getState().slice._victory).toEqual({ seat: 0, form: 'sinhasana', stake: 2 })
  })

  it('"If the King mounts his ally\'s throne, he gains a Sinhasana, and takes over the command of both armies"', () => {
    // Red and Yellow are allies; Yellow's King has left e8.
    const g = game('four-handed-chess', position({ d7: 'rK', a5: 'bK', c6: 'yK', h7: 'yP', f7: 'yP', h4: 'gK' }))
    throwing(g, 5)
    play(g, 'd7', 'e8')
    expect(g.getState().slice._victory).toBeUndefined()
    const players = g.getState().players
    expect(players.eliminated).toContain(2)
    expect(players.controlledBy).toEqual({ 2: 0 })
    // Black and Green take their turns; then Red moves Yellow's men too.
    throwing(g, 3)
    throwing(g, 3)
    expect(g.getState().players.currentIndex).toBe(0)
    throwing(g, 5)
    // Yellow's Pawn still runs south; the armies under one command do not
    // take each other.
    expect(g.getLegalMoves().some(m => m.from === at('h7') && m.to === at('h6'))).toBe(true)
    expect(g.getLegalMoves().some(m => m.from === at('e8') && m.to === at('f7'))).toBe(false)
  })

  it('Chaturaji: "If you still keep your own King, and take the other Kings"; the last taken by an Elephant, a single stake', () => {
    const start = { d1: 'rK', c3: 'rE', a5: 'bK', e8: 'yK', c6: 'gK' }
    const g = game('four-handed-chess', position(start))
    // Red has already taken Black's and Yellow's Kings with its King.
    const taken = [{ type: 'king', owner: 1, byRoyal: true, onThrone: false }, { type: 'king', owner: 2, byRoyal: true, onThrone: false }]
    const board = g.getState().slice.board.slice()
    board[at('a5')] = null
    board[at('e8')] = null
    g.loadState({ slice: { ...g.getState().slice, board, _taken: [taken, [], [], []] }, players: { currentIndex: 0 } })
    throwing(g, 4)
    play(g, 'c3', 'c6')
    expect(g.getState().slice._victory).toEqual({ seat: 0, form: 'chaturaji', stake: 1 })
    expect(g.checkWin()).toBe(0)
  })

  it('Shatpada: "to the rank of the master-piece of the file", once it is lost, with no more than two Pawns', () => {
    // Red's b-file Pawn: its master-piece is the Horse that started on b1.
    const withHorse = game('four-handed-chess', position({ ...kings, b7: 'rP', b2: 'rH' }))
    throwing(withHorse, 5)
    expect(withHorse.getLegalMoves().some(m => m.from === at('b7'))).toBe(false)
    const g = game('four-handed-chess', position({ ...kings, b7: 'rP' }))
    throwing(g, 5)
    expect(g.getLegalMoves().filter(m => m.from === at('b7')).map(m => m.promotion)).toEqual(['horse'])
    // "if the player has three Pawns left ... he cannot take Shatpada".
    const three = game('four-handed-chess', position({ ...kings, b7: 'rP', c3: 'rP', d3: 'rP' }))
    throwing(three, 5)
    expect(three.getLegalMoves().some(m => m.from === at('b7'))).toBe(false)
    // "not allowed on the squares originally occupied by King or Elephant": a
    // capture onto f8, Yellow's Elephant's square, cannot be made.
    const barred = game('four-handed-chess', position({ ...kings, e7: 'rP', f8: 'yH' }))
    throwing(barred, 5)
    expect(barred.getLegalMoves().some(m => m.from === at('e7') && m.to === at('f8'))).toBe(false)
  })

  it('"if he has beside the Boat only one Pawn ... no square matters to him", and he may become any piece', () => {
    const g = game('four-handed-chess', position({ a8: undefined, h7: 'rP', a3: 'rB', a5: 'bK', e8: 'yK', h4: 'gK' }))
    throwing(g, 5)
    const promotions = g.getLegalMoves().filter(m => m.from === at('h7') && m.to === at('h8')).map(m => m.promotion).sort()
    expect(promotions).toEqual(['boat', 'elephant', 'horse', 'king'])
  })

  it('Vrihannauka: a Boat completing a square of the four Boats "obtains all four ships"', () => {
    const g = game('four-handed-chess', position({ ...kings, b2: 'rB', c5: 'bB', d5: 'yB', c4: 'gB' }))
    throwing(g, 2)
    play(g, 'b2', 'd4')
    for (const sq of ['c5', 'd5', 'c4']) expect(piece(g, sq)).toBe(null)
    expect(piece(g, 'd4')).toMatchObject({ type: 'boat', owner: 0 })
    expect(g.getState().slice._points[0]).toBe(6)
  })
})

// Tamerlane (engine#217): Shatranj al-Kabir in H. J. R. Murray, A History of
// Chess (1913), pp. 344-5, arranged as RAS (1). Files a-k are columns 1-11;
// White's citadel is to the right of k2, Black's to the left of a9.
describe('Tamerlane', () => {
  const COLS = 13
  const at = (s) => {
    if (s === 'citW') return 8 * COLS + 12
    if (s === 'citB') return 1 * COLS + 0
    return (10 - Number(s.slice(1))) * COLS + (s.charCodeAt(0) - 96)
  }
  const position = (pieces) => {
    const grid = Array.from({ length: 10 }, () => new Array(COLS).fill(null))
    for (const [sq, sym] of Object.entries(pieces)) {
      if (!sym) continue
      const i = at(sq)
      grid[Math.floor(i / COLS)][i % COLS] = sym
    }
    return grid.map(row => {
      const out = []
      let run = 0
      for (const p of row) {
        if (p) { if (run) out.push(run); run = 0; out.push(p) } else run++
      }
      if (run) out.push(run)
      return out.join(',')
    }).join('/')
  }
  const piece = (g, sq) => g.getState().slice.board[at(sq)]
  const movesFrom = (g, sq) => g.getLegalMoves().filter(m => m.from === at(sq))
  const play = (g, from, to, extra = {}) => {
    const m = g.getLegalMoves().find(m => m.from === at(from) && m.to === at(to) &&
      Object.entries(extra).every(([k, v]) => m[k] === v))
    expect(m).toBeDefined()
    g.applyMove(m)
  }
  const kings = { f2: 'K', f9: 'k' }

  it('RAS (1): "Kf2, Qe2, Wg2 ... PPa3 ... KPf3"; "The opponent\'s men are arranged precisely similarly from his point of view, e.g. PPk8"', () => {
    const g = game('tamerlane')
    const t = (sq) => [piece(g, sq)?.type, piece(g, sq)?.owner]
    expect(t('f2')).toEqual(['king', 0])
    expect(t('e2')).toEqual(['fers', 0])
    expect(t('g2')).toEqual(['wazir', 0])
    expect(t('a1')).toEqual(['elephant', 0])
    expect(t('e1')).toEqual(['dabbaba', 0])
    expect(t('a3')).toEqual(['pawn_pawns', 0])
    expect(t('f3')).toEqual(['pawn_king', 0])
    expect(t('k3')).toEqual(['pawn_rook', 0])
    // Black turned round: its Firzan on g9 and Wazir on e9.
    expect(t('f9')).toEqual(['king', 1])
    expect(t('g9')).toEqual(['fers', 1])
    expect(t('e9')).toEqual(['wazir', 1])
    expect(t('k8')).toEqual(['pawn_pawns', 1])
    expect(t('j8')).toEqual(['pawn_dabbaba', 1])
    expect(piece(g, 'citW')).toBe(null)
    expect(piece(g, 'citB')).toBe(null)
  })

  it('"their promotion was restricted to the rank with which they were associated by name"; the King\'s Pawn becomes the Prince', () => {
    const g = game('tamerlane', position({ ...kings, c9: 'RP', h9: 'KP' }))
    expect(movesFrom(g, 'c9').map(m => m.promotion)).toEqual(['rook'])
    expect(movesFrom(g, 'h9').map(m => m.promotion)).toEqual(['prince'])
  })

  it('the Pawns\' Pawn "remained there as a dummy Pawn, immune from capture"', () => {
    const g = game('tamerlane', position({ ...kings, b9: 'PP', c4: 'r' }))
    play(g, 'b9', 'b10')
    expect(piece(g, 'b10')).toMatchObject({ type: 'pawn_pawns', owner: 0, dummy: true })
    // Black's Rook cannot take it.
    const h = game('tamerlane', position({ ...kings, b10: 'PP', b4: 'r' }))
    const board = h.getState().slice.board.slice()
    board[at('b10')] = { ...board[at('b10')], dummy: true }
    h.loadState({ slice: { ...h.getState().slice, board }, players: { currentIndex: 1 } })
    expect(movesFrom(h, 'b4').some(m => m.to === at('b10'))).toBe(false)
  })

  it('"to fork two of the opponent\'s pieces ... if this square was occupied by any piece whatever of either colour he could remove it"', () => {
    const g = game('tamerlane', position({ ...kings, b10: 'PP', c6: 'n', e6: 'r', d5: 'N' }))
    const board = g.getState().slice.board.slice()
    board[at('b10')] = { ...board[at('b10')], dummy: true }
    g.loadState({ slice: { ...g.getState().slice, board }, players: { currentIndex: 0 } })
    const places = g.getLegalMoves().filter(m => m.place)
    // d5 attacks c6 and e6; White's own Knight there is removed. b5 attacks
    // only the Knight on c6, which has a retreat.
    expect(places.map(m => m.to)).toContain(at('d5'))
    expect(places.map(m => m.to)).not.toContain(at('b5'))
    // "or to attack a piece which had no retreat open": Black's Elephant on
    // a10 has one leap, to c8, and its own Pawn stands there.
    const h = game('tamerlane', position({ ...kings, k10: 'PP', a10: 'e', c8: 'p' }))
    const hb = h.getState().slice.board.slice()
    hb[at('k10')] = { ...hb[at('k10')], dummy: true }
    h.loadState({ slice: { ...h.getState().slice, board: hb }, players: { currentIndex: 0 } })
    expect(h.getLegalMoves().filter(m => m.place).map(m => m.to)).toContain(at('b9'))
    play(g, 'b10', 'd5', { place: true })
    expect(piece(g, 'd5')).toMatchObject({ type: 'pawn_pawns', owner: 0, stage: 2 })
    expect(piece(g, 'd5').dummy).toBeUndefined()
    expect(piece(g, 'b10')).toBe(null)
  })

  it('"He now became King\'s Pawn, and was placed upon that Pawn\'s original square"; then "Shah masnu\'a", and "The original KP became Shahzada"', () => {
    const g = game('tamerlane', position({ ...kings, d9: 'PP', g5: 'KP' }))
    const board = g.getState().slice.board.slice()
    board[at('d9')] = { ...board[at('d9')], stage: 2 }
    g.loadState({ slice: { ...g.getState().slice, board }, players: { currentIndex: 0 } })
    play(g, 'd9', 'd10')
    expect(piece(g, 'd10')).toBe(null)
    expect(piece(g, 'f3')).toMatchObject({ type: 'pawn_king', owner: 0, stage: 3 })
    const h = game('tamerlane', position({ ...kings, d9: 'KP', g5: 'KP' }))
    const b2 = h.getState().slice.board.slice()
    b2[at('d9')] = { ...b2[at('d9')], stage: 3 }
    h.loadState({ slice: { ...h.getState().slice, board: b2 }, players: { currentIndex: 0 } })
    play(h, 'd9', 'd10', { promotion: 'adventitious' })
    expect(piece(h, 'd10')).toMatchObject({ type: 'adventitious', owner: 0 })
    expect(piece(h, 'g5')).toMatchObject({ type: 'prince', owner: 0 })
  })

  it('"he could (once only) change places with another of his pieces when so checked"', () => {
    const g = game('tamerlane', position({ j1: 'K', b3: 'R', f9: 'k', h6: 'r', a10: 'e' }))
    play(g, 'b3', 'b9')
    const swaps = g.getLegalMoves().filter(m => m.swap)
    expect(swaps.map(m => m.to)).toContain(at('h6'))
    play(g, 'f9', 'h6', { swap: true })
    expect(piece(g, 'h6')).toMatchObject({ type: 'king', owner: 1 })
    expect(piece(g, 'f9')).toMatchObject({ type: 'rook', owner: 1 })
    // Checked again: once only.
    play(g, 'b9', 'b6')
    expect(g.getLegalMoves().length).toBeGreaterThan(0)
    expect(g.getLegalMoves().some(m => m.swap)).toBe(false)
  })

  it('"or staled": a stalemated King may change places; with none to make, stalemate loses', () => {
    // Black's King on a10 has no square; its Pawn on a5 is blocked.
    const g = game('tamerlane', position({ f2: 'K', b6: 'R', h3: 'R', a10: 'k', a5: 'p', a4: 'P' }))
    play(g, 'h3', 'h9')
    expect(g.checkWin()).toBe(null)
    expect(g.getLegalMoves().map(m => [m.from, m.to, !!m.swap])).toEqual([[at('a10'), at('a5'), true]])
    // "The player who found himself in this predicament was held to have lost".
    const h = game('tamerlane', position({ f2: 'K', b6: 'R', h3: 'R', a10: 'k' }))
    play(h, 'h3', 'h9')
    expect(h.checkWin()).toBe(0)
  })

  it('"if a player could reach the citadel in his opponent\'s half of the board the game was drawn, unless that square were occupied by the shah masnu\'a"', () => {
    const g = game('tamerlane', position({ a9: 'K', h4: 'k' }))
    play(g, 'a9', 'citB')
    expect(g.checkWin()).toBe('draw')
    const h = game('tamerlane', position({ a9: 'K', h4: 'k', citB: 'a' }))
    expect(movesFrom(h, 'a9').some(m => m.to === at('citB'))).toBe(false)
  })
})
