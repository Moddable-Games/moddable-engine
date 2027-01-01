import { warnUnknownConfigKeys, readTokenPositions, readTrackHoldings } from '../../../core/index.js'
import BOARDS from '../../../../data/landlords-game-boards.json' with { type: 'json' }
import { createRules1906, KEYS_1906 } from './rules-1906.js'
import { createRules1932, KEYS_1932 } from './rules-1932.js'

export const CONFIG_KEYS = new Set([
  'board', 'circuits', 'content', 'dice', 'jailFine', 'legacy', 'luxuryValue',
  'playerCount', 'positions', 'setup', 'startingCash', 'ticketsDrawn', 'wages',
  ...KEYS_1906, ...KEYS_1932,
])

// The Landlord's Game, Elizabeth Magie 1904, from US Patent 748,626 - the
// board Monopoly was traced from thirty years later.
//
// This file models the 1904 ruleset: two dice, wages for reaching or passing
// MOTHER EARTH, and a rule per space type. The 1906 Economic Game Company
// rules, with their auctions, houses, Chance pack and the Single Tax, are a
// game of their own in rules-1906.js, chosen by `rules: 1906`.
//
// Not modelled, and declared in the corpus rather than silently missing:
// borrowing against property, player-to-player loans, the rules for a second
// and third player occupying the same lot, and the railroad pass a double
// grants. Each needs state or a negotiation this does not carry.
export function createLandlordsPlugin(variantConfig = {}, context = {}) {
  const defaults = {
    playerCount: 2,
    board: '1904-patent',
    startingCash: 500,
    wages: 100,          // collected on reaching or passing MOTHER EARTH
    jailFine: 50,
    legacy: 100,
    luxuryValue: 60,     // a luxury ticket costs its fee and scores this at the end
    circuits: 5,         // the game ends when every player has been round five times
    ticketsDrawn: 12,    // of the 22 lot tickets, before play begins
    dice: 2,
  }

  const config = { ...defaults, ...variantConfig }
  warnUnknownConfigKeys('landlords', variantConfig, CONFIG_KEYS)

  const boardKey = config.content?.board || config.board
  const spaces = (BOARDS.boards[boardKey]?.spaces || []).slice().sort((a, b) => a.pos - b.pos)
  const size = spaces.length
  const startPos = spaces.find(s => /MOTHER EARTH|WAGES/i.test(s.name))?.pos ?? 1
  const jailPos = spaces.find(s => s.type === 'jail' || /^JAIL$/i.test(s.name))?.pos ?? null

  const at = pos => spaces.find(s => s.pos === pos) || null

  // The 1906 Economic Game Company rules, and the two variants played under
  // them, are a game of their own (rules-1906.js).
  if (String(config.rules) === '1906') return createRules1906(config, spaces, { readTokenPositions, readTrackHoldings })
  // The Landlord's Game and Prosperity, 1932 (rules-1932.js).
  if (String(config.rules) === '1932') return createRules1932(config, spaces, { readTokenPositions, readTrackHoldings })

  // The dice come from the seeded generator the game was built with, so a game
  // replays identically from its seed. Captured at init because applyMove is
  // handed the move and the state, not the services.
  let rng = null
  const currentPlayer = full => (full && full.__players ? full.__players.currentIndex : 0)

  function rollFor() {
    const die = () => 1 + Math.floor((rng ? rng.next() : 0.5) * 6)
    const values = []
    for (let i = 0; i < config.dice; i++) values.push(die())
    return values
  }

  // A roll may carry the dice it came up with. The game rolls its own, from its
  // seed; a move that says what the dice showed is played as that outcome,
  // which is how a search - or a replayed record - asks "and if it had been a
  // double?". Anything that is not a full set of die faces is ignored.
  function diceOf(move) {
    const given = move && move.dice
    if (!Array.isArray(given) || given.length !== config.dice) return null
    return given.every(v => Number.isInteger(v) && v >= 1 && v <= 6) ? [...given] : null
  }

  // Every way the dice can fall, each as likely as the others.
  function allRolls() {
    let rolls = [[]]
    for (let i = 0; i < config.dice; i++) rolls = rolls.flatMap(r => [1, 2, 3, 4, 5, 6].map(v => [...r, v]))
    return rolls
  }

  function isDouble(values) {
    return values.length === 2 && values[0] === values[1]
  }

  // Money moves between players and the Public Treasury; nothing is created
  // except wages and legacies, which come from the Wages box. Kept as one
  // helper so every payment is accounted the same way.
  function pay(state, from, amount, to = null) {
    const cash = [...state.cash]
    const paid = Math.min(cash[from], amount)
    cash[from] -= paid
    if (to !== null && to !== from) cash[to] += paid
    else if (to === null) state.treasury += paid
    return { ...state, cash, shortfall: amount - paid }
  }

  // What landing on a space does. Returns the new slice; the caller has already
  // moved the checker.
  function resolveLanding(slice, player) {
    const space = at(slice.positions[player])
    if (!space) return slice
    let next = { ...slice, cash: [...slice.cash] }

    // The board carries NO TRESPASSING twice: once as its own type, and once
    // as a corner whose role says what it does. Both send the player to jail,
    // and reading only the type meant the corner did nothing at all.
    const sendsToJail = space.type === 'go-to-jail' || space.role === 'go-to-jail'
    if (sendsToJail && jailPos !== null) {
      next.positions = [...next.positions]
      next.positions[player] = jailPos
      next.jailed = { ...next.jailed, [player]: true }
      return next
    }

    switch (space.type) {
      case 'lot': {
        const owner = next.owners[space.pos]
        if (owner === undefined || owner === null) break   // buying is a separate, optional move
        if (owner !== player) next = pay(next, player, space.rent || 0, owner)
        break
      }
      case 'necessity':
      case 'taxes':
        next = pay(next, player, space.tax || 0, null)
        break
      case 'railroad':
        next = pay(next, player, space.fare || 0, null)
        break
      case 'franchise': {
        const holder = next.charters[space.pos]
        if (holder === undefined || holder === null) next.charters = { ...next.charters, [space.pos]: player }
        else if (holder !== player) next = pay(next, player, space.fee || 0, holder)
        break
      }
      case 'legacy':
        next.cash[player] += space.receive || config.legacy
        break
      // corner spaces and the public park ask nothing; luxury is optional and
      // offered as its own move rather than charged on arrival.
      default:
        break
    }
    return next
  }

  function wealth(slice, player) {
    let total = slice.cash[player]
    for (const space of spaces) {
      if (slice.owners[space.pos] === player) total += space.price || 0
    }
    // luxuries already hold their end value, taken from the space
    total += slice.luxuries[player] || 0
    return total
  }

  // The board read for the AI: the seat's wealth, counted as the winner is,
  // against the richest of the others, with a lot owned counted above its
  // price for the rent still to come while circuits remain to be played: the
  // winning count sets a lot at its price, which makes buying it look like
  // nothing gained. Without a reading the search saw only the final count,
  // and played the 1904 game at chance against a random mover; with lots at
  // twice their price at the start, falling to their price by the last
  // circuit, it wins about 58 in 100 (a weight of 1 or 4 did worse).
  const RENT_TO_COME = 2
  function standing(slice, player) {
    const left = Math.max(0, config.circuits - (slice.circuits[player] || 0)) / Math.max(1, config.circuits)
    let owned = 0
    for (const space of spaces) if (slice.owners[space.pos] === player) owned += space.price || 0
    return wealth(slice, player) + RENT_TO_COME * left * owned
  }
  function evaluate(slice, player) {
    if (!slice || !Array.isArray(slice.cash)) return 0
    const others = slice.cash.map((_, p) => p).filter(p => p !== player).map(p => standing(slice, p))
    return standing(slice, player) - Math.max(...others)
  }

  // A small mistake, for the AI's easier levels: the cheapest lot's price,
  // where a chess evaluation's is a pawn. The search counts money.
  const lotPrices = spaces.map(space => space.price).filter(price => price > 0)
  const evaluationScale = lotPrices.length ? Math.min(...lotPrices) : 100

  return {
    sliceName: 'landlords',
    evaluate,
    evaluationScale,
    // `applyMove` returns a new slice and does not touch the one it is handed,
    // so the search does not have to hand it a private copy. Proved rather than
    // asserted: `applymove-is-pure.test.js` plays every playable variant and
    // fails if any of them changes the slice it was given.
    pureApplyMove: true,
    pieceTypes: ['checker'],
    vocabulary: { checker: { symbols: { 0: 'r', 1: 'b', 2: 'g', 3: 'y' } } },
    config,

    init(pluginConfig, { request } = {}) {
      rng = request ? request('core.rng') : null
      const count = config.playerCount
      // Every token starts on the start square unless the setup says where it
      // stands: a game created from a written position (engine#202). The
      // string carries the squares only, so cash and holdings start afresh.
      const positions = new Array(count).fill(startPos)
      for (const { pos, seat } of readTokenPositions(config.setup)) {
        if (seat < count && at(pos)) positions[seat] = pos
      }
      return {
        board: Object.fromEntries(spaces.map(s => [s.pos, null])),
        positions,
        cash: new Array(count).fill(config.startingCash),
        owners: {},              // lot pos -> player
        charters: {},            // franchise pos -> player
        luxuries: new Array(count).fill(0),
        circuits: new Array(count).fill(0),
        jailed: {},
        treasury: 0,
        pending: null,           // the dice from the last roll, for the interface
        _size: size,
        _spaces: spaces.length,
      }
    },

    getLegalMoves(slice, full) {
      const player = currentPlayer(full)
      if (slice.circuits[player] >= config.circuits) return [{ action: 'pass' }]

      if (slice.jailed[player]) {
        const moves = [{ action: 'roll-for-double' }]
        if (slice.cash[player] >= config.jailFine) moves.push({ action: 'pay-fine' })
        return moves
      }

      const space = at(slice.positions[player])
      const moves = [{ action: 'roll' }]

      // Buying and taking a luxury are choices the player makes while standing
      // on the space, so they are moves rather than something that happens to
      // them on arrival.
      if (space?.type === 'lot' && slice.owners[space.pos] == null
          && space.price && slice.cash[player] >= space.price) {
        moves.push({ action: 'buy', pos: space.pos })
      }
      // A luxury costs what the space says in `tax` and scores `endValue` at
      // the end. Reading `fee` here, as the franchise spaces use, meant the
      // move was never offered at all.
      if (space?.type === 'luxury' && space.tax && slice.cash[player] >= space.tax) {
        moves.push({ action: 'take-luxury', pos: space.pos })
      }
      return moves
    },

    validateMove(move, slice, full) {
      if (move.action === 'resign') return true
      return this.getLegalMoves(slice, full).some(m => m.action === move.action && m.pos === move.pos)
    },

    applyMove(move, slice, full) {
      const player = currentPlayer(full)
      let next = { ...slice, cash: [...slice.cash], positions: [...slice.positions] }

      if (move.action === 'pass') return next

      if (move.action === 'buy') {
        const space = at(move.pos)
        next = pay(next, player, space.price || 0, null)
        next.owners = { ...next.owners, [move.pos]: player }
        return next
      }

      if (move.action === 'take-luxury') {
        const space = at(move.pos)
        next = pay(next, player, space.tax || 0, null)
        next.luxuries = [...next.luxuries]
        next.luxuries[player] += space.endValue || config.luxuryValue
        return next
      }

      if (move.action === 'pay-fine') {
        next = pay(next, player, config.jailFine, null)
        next.jailed = { ...next.jailed, [player]: false }
        return next
      }

      const values = diceOf(move) || rollFor()
      if (move.action === 'roll-for-double') {
        if (isDouble(values)) next.jailed = { ...next.jailed, [player]: false }
        return { ...next, pending: values }
      }

      // An ordinary roll: move, count a circuit and collect wages if MOTHER
      // EARTH was reached or passed, then resolve the space.
      const steps = values.reduce((a, b) => a + b, 0)
      const from = next.positions[player]
      const to = ((from - 1 + steps) % size) + 1
      const passedStart = from + steps > size || to === startPos
      next.positions[player] = to
      if (passedStart) {
        next.cash[player] += config.wages
        next.circuits = [...next.circuits]
        next.circuits[player]++
      }
      next.pending = values
      return resolveLanding(next, player)
    },

    // What each player has, for the interface to show beside their name.
    //
    // The whole game is an argument about wealth - the winner is whoever holds
    // the most at the end - and none of it was on screen. A player could buy a
    // lot, pay rent, collect wages and a legacy, and finish five circuits
    // without ever being told what any of it had done to their money.
    describeSeat(slice, seat) {
      if (!slice || !Array.isArray(slice.cash)) return null
      const lots = Object.values(slice.owners || {}).filter(o => o === seat).length
      const charters = Object.values(slice.charters || {}).filter(o => o === seat).length
      const parts = [`$${slice.cash[seat]}`]
      if (lots) parts.push(`${lots} lot${lots === 1 ? '' : 's'}`)
      if (charters) parts.push(`${charters} franchise${charters === 1 ? '' : 's'}`)
      if (slice.luxuries && slice.luxuries[seat]) parts.push(`luxuries ${slice.luxuries[seat]}`)
      parts.push(`circuit ${Math.min((slice.circuits?.[seat] || 0) + 1, config.circuits)}/${config.circuits}`)
      if (slice.jailed && slice.jailed[seat]) parts.push('in jail')
      return `${parts.join(' · ')}  (worth ${wealth(slice, seat)})`
    },

    // What the move log says. Without this a turn read only "roll": the dice
    // were rolled inside applyMove and never shown, and the checker moved
    // without saying from where, to where, or what it cost - so a player could
    // watch a whole game and see none of it. The interface has no business
    // knowing about dice, so the plugin says it in words instead.
    describeMove(move, prev, next, seatIndex) {
      if (!next) return null
      // The seat is passed in: describeMove is handed slices, and a slice has
      // no `__players` to read the mover from.
      const seat = Number.isInteger(seatIndex) ? seatIndex : 0
      if (move.action === 'buy') {
        const space = at(move.pos)
        return `buy ${space ? space.name : move.pos} (${space && space.price ? '$' + space.price : 'no price'})`
      }
      if (move.action === 'take-luxury') {
        const space = at(move.pos)
        return `luxury ${space ? space.name : move.pos}`
      }
      if (move.action === 'pay-fine') return `pay fine $${config.jailFine}`
      if (move.action === 'pass') return 'pass'

      const dice = Array.isArray(next.pending) ? next.pending : null
      const roll = dice ? dice.join('+') : '?'
      if (move.action === 'roll-for-double') {
        const freed = prev && prev.jailed && prev.jailed[seat] && !(next.jailed && next.jailed[seat])
        return `roll ${roll} in jail${freed ? ' - out' : ''}`
      }
      if (move.action !== 'roll') return move.action

      const from = prev && Array.isArray(prev.positions) ? prev.positions[seat] : null
      const to = Array.isArray(next.positions) ? next.positions[seat] : null
      const before = prev && Array.isArray(prev.cash) ? prev.cash[seat] : null
      const after = Array.isArray(next.cash) ? next.cash[seat] : null
      const delta = (before !== null && after !== null) ? after - before : 0
      const money = delta === 0 ? '' : ` ${delta > 0 ? '+' : '-'}$${Math.abs(delta)}`
      // NO TRESPASSING moves the checker on again after it lands, so the square
      // it finished on is not the square the dice sent it to. Naming only the
      // last one read as though the dice had done something they had not.
      const steps = dice ? dice.reduce((a, b) => a + b, 0) : null
      const landed = (from !== null && steps !== null) ? ((from - 1 + steps) % size) + 1 : to
      const nameOf = pos => (at(pos) ? at(pos).name : String(pos))
      const trail = (landed !== to && to !== null)
        ? `${landed} ${nameOf(landed)} to ${to} ${nameOf(to)}`
        : `${to} ${nameOf(to)}`
      return `roll ${roll}: ${from} to ${trail}${money}`
    },

    // What chance decides in a move: for a roll, every fall of the dice and how
    // likely it is; for anything else, nothing. A search weighs a roll by these
    // instead of by the one outcome the seeded dice happen to give.
    //
    // Falls that lead to the same place are one outcome: on an ordinary roll
    // only the total moves the checker, and in jail only whether it is a
    // double. The dice given for each are one fall that produces it.
    chanceOutcomes(move) {
      if (move.action !== 'roll' && move.action !== 'roll-for-double') return null
      const rolls = allRolls()
      const byEffect = new Map()
      for (const dice of rolls) {
        const effect = move.action === 'roll' ? String(dice.reduce((a, b) => a + b, 0)) : String(isDouble(dice))
        const entry = byEffect.get(effect) || { move: { ...move, dice }, probability: 0 }
        entry.probability += 1 / rolls.length
        byEffect.set(effect, entry)
      }
      return [...byEffect.values()]
    },

    checkWin(slice) {
      const done = slice.circuits.every(c => c >= config.circuits)
      if (!done) return null
      const scores = slice.cash.map((_, p) => wealth(slice, p))
      const best = Math.max(...scores)
      const leaders = scores.map((s, p) => [s, p]).filter(([s]) => s === best)
      return leaders.length === 1 ? leaders[0][1] : 'draw'
    },
  }
}

createLandlordsPlugin.interaction = 'roll'
createLandlordsPlugin.configKeys = CONFIG_KEYS

// What a puzzle is in this game (engine#178). Dice decide where a checker
// goes, so no move wins by itself; the question the game does pose is which
// choice gives the best chance. With every other player finished and only the
// dice left to fall, that chance is exact, and the puzzle is the choice whose
// chance of winning is the best (`scripts/generate-puzzles.mjs`, shape odds).
createLandlordsPlugin.puzzleObjective = {
  name: 'odds',
  theme: 'odds',
  label: 'give yourself the best chance of winning',
  shape: 'odds',
}

// Checkers sit on numbered track spaces, and the board is drawn from the
// perimeter board data rather than as a grid of piece images.
