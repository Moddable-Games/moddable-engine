import { indexToAlgebraic } from '../../../topologies/grid/index.js'

const PIECE_SYMBOLS = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N' }

export function moveToSAN(move, board, topology, legalMoves) {
  if (!topology) return fallbackNotation(move)
  const cols = topology.cols || 8
  const rows = topology.rows || 8
  // A board that names its own files writes them (Tamerlane's x and y).
  const square = (idx) => indexToAlgebraic(idx, rows, cols, topology.files)

  if (move.action === 'drop') {
    const to = square(move.to)
    return (PIECE_SYMBOLS[move.type] || move.type[0].toUpperCase()) + '@' + to
  }
  if (move.action === 'blocker') return '🦆' + square(move.to)
  if (move.action === 'place') return (PIECE_SYMBOLS[move.type] || move.type[0].toUpperCase()) + '@' + square(move.to)
  if (move.action) return move.action

  if (move.castle) {
    const fromCol = move.from % cols
    const toCol = move.to % cols
    return toCol > fromCol ? 'O-O' : 'O-O-O'
  }

  const piece = board[move.to]
  const movedPiece = board[move.from] || piece
  const type = movedPiece ? movedPiece.type : null
  const symbol = (type && type !== 'pawn') ? (PIECE_SYMBOLS[type] || type[0].toUpperCase()) : ''
  const to = square(move.to)
  const from = square(move.from)
  const captured = move.capture || move.enPassant || (board[move.to] && board[move.to].owner !== movedPiece?.owner)
  const captureStr = captured ? 'x' : ''
  const pawnFile = (!symbol && captured) ? from[0] : ''

  let disambig = ''
  if (symbol && symbol !== 'K' && legalMoves) {
    const ambiguous = legalMoves.filter(m =>
      m.to === move.to && m.from !== move.from &&
      board[m.from] && board[m.from].type === type && board[m.from].owner === movedPiece.owner
    )
    if (ambiguous.length > 0) {
      const sameFile = ambiguous.some(m => m.from % cols === move.from % cols)
      const sameRank = ambiguous.some(m => Math.floor(m.from / cols) === Math.floor(move.from / cols))
      if (!sameFile) disambig = from[0]
      else if (!sameRank) disambig = from[1]
      else disambig = from
    }
  }

  const promo = move.promotion ? '=' + (PIECE_SYMBOLS[move.promotion] || move.promotion[0].toUpperCase()) : ''

  return symbol + disambig + pawnFile + captureStr + to + promo
}


function fallbackNotation(move) {
  if (move.action) return move.action
  return `${move.from}-${move.to}`
}
