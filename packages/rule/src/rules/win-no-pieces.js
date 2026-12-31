import { boardPieces } from '../board-pieces.js'

// A player left without pieces has won, or has lost.
//
// One rule for every game decided by what a side has left: Horde's White
// wiped out, the antichess family's player who has given everything away,
// Atomic's and Benedict's King gone, tafl's King captured, Djambi's last
// chief standing, Maharaja's Amazon taken, Extinction's lost piece type, and
// Codrus, where losing your King wins.
//
//   outcome   'loses' (the default) or 'wins': what being without means
//   piece     the pieces that count: a type, or a list of types (default:
//             every piece)
//   missing   with a list: 'all' (the default) - a seat is without when it has
//             none of them; 'any' - when it has lost every piece of any one
//             (Extinction)
//   seats     the seats the rule applies to (default: every seat): Maharaja's
//             Black, an ordinary army, is beaten by checkmate, not this rule
//   fewerThan how few pieces count as being without: a number, or one per
//             seat where 0 means the seat is not subject (Asalto: the
//             garrison is beaten below nine, [0, 9]). Default 1
//
// What the game may supply:
//
//   cells(state)   the occupied cells, as [cell, piece] pairs (default:
//                  state.board, an array or an object)
//
// With 'wins' it also tells the AI to shed pieces (`evaluate`): each piece
// that counts is worth SHED to the other side, and having none is worth
// EMPTIED (the antichess family). Where every piece counts, a family's
// material count points the other way, so the rule's reading replaces it
// (`replacesEvaluator`): added to it, giving away a Queen had still scored
// as a loss of 700. With 'loses', keeping pieces is what any material count
// already rewards, so it adds nothing.
//
// With 'wins', the first seat without wins. With 'loses', the game ends when
// one seat alone is left with pieces, which wins, or when none is, a draw:
// Atomic's capture next to both Kings blows up both.

function settingsOf(config) {
  const outcome = config.outcome || 'loses'
  if (outcome !== 'wins' && outcome !== 'loses') throw new Error(`win.no-pieces: outcome must be "wins" or "loses", not "${outcome}"`)
  const missing = config.missing || 'all'
  if (missing !== 'all' && missing !== 'any') throw new Error(`win.no-pieces: missing must be "all" or "any", not "${missing}"`)
  const types = config.piece === undefined || config.piece === null ? null : [].concat(config.piece)
  const floorFor = (seat) => (Array.isArray(config.fewerThan) ? Number(config.fewerThan[seat]) || 0 : config.fewerThan ?? 1)
  return { outcome, missing, types, floorFor }
}

// Who has won, given the seats at the table: a seat, 'draw', or null. Exported
// for a game that decides its ending inside its own move, as hop does, so the
// test is written once.
export function piecesOutcome(state, playerCount, config, settings = settingsOf(config)) {
  const { outcome, missing, types, floorFor } = settings
  function without(seat) {
    const mine = (config.cells || boardPieces)(state).filter(([, piece]) => piece && piece.owner === seat)
    if (types && missing === 'any') return types.some(type => !mine.some(([, piece]) => piece.type === type))
    const counted = types ? mine.filter(([, piece]) => types.includes(piece.type)) : mine
    return counted.length < floorFor(seat)
  }
  const all = Array.from({ length: playerCount || 2 }, (_, seat) => seat)
  const subject = all.filter(seat => (!config.seats || config.seats.includes(seat)) && floorFor(seat) > 0)
  const out = subject.filter(without)
  if (!out.length) return null
  if (outcome === 'wins') return out[0]
  const standing = all.filter(seat => !out.includes(seat))
  if (standing.length === 1) return standing[0]
  return standing.length === 0 ? 'draw' : null
}

const SHED = 200
const EMPTIED = 100000

export function createNoPiecesWinRule(config = {}) {
  const settings = settingsOf(config)

  return {
    id: 'win.no-pieces',
    description: 'A player left without pieces, or without a kind of piece, has won or lost.',
    replacesEvaluator: settings.outcome === 'wins' && !settings.types,
    category: 'terminal',
    requires: [],
    topologyNeeds: [],

    configSchema: {
      outcome: { type: 'string', default: 'loses' },
      piece: { type: 'string', default: null },
      missing: { type: 'string', default: 'all' },
      seats: { type: 'array', default: null },
      fewerThan: { type: 'number', default: 1 },
      cells: { type: 'function', default: null },
    },

    hooks: {
      evaluate(state, ctx) {
        if (settings.outcome !== 'wins') return 0
        let mine = 0, theirs = 0
        for (const [, piece] of (config.cells || boardPieces)(state)) {
          if (!piece || piece.owner === undefined || piece.owner === null) continue
          if (settings.types && !settings.types.includes(piece.type)) continue
          if (piece.owner === ctx.playerIndex) mine++
          else theirs++
        }
        return mine === 0 ? EMPTIED : (theirs - mine) * SHED
      },

      checkWin(state, ctx) {
        return piecesOutcome(state, ctx.playerCount, config, settings)
      },
    },
  }
}
