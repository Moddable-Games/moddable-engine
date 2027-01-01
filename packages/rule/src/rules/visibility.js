import { boardPieces } from '../board-pieces.js'

// Which cells a seat can see.
//
// One rule for every game where a player does not see the whole board: Dark
// Chess and Kriegspiel, where a player sees only their own pieces, and Fog of
// War, where they also see every square their pieces can move to. Any game of
// the same shape on any board.
//
//   sees      'own' (the default): the cells holding the seat's own pieces;
//             'own-and-moves': those, and every cell they can move to
//   announce  'captures': every capture is announced to both players, with
//             its square (Kriegspiel's referee); 'captures-and-checks': those,
//             and every check with the line it is given along. What the game
//             keeps of it, and shows each seat, is the game's to say.
//
// What the game supplies:
//
//   everyCell(state)              every cell of the board
//   reach(state, cell, seat)      for 'own-and-moves': the cells the piece on
//                                 `cell` can move to
//   cells(state)                  the occupied cells, as [cell, piece] pairs
//                                 (default: state.board)
//
// The rule answers the question only. What a seat is then shown, and what it
// may try, are the game's to say: each family hides more than cells (chess:
// castling rights, the en passant square). A plugin that can hide information
// offers `withVisibility(knowledge, settings)`, and the rule registry hands it
// this rule's answer when the rule is switched on; see
// packages/game/src/rule-registry.js.
const SEES = ['own', 'own-and-moves']
const ANNOUNCES = ['captures', 'captures-and-checks']

export function createVisibilityRule(config = {}) {
  const sees = config.sees || 'own'
  if (!SEES.includes(sees)) throw new Error(`visibility: sees must be "own" or "own-and-moves", not "${sees}"`)
  const announce = config.announce || null
  if (announce !== null && !ANNOUNCES.includes(announce)) throw new Error(`visibility: announce must be one of ${ANNOUNCES.join(', ')}, not "${announce}"`)

  return {
    id: 'visibility',
    description: 'A player sees only some of the board: their own pieces, or those and where they can move.',
    category: 'visibility',
    requires: [],
    topologyNeeds: [],
    gameSupplies: ['everyCell'],
    pluginOffers: ['withVisibility'],
    // Read by the plugin's withVisibility: what a seat sees decides what it
    // may try (a seat that sees its moves has nothing to try blind).
    settings: { sees, announce },

    configSchema: {
      sees: { type: 'string', default: 'own', enum: SEES },
      announce: { type: 'string', default: null, enum: ANNOUNCES },
      everyCell: { type: 'function', default: null },
      reach: { type: 'function', default: null },
      cells: { type: 'function', default: null },
    },

    hooks: {
      // A map of every cell to 'known' or 'unknown', for `seat`.
      knowledge(state, seat) {
        const known = new Map()
        for (const cell of config.everyCell(state)) known.set(cell, 'unknown')
        for (const [cell, piece] of (config.cells || boardPieces)(state)) {
          if (!piece || piece.owner !== seat) continue
          known.set(cell, 'known')
          if (sees === 'own-and-moves') for (const target of config.reach(state, cell, seat)) known.set(target, 'known')
        }
        return known
      },
    },
  }
}
