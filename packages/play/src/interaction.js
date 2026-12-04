const models = new Map()
const familyInteractions = new Map()

export function registerInteractionModel(name, model) {
  models.set(name, model)
}

export function registerFamilyInteraction(family, interactionName) {
  familyInteractions.set(family, interactionName)
}

// Strict. This used to fall back to the move model for any name it did not
// recognise, so mancala's `interaction = 'select'` - a model nobody had
// registered - silently became the move model, which wants a from and a to.
// A sowing game has neither, so every click on every pit did nothing at all,
// and no warning fired because a name HAD been declared. It just pointed at
// nothing. Callers that want a default ask for one.
export function getInteractionModel(name) {
  return models.get(name) || null
}

export function listInteractionModels() {
  return [...models.keys()]
}

function sameCell(a, b) {
  return a !== null && a !== undefined && String(a) === String(b)
}

// The cell a player clicks to make a move. Almost always where the piece
// lands; a capture from afar lands nowhere - Gygax Chess's Dragon takes a piece
// on the board below and stays where it is - so its move is its victim's cell.
// Asked by shape, so the next piece that captures without moving needs nothing.
export function clickCellOf(move) {
  if (!move) return undefined
  if (move.from !== undefined && move.to === move.from && move.captured !== undefined && move.captured !== null) {
    return move.captured
  }
  return move.to !== undefined ? move.to : move.coord
}

function isBoardMove(move) {
  return move && move.from !== undefined && move.to !== undefined
}

// When one from-and-to has several legal moves behind it, the player is being
// asked something and the interface has to ask it.
//
// This used to look only for `promotion`. Closing a mill in morris offers one
// move per enemy piece that may be removed, all with the same from and to and
// differing only in `remove`, so the interface silently took the first: the
// player closed a mill and a piece they did not choose disappeared. Whichever
// single field the candidates differ in is the question being asked.
//
// A castling move carries `castle` and `rookFrom` beside `rookTo`, and an
// ordinary King step to the same square carries none of them, so the two
// differed in three fields and the interface took the first without asking.
// Where the Rook lands is the question; that it is a castling, and which Rook,
// follow from it.
const NEVER_A_CHOICE = new Set(['from', 'to', 'action', 'coord', 'captures', 'wouldCapture', 'castle', 'rookFrom'])

export function disambiguatingKey(candidates) {
  const keys = new Set()
  for (const candidate of candidates) for (const key of Object.keys(candidate)) keys.add(key)
  const varying = []
  for (const key of keys) {
    if (NEVER_A_CHOICE.has(key)) continue
    const seen = new Set(candidates.map(c => JSON.stringify(c[key] ?? null)))
    if (seen.size > 1) varying.push(key)
  }
  // Exactly one open question can be asked as one question. More than one and
  // the interface does not know what to call them, so it stays out of the way.
  return varying.length === 1 ? varying[0] : null
}

const moveModel = {
  name: 'move',
  needsSelection: true,

  targetsFor(pos, moves) {
    return moves.filter(m => sameCell(m.from, pos))
  },

  handleClick(pos, ctx) {
    const { selected, moves, getOwnerAt, playerIndex } = ctx

    if (selected !== null && selected !== undefined) {
      const candidates = moves.filter(m => sameCell(m.from, selected) && sameCell(clickCellOf(m), pos))
      if (candidates.length > 1) {
        const choiceKey = disambiguatingKey(candidates)
        if (choiceKey) {
          const choices = [...new Set(candidates.map(m => m[choiceKey]))]
          return { type: 'choice', choiceKey, choices, candidates }
        }
        return { type: 'move', move: candidates[0] }
      }
      if (candidates.length === 1) {
        return { type: 'move', move: candidates[0] }
      }
    }

    // A legal move that names a cell and no origin is an action ON that cell
    // rather than a move of a piece FROM it - turning a face-down piece over in
    // Banqi, where the opening position offers nothing else. It commits on the
    // click, because there is nothing to select first. Asked by shape, so a
    // later game with its own single-cell action needs no change here.
    const direct = moves.filter(m => m.from === undefined && m.to !== undefined && sameCell(m.to, pos))
    if (direct.length === 1) return { type: 'move', move: direct[0] }

    const owner = getOwnerAt(pos)
    if (owner !== null && owner === playerIndex && moves.some(m => sameCell(m.from, pos))) {
      return { type: 'select', pos }
    }
    return { type: 'deselect' }
  },
}

const placeModel = {
  name: 'place',
  needsSelection: false,

  targetsFor() {
    return []
  },

  handleClick(pos, ctx) {
    const { moves } = ctx
    const candidates = moves.filter(m => sameCell(m.coord, pos) || (!isBoardMove(m) && sameCell(m.to, pos)))
    if (candidates.length === 1) return { type: 'move', move: candidates[0] }
    if (candidates.length > 1) {
      // Placing the ninth man can close a mill, and closing a mill is a
      // question: which of the opponent's pieces comes off. Taking the first
      // candidate answered it for the player.
      const choiceKey = disambiguatingKey(candidates)
      if (choiceKey) {
        const choices = [...new Set(candidates.map(m => m[choiceKey]))]
        return { type: 'choice', choiceKey, choices, candidates }
      }
      return { type: 'move', move: candidates[0] }
    }
    return { type: 'reject', reason: 'illegal' }
  },
}

const chainModel = {
  name: 'chain',
  needsSelection: true,

  targetsFor(pos, moves) {
    return moves.filter(m => sameCell(m.from, pos))
  },

  handleClick(pos, ctx) {
    const { selected, moves, getOwnerAt, playerIndex, chainAnchor } = ctx

    if (chainAnchor !== null && chainAnchor !== undefined) {
      const continuations = moves.filter(m => sameCell(m.from, chainAnchor) && sameCell(m.to, pos))
      if (continuations.length > 0) {
        return { type: 'move', move: continuations[0], continuesChain: true }
      }
      return { type: 'reject', reason: 'must-continue-chain' }
    }

    return moveModel.handleClick(pos, ctx)
  },
}

const dropModel = {
  name: 'drop',
  needsSelection: true,

  targetsFor(pos, moves) {
    return moves.filter(m => sameCell(m.from, pos))
  },

  handleClick(pos, ctx) {
    const { dropType, moves } = ctx

    if (dropType) {
      const drops = moves.filter(m => m.drop === dropType && sameCell(m.to, pos))
      if (drops.length > 0) return { type: 'move', move: drops[0], clearsDrop: true }
      return { type: 'reject', reason: 'illegal-drop', clearsDrop: true }
    }

    return moveModel.handleClick(pos, ctx)
  },

  handleHandClick(pieceType, ctx) {
    const { moves } = ctx
    const available = moves.some(m => m.drop === pieceType)
    if (!available) return { type: 'reject', reason: 'no-drops' }
    return { type: 'arm-drop', dropType: pieceType }
  },
}


// One click is the whole move. A sowing game has no from-and-to: you choose a
// pit and its seeds go round. Mancala declared `interaction = 'select'` and no
// model of that name existed, so `interactionModelFor` returned undefined, the
// controller had no model to consult, and not one click on the board did
// anything at all.
const selectModel = {
  name: 'select',
  needsSelection: false,

  targetsFor(pos, moves) {
    return moves.filter(m => sameCell(m.to, pos) || sameCell(m.coord, pos))
  },

  handleClick(pos, ctx) {
    const { moves } = ctx
    const candidates = moves.filter(m => sameCell(m.to, pos) || sameCell(m.coord, pos))
    if (candidates.length === 0) return { type: 'reject', reason: 'illegal' }
    return { type: 'move', move: candidates[0] }
  },
}

registerInteractionModel('move', moveModel)
registerInteractionModel('place', placeModel)
registerInteractionModel('chain', chainModel)
registerInteractionModel('drop', dropModel)
// The board is not where the turn starts. Landlords rolls before anyone moves,
// so a click on the track means "take the action that is waiting". It declared
// `interaction = 'roll'` with no such model registered, and silently got the
// move model, which wants a from and a to.
const rollModel = {
  name: 'roll',
  needsSelection: false,
  targetsFor() { return [] },
  handleClick(pos, ctx) {
    const pending = (ctx.moves || []).find(m => m.action && m.to === undefined && m.from === undefined)
    if (pending) return { type: 'move', move: pending }
    const onCell = (ctx.moves || []).filter(m => sameCell(m.to, pos) || sameCell(m.coord, pos))
    if (onCell.length) return { type: 'move', move: onCell[0] }
    return { type: 'reject', reason: 'illegal' }
  },
}

registerInteractionModel('select', selectModel)
registerInteractionModel('roll', rollModel)

// A hand of cards, not a board (engine#176). What is clicked is a card id. A
// turn with nothing to choose - War's turning the cards over - is taken by any
// click; a turn where every move is one card played is that card; otherwise
// the card is picked, to be played with others once the set is made.
const cardsModel = {
  name: 'cards',
  needsSelection: true,
  targetsFor() { return [] },
  handleClick(pos, ctx) {
    const moves = ctx.moves || []
    const holds = (m) => Array.isArray(m.cards) && m.cards.includes(pos)
    if (moves.length && moves.every(m => !Array.isArray(m.cards) && m.value === undefined)) return { type: 'move', move: moves[0] }
    if (moves.length && moves.every(m => m.action === 'play' && Array.isArray(m.cards) && m.cards.length === 1)) {
      // One card can be more than one move - an eight names a suit, a tile
      // goes on either end - and then the player chooses which.
      const candidates = moves.filter(holds)
      if (candidates.length > 1) return { type: 'choice', candidates }
      return candidates.length ? { type: 'move', move: candidates[0] } : { type: 'reject', reason: 'illegal' }
    }
    // A card that goes somewhere - onto a column, a foundation, a free cell -
    // is moved by clicking it, and where more than one place will take it the
    // player chooses which.
    const going = moves.filter(holds)
    if (going.length && going.every(m => m.to !== undefined && m.cards.length === 1)) {
      return going.length > 1 ? { type: 'choice', candidates: going } : { type: 'move', move: going[0] }
    }
    return going.length ? { type: 'select', pos } : { type: 'reject', reason: 'illegal' }
  },
}

registerInteractionModel('cards', cardsModel)

// A family declares one interaction model, and some families need more than
// one over the course of a game.
//
// Morris places nine men and then moves them. Its declared model is `place`,
// which matches a move of the shape `{action, to}` and rejects anything with a
// `from`. So the moment the last man went down and the moves became
// `{action:'move', from, to}`, every click on the board was rejected and the
// human player had no legal way to continue. The board was fine, the engine was
// fine, the moves were there, and the game could not be played past move
// eighteen.
//
// The model a click needs is a property of the moves on offer, not of the
// family name. A declared model that cannot express the current moves is
// upgraded to one that can.
export function modelForMoves(declared, moves) {
  if (!moves || moves.length === 0) return declared
  let needsFrom = false
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]
    if (m.from === undefined) continue
    if (m.to === undefined && m.coord === undefined) continue
    needsFrom = true
    break
  }
  if (!needsFrom) return declared
  // `move`, `chain` and `drop` already select a source first. `place`, `select`
  // and `roll` do not, and cannot answer a from-and-to click.
  if (declared && declared.needsSelection) return declared
  return getInteractionModel('move')
}

export function interactionModelFor(family, override) {
  const name = override || familyInteractions.get(family)
  if (!name) {
    console.warn(`[interaction] Family "${family}" has no interactionModel declared. Defaulting to 'move'.`)
    return getInteractionModel('move')
  }
  const model = getInteractionModel(name)
  // Returning undefined for a name nobody registered is how mancala came to
  // have no interaction at all: every click reached a model that was not
  // there, and the board simply did not respond. Say so instead.
  if (!model) {
    throw new Error(
      `[interaction] Family "${family}" declares interaction model "${name}", which is not registered. ` +
      `Known models: ${listInteractionModels().join(', ')}.`
    )
  }
  return model
}

// Any move that names an action and no square is something the player takes
// with a button rather than a click. Hardcoding `pass` meant a game whose turn
// begins with an action - landlords rolls first - offered no way to begin it.
export function availableActions(moves) {
  const actions = []
  for (const move of moves || []) {
    if (!move.action) continue
    if (move.to !== undefined || move.from !== undefined || move.coord !== undefined) continue
    if (!actions.includes(move.action)) actions.push(move.action)
  }
  if (!actions.includes('resign')) actions.push('resign')
  return actions
}
