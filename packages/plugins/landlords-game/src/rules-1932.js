// The Landlord's Game and Prosperity, Adgame Co., 1932: two rulesets on one
// board, and the game may change from the first to the second while it is
// being played. Under the Landlord's Game every player is a landlord and the
// first to hold $2,000 is the Big Landlord. Under Prosperity land rent goes
// to a public fund that condemns and buys the utilities, and the game is won
// by everybody once the poorest player holds $7,000.
//
// Every number is read from the variant's frontmatter:
//
//   rules            1932
//   startingCash     what each player is given
//   money            every Money piece in the box; what is not given out is
//                    the General Fund of the Public Treasury
//   deal             cards dealt to each player, one at a time
//   idleLand         { cards, goldMine, buy, sell, goldMineSells }
//   improvements     { cost, rent, doubleAt } - doubleAt: improvements on one
//                    side of the board that double its land rent
//   franchises       { fare, monopoly } - local public utilities
//   railroads        { fare, monopoly, ride } - interstate; ride: how far a
//                    player may "ride" either way after paying
//   taxOffices       { pos: personal | land | improvements }
//   taxes            { personal: [per, over], land: [idle, inUse],
//                    improvements: [each, perFranchise] }
//   jail             { fine, leaveOn } - the spots needed to move out
//   hotel            { charge, unless } - pay unless poorer than `unless`
//   wages            { notExact, exact, doubles: { face: wages } }
//   bigLandlord      cash that makes a player the Big Landlord
//   bidSteps         the raises offered in an auction
//   prosperity       { vote, condemn: [[pos, price], ...], localRate,
//                    railroadRate, idleRent, franchiseRent, target }
//
// The board's spaces come from the board data the variant names.

export const KEYS_1932 = [
  'money', 'idleLand', 'improvements', 'franchises', 'railroads', 'taxOffices', 'taxes',
  'jail', 'hotel', 'bigLandlord', 'bidSteps', 'prosperity', 'deal',
]

export function createRules1932(config, spaces, { readTokenPositions, readTrackHoldings } = {}) {
  const size = spaces.length
  const at = (pos) => spaces.find(s => s.pos === pos) || null
  const nameOf = (pos) => (at(pos) ? titleCase(at(pos).name) : String(pos))
  const wagesPos = spaces.find(s => /WAGES/i.test(s.name))?.pos ?? 1
  const jailPos = spaces.find(s => s.type === 'jail')?.pos ?? null
  const lots = spaces.filter(s => s.type === 'lot').map(s => s.pos)
  const locals = spaces.filter(s => s.type === 'franchise').map(s => s.pos)
  const railroads = spaces.filter(s => s.type === 'corner' && s.fare).map(s => s.pos)
  const utilities = [...locals, ...railroads]
  const offices = spaces.filter(s => s.type === 'broker').map(s => s.pos)
  const idle = config.idleLand
  const idleCards = [...Array(idle.cards).keys()]
  const isGoldMine = (card) => card === idle.cards - 1
  const idleName = (card) => (isGoldMine(card) ? 'the Gold Mine' : 'an Idle Land card')
  const prosperity = config.prosperity
  const improvements = config.improvements

  let rng = null
  const random = () => (rng ? rng.next() : 0.5)
  const die = () => 1 + Math.floor(random() * 6)
  let given = { throws: [] }
  const nextThrow = () => (given.throws.length ? given.throws.shift() : [die(), die()])
  const sum = (dice) => dice[0] + dice[1]
  const wrap = (pos) => ((pos - 1) % size + size) % size + 1
  const ahead = (from, to) => ((to - from) % size + size) % size
  const seatLabel = (seat) => `player ${seat + 1}`

  // --- money -----------------------------------------------------------------------
  //
  // Money is held by the players and by the Public Treasury's two funds. The
  // General Fund pays wages, dividends and Idle Land; "When there is not enough
  // money in the Public Treasury to meet the Board's obligation, I. O. U.'s may
  // be used", so it may go below nothing. Nothing else holds money, so the
  // players' cash and the two funds always add up to the box.

  // A seat pays `amount` to another seat, 'general' or 'fund'. Rule 12: one who
  // cannot pay pays what he has, and the rest stands over by arrangement with
  // his creditor.
  function charge(s, seat, amount, to) {
    if (amount <= 0 || to === seat) return
    const paid = Math.min(s.cash[seat], amount)
    s.cash[seat] -= paid
    if (to === 'general') s.general += paid
    else if (to === 'fund') { s.fund += paid; condemn(s) }
    else s.cash[to] += paid
    if (paid < amount) s.events.push(`${seatLabel(seat)} can pay only $${paid}`)
  }

  function fromGeneral(s, seat, amount) {
    s.general -= amount
    s.cash[seat] += amount
  }

  // Where land rent is paid under Prosperity: its own fund, until every
  // utility is public and "all the land rents are thereafter paid into the
  // General Fund".
  const rentFund = (s) => (s.public.length >= utilities.length ? 'general' : 'fund')

  // --- rents ---------------------------------------------------------------------

  const sideOf = (pos) => at(pos)?.side
  const improvedOn = (s, side) => s.improved.filter(p => sideOf(p) === side).length

  // Rule 1 (a): "If there are four or more Improvements on this side of the
  // Board, the land rent is doubled on every green space on this side".
  // Prosperity pays "the specified Land Rents".
  function landRent(s, pos) {
    const rent = at(pos).rent
    if (s.ruleset === 'prosperity') return rent
    return improvedOn(s, sideOf(pos)) >= improvements.doubleAt ? rent * 2 : rent
  }

  const holds = (s, seat, list) => list.filter(p => s.owners[p] === seat).length
  const monopoly = (s, pos) => {
    if (s.ruleset === 'prosperity') return false
    const group = locals.includes(pos) ? locals : railroads
    const holder = s.owners[pos]
    return holder !== undefined && group.every(p => s.owners[p] === holder)
  }

  // What a utility charges, and pays its holder as "dividends".
  function utilityRate(s, pos) {
    const local = locals.includes(pos)
    const terms = local ? config.franchises : config.railroads
    if (s.ruleset === 'prosperity' && (s.public.includes(pos) || s.owners[pos] === undefined)) {
      return local ? prosperity.localRate : prosperity.railroadRate
    }
    return monopoly(s, pos) ? terms.monopoly : terms.fare
  }

  // --- the Prosperity Land Rent Fund ---------------------------------------------------
  //
  // Rule 2 (a): "As soon as $200 accumulates in the Prosperity Land Rent Fund,
  // the Soakem Lighting System is condemned, purchased, the matching card
  // (franchise) returned to the Board ... the second $200 is used to purchase
  // ... the Slambang Trolley ... the third $200 ... the Ting-A-Ling
  // Telephone". Rule 3 (a): then the railroads at $300 each, "Lickety Cut R.
  // R., followed by the Gee Whiz R. R., and lastly, the P. D. Q. R. R.". "The
  // holders of these franchises must sell at the condemnation price."
  function condemn(s) {
    if (s.ruleset !== 'prosperity') return
    for (const [pos, price] of prosperity.condemn) {
      if (s.public.includes(pos)) continue
      const holder = s.owners[pos]
      // A franchise nobody holds is not sold by the Board under Prosperity:
      // it is public already, and costs the fund nothing.
      if (holder === undefined) { s.public.push(pos); continue }
      if (s.fund < price) return
      s.fund -= price
      s.cash[holder] += price
      delete s.owners[pos]
      s.public.push(pos)
      s.events.push(`the public buys ${nameOf(pos)} from ${seatLabel(holder)} for $${price}`)
    }
  }

  // --- the opening -----------------------------------------------------------------------

  function shuffled(list) {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  // "Shuffle and deal 7 cards, one at a time, to each of the four players, and
  // place the remaining 6 cards on the Board, in the General Land Office".
  // Cards are board positions, and an Idle Land card is `idle-<n>`.
  function opening(count) {
    const s = {
      board: Object.fromEntries(spaces.map(sp => [sp.pos, null])),
      phase: 'setup',
      ruleset: 'landlord',
      turnOf: 0,
      toMove: 0,
      positions: new Array(count).fill(wagesPos),
      cash: new Array(count).fill(config.startingCash),
      general: config.money - config.startingCash * count,
      fund: 0,
      owners: {},
      idle: {},
      improved: [],
      signs: [],
      jail: {},
      placed: new Array(count).fill(false),
      votes: [],
      public: [],
      traded: null,
      step: null,
      result: null,
      events: [],
    }
    const pack = shuffled([...lots, ...utilities, ...idleCards.map(n => `idle-${n}`)])
    pack.slice(0, config.deal * count).forEach((card, i) => {
      const seat = i % count
      if (typeof card === 'string') s.idle[Number(card.slice(5))] = seat
      else s.owners[card] = seat
    })
    s.toMove = nextToPlace(s, -1)
    if (s.toMove === null) { s.phase = 'play'; s.toMove = 0 }
    return s
  }

  // "Each player then places his Improvement Sign on any green Board-space
  // (Land In Use) for which he holds the matching card".
  function nextToPlace(s, after) {
    const count = s.cash.length
    for (let i = 1; i <= count; i++) {
      const seat = (after + i + count) % count
      if (!s.placed[seat] && lots.some(p => s.owners[p] === seat)) return seat
    }
    return null
  }

  // --- moving -------------------------------------------------------------------------

  // Rule 11: players "stop in Your Wages Corner and collect wages, whatever
  // the throw ... The surplus spots are not used." By exact count a double 6
  // pays $800, a double 5 $700, a double 4, 3 or 2 $600, any other throw $500;
  // short of exact count, day-laborers' wages.
  function wagesFor(dice, exact) {
    const w = config.wages
    if (!exact) return w.notExact
    if (dice[0] === dice[1] && w.doubles?.[dice[0]]) return Number(w.doubles[dice[0]])
    return w.exact
  }

  function moveBy(s, seat, dice) {
    const from = s.positions[seat]
    const toWages = ahead(from, wagesPos) || size
    if (sum(dice) >= toWages) {
      s.positions[seat] = wagesPos
      const pay = wagesFor(dice, sum(dice) === toWages)
      fromGeneral(s, seat, pay)
      s.events.push(`${seatLabel(seat)} collects $${pay} wages`)
      return
    }
    const to = wrap(from + sum(dice))
    s.positions[seat] = to
    s.events.push(`to ${to} ${nameOf(to)}`)
    land(s, seat, to)
  }

  function toJail(s, seat) {
    s.positions[seat] = jailPos
    s.jail[seat] = true
    // Rule 9: "The fine is paid as soon as he places his checker on the Jail space."
    charge(s, seat, config.jail.fine, 'general')
    s.events.push(`${seatLabel(seat)} goes to Jail and pays the $${config.jail.fine} fine`)
  }

  function land(s, seat, pos) {
    const space = at(pos)
    const prosper = s.ruleset === 'prosperity'
    if (space.type === 'lot') return landOnLot(s, seat, pos)
    if (utilities.includes(pos)) return landOnUtility(s, seat, pos)
    if (space.type === 'broker') { s.step = { kind: 'office', pos }; s.toMove = seat; return }
    if (space.type === 'taxes') return payTax(s, seat, pos)
    if (space.type === 'go-to-jail') {
      // Rule 8. Under PROSPERITY Rules "this space is a public park".
      if (!prosper) toJail(s, seat)
      return
    }
    if (space.type === 'jail') { if (!prosper) toJail(s, seat); return }
    if (space.type === 'luxury') {
      // Rule 10: "pays $25 ... if he has in his possession $1,000 or more ...
      // If he has less ... he must throw his dice again and move backward".
      if (s.cash[seat] >= config.hotel.unless) return charge(s, seat, config.hotel.charge, 'general')
      const dice = nextThrow()
      const to = wrap(pos - sum(dice))
      s.positions[seat] = to
      s.events.push(`throws ${dice[0]}+${dice[1]} and goes back to ${to} ${nameOf(to)}`)
      return land(s, seat, to)
    }
  }

  function landOnLot(s, seat, pos) {
    const owner = s.owners[pos]
    const improvement = s.improved.includes(pos) && owner !== undefined && owner !== seat ? improvements.rent : 0
    if (s.ruleset === 'prosperity') {
      if (owner !== undefined && owner !== seat && s.signs.includes(pos)) return turnedAway(s, seat, pos)
      // Rule 1: the tenant pays the land rent to the fund and the improvement
      // rent to the landlord; "If ... he holds the matching card ... he pays
      // the Land Rent to the Prosperity Land Rent Fund"; and if the card is in
      // the Land Office "the player pays Land Rent" to the fund.
      charge(s, seat, landRent(s, pos), rentFund(s))
      if (improvement) charge(s, seat, improvement, owner)
      return
    }
    if (owner === seat) return
    if (owner !== undefined) {
      // Rule 1 (d): "If there is a No Trespassing Sign on the space a player
      // must not stop there at all (unless it is his own) but must go to Jail".
      if (s.signs.includes(pos)) return toJail(s, seat)
      return charge(s, seat, landRent(s, pos) + improvement, owner)
    }
    // Rule 1 (c): for sale, "all players bid for it".
    auction(s, { pos, lander: seat, first: seat })
  }

  // Prosperity Rule 1 (d): turned away by a No Trespassing Sign, a player
  // "can either move forward to his own nearest Land In Use space or advance
  // to the nearest Real Estate Office", and the owner of the posted space
  // "must at once pay ... the land rent indicated on the posted space".
  function turnedAway(s, seat, pos) {
    charge(s, s.owners[pos], landRent(s, pos), rentFund(s))
    s.events.push(`${seatLabel(seat)} is turned away from ${nameOf(pos)}`)
    const forward = (test) => {
      for (let n = 1; n < size; n++) {
        const p = wrap(pos + n)
        if (p === wagesPos) return { dest: p, wages: true }
        if (test(p)) return { dest: p }
      }
      return null
    }
    const options = []
    const own = forward(p => lots.includes(p) && s.owners[p] === seat)
    const office = forward(p => offices.includes(p))
    if (own) options.push({ ...own, action: own.wages ? 'go on to Your Wages Corner' : `go on to my own ${nameOf(own.dest)}` })
    if (office && !office.wages) options.push({ ...office, action: `go on to the Real Estate Office at ${office.dest}` })
    const unique = options.filter((o, i) => options.findIndex(x => x.action === o.action) === i)
    s.step = { kind: 'route', options: unique.length ? unique : [{ dest: wagesPos, wages: true, action: 'go on to Your Wages Corner' }] }
    s.toMove = seat
  }

  function landOnUtility(s, seat, pos) {
    const owner = s.owners[pos]
    const rate = utilityRate(s, pos)
    const railroad = railroads.includes(pos)
    const prosper = s.ruleset === 'prosperity'
    if (prosper && (s.public.includes(pos) || owner === undefined)) charge(s, seat, rate, 'general')
    else if (owner === seat) { fromGeneral(s, seat, rate); s.events.push(`${seatLabel(seat)} collects $${rate} dividends`) }
    else if (owner !== undefined) charge(s, seat, rate, owner)
    else return auction(s, { pos, lander: seat, first: seat })
    if (railroad) ride(s, seat, pos)
  }

  // Rule 3 (d): after paying, a player "may ... place his checker upon any
  // space he chooses eight or less number of spaces either forward or
  // backward, following the rule applying to the space to which he 'rides.'"
  function ride(s, seat, pos) {
    const n = config.railroads.ride
    const options = [{ action: 'stay', dest: pos, stay: true }]
    for (let k = 1; k <= n; k++) {
      for (const dest of [wrap(pos + k), wrap(pos - k)]) {
        if (dest === wagesPos) continue
        options.push({ action: `ride to ${dest} ${nameOf(dest)}`, dest })
      }
    }
    s.step = { kind: 'route', options }
    s.toMove = seat
  }

  function payTax(s, seat, pos) {
    const t = config.taxes
    const idleHeld = Object.values(s.idle).filter(o => o === seat).length
    if (s.ruleset === 'prosperity') {
      // Rules 5, 6, 7: "All taxes are abolished, but a player on these spaces
      // pays to the PROSPERITY Land Rent Fund ... $5 rent on each Idle Land
      // card ... and $25 rent on each Public Utility Card".
      return charge(s, seat, prosperity.idleRent * idleHeld + prosperity.franchiseRent * holds(s, seat, utilities), rentFund(s))
    }
    const kind = config.taxOffices[pos]
    let amount = 0
    // Rule 5: "$10 on each $100 he has in Money pieces over $100".
    if (kind === 'personal') amount = t.personal[0] * Math.floor(Math.max(0, s.cash[seat] - t.personal[1]) / 100)
    // Rule 6: "$5 on every Idle Land card and $10 on every Land In Use card".
    if (kind === 'land') amount = t.land[0] * idleHeld + t.land[1] * holds(s, seat, lots)
    // Rule 7: "$25 on every Improvement he has placed ... and $25 on every
    // Public Utility franchise".
    if (kind === 'improvements') {
      amount = t.improvements[0] * s.improved.filter(p => s.owners[p] === seat).length + t.improvements[1] * holds(s, seat, utilities)
    }
    if (amount) s.events.push(`${seatLabel(seat)} pays $${amount} tax`)
    charge(s, seat, amount, 'general')
  }

  // --- auctions ---------------------------------------------------------------------
  //
  // "All players bid for it, the highest bidder paying to the Board". The
  // bidding goes round from `first`; a player who will not raise drops out,
  // and the last bid standing buys. A bidder goes to the back of the queue,
  // so he comes to the front again only when everyone else has dropped out. `lander`: the player on the space, who
  // then pays the new owner (or, if he bought it, is paid as its owner).

  // `office`: bought at a Real Estate Office, where the buyer stays after.
  function auction(s, { pos, lander, first, office = null }) {
    const count = s.cash.length
    const queue = [...Array(count).keys()].map(i => (first + i) % count)
    s.step = { kind: 'auction', pos, lander, office, high: null, queue }
    nextBidder(s)
  }

  function bids(s) {
    const step = s.step
    const seat = step.queue[0]
    const base = step.high ? step.high.amount : 0
    return (config.bidSteps || [10]).map(n => base + n).filter(a => s.cash[seat] >= a)
  }

  function nextBidder(s) {
    const step = s.step
    while (step.queue.length && !(step.high && step.queue.length === 1 && step.queue[0] === step.high.seat)) {
      if (bids(s).length) { s.toMove = step.queue[0]; return }
      step.queue.shift()
    }
    settle(s)
  }

  function settle(s) {
    const { pos, lander, high, office } = s.step
    s.step = null
    if (high) {
      charge(s, high.seat, high.amount, 'general')
      s.owners[pos] = high.seat
      s.events.push(`${seatLabel(high.seat)} buys ${nameOf(pos)} for $${high.amount}`)
    } else s.events.push(`nobody buys ${nameOf(pos)}`)
    if (office !== null) { s.step = { kind: 'office', pos: office }; s.toMove = s.turnOf; return }
    s.toMove = lander
    const buyer = high ? high.seat : null
    if (lots.includes(pos)) {
      // "as new owner, collects rent from the player on that space, unless of
      // course, he is himself the buyer ... If no sale is made, the player
      // pays rent for the space to the Public Treasury, General Fund."
      if (buyer !== lander) charge(s, lander, landRent(s, pos), buyer === null ? 'general' : buyer)
      return
    }
    const rate = utilityRate(s, pos)
    if (buyer === lander) fromGeneral(s, lander, rate)
    else charge(s, lander, rate, buyer === null ? 'general' : buyer)
    if (railroads.includes(pos)) ride(s, lander, pos)
  }

  // --- the turn, and the change of rules ----------------------------------------------

  // Rule 13: "When a player has accumulated $2,000 in Money pieces he is the
  // Big Landlord. The three other players may, at their option, establish
  // Prosperity Rules, instead of the Landlord's Game Rules, the game
  // continuing, without break". Asked of each in turn after the turn ends.
  function endTurn(s) {
    s.step = null
    s.traded = null
    if (s.ruleset === 'landlord') {
      const best = Math.max(...s.cash)
      if (best >= config.bigLandlord) {
        const seat = s.cash.indexOf(best)
        const count = s.cash.length
        const queue = [...Array(count - 1).keys()].map(i => (seat + 1 + i) % count)
        s.step = { kind: 'big', seat, queue }
        s.toMove = queue[0]
        s.events.push(`${seatLabel(seat)} has $${best} and is the Big Landlord`)
        return
      }
    }
    advance(s)
  }

  function advance(s) {
    s.step = null
    s.turnOf = (s.turnOf + 1) % s.cash.length
    s.toMove = s.turnOf
  }

  // Rule 14: "The players can, by agreement, change from Landlord's Game to
  // Prosperity Rules at any time"; Rule 12: a broke player "may combine with
  // any two other players to establish Prosperity Rules".
  function establish(s) {
    s.ruleset = 'prosperity'
    // Rule 9: "Under PROSPERITY Rules there is no reason for trespassing, and
    // the Jail is no longer used."
    s.jail = {}
    s.events.push('Prosperity Rules are established')
    condemn(s)
  }

  const votesNeeded = (s) => Math.min(prosperity.vote, s.cash.length)

  // --- whose move, and what it may be ------------------------------------------------------

  const officeIdle = (s) => idleCards.filter(c => s.idle[c] === undefined)
  const heldIdle = (s, seat) => idleCards.filter(c => s.idle[c] === seat)
  const inOffice = (s) => lots.filter(p => s.owners[p] === undefined)

  function legalMoves(s) {
    const seat = s.toMove
    if (s.phase === 'setup') {
      return lots.filter(p => s.owners[p] === seat)
        .map(pos => ({ action: `place my Improvement Sign on ${nameOf(pos)}`, pos }))
    }
    const step = s.step
    if (step?.kind === 'big') {
      return [{ action: 'establish Prosperity' }, { action: `let ${seatLabel(step.seat)} be the Big Landlord` }]
    }
    if (step?.kind === 'auction') return [...bids(s).map(amount => ({ action: `bid ${amount}`, amount })), { action: 'no bid' }]
    if (step?.kind === 'route') return step.options.map(o => ({ action: o.action }))
    if (step?.kind === 'office') return officeMoves(s, seat)
    if (s.jail[seat]) return [{ action: 'throw to leave Jail' }]
    const moves = [{ action: 'throw' }]
    if (s.cash[seat] >= improvements.cost) {
      for (const pos of lots) {
        if (s.owners[pos] === seat && !s.improved.includes(pos)) moves.push({ action: `improve ${nameOf(pos)}`, pos, kind: 'improve' })
      }
    }
    for (const pos of lots) {
      if (s.owners[pos] !== seat) continue
      moves.push(s.signs.includes(pos)
        ? { action: `take down the No Trespassing Sign on ${nameOf(pos)}`, pos, kind: 'unsign' }
        : { action: `post No Trespassing on ${nameOf(pos)}`, pos, kind: 'sign' })
    }
    if (s.ruleset === 'landlord' && !s.votes.includes(seat)) moves.push({ action: 'vote for Prosperity' })
    return moves
  }

  function officeMoves(s, seat) {
    const moves = []
    if (s.ruleset === 'landlord') {
      // Rule 4 (a): "paying $100 each for those he buys and receiving $300 for
      // each he sells (except the Gold Mine, for which he receives $500)";
      // "a player may not buy from and sell to the Board ... in the same turn."
      if (s.traded !== 'sell' && officeIdle(s).length && s.cash[seat] >= idle.buy) {
        moves.push({ action: `buy an Idle Land card for $${idle.buy}`, kind: 'buy-idle' })
      }
      if (s.traded !== 'buy') {
        const held = heldIdle(s, seat)
        if (held.some(c => !isGoldMine(c))) moves.push({ action: `sell an Idle Land card for $${idle.sell}`, kind: 'sell-idle' })
        if (held.some(isGoldMine)) moves.push({ action: `sell the Gold Mine for $${idle.goldMineSells}`, kind: 'sell-gold' })
        // Rule 4 (b): "he bids for it, the other players bidding against him".
      }
      if (s.traded !== 'sell') {
        for (const pos of inOffice(s)) moves.push({ action: `bid for ${nameOf(pos)}`, pos, kind: 'bid-for' })
      }
    } else {
      // Prosperity Rule 4 (a): "he may return to the Board ... any Idle Land
      // or unprofitable Land In Use cards ... but he gets no compensation";
      // "he may take up Land In Use cards ... still in the General Land
      // Office ... on payment to the PROSPERITY Land Rent Fund the land rent".
      const held = heldIdle(s, seat)
      if (held.some(c => !isGoldMine(c))) moves.push({ action: 'return an Idle Land card', kind: 'return-idle' })
      if (held.some(isGoldMine)) moves.push({ action: 'return the Gold Mine', kind: 'return-gold' })
      for (const pos of lots) {
        if (s.owners[pos] === seat) moves.push({ action: `return ${nameOf(pos)}`, pos, kind: 'return-lot' })
      }
      for (const pos of inOffice(s)) {
        if (s.cash[seat] >= landRent(s, pos)) moves.push({ action: `take up ${nameOf(pos)} for $${landRent(s, pos)}`, pos, kind: 'take-up' })
      }
    }
    moves.push({ action: 'leave the office' })
    return moves
  }

  function play(slice, move) {
    const s = JSON.parse(JSON.stringify(slice))
    s.events = []
    given = { throws: Array.isArray(move.throws) ? move.throws.map(t => [...t]) : [] }
    const seat = s.toMove
    const action = move.action
    const step = s.step

    if (s.phase === 'setup') {
      s.improved.push(move.pos)
      s.placed[seat] = true
      const next = nextToPlace(s, seat)
      // "Red checker has first go".
      if (next === null) { s.phase = 'play'; s.turnOf = s.toMove = 0 } else s.toMove = next
      return s
    }

    if (step?.kind === 'big') {
      if (action === 'establish Prosperity') {
        step.queue.shift()
        if (step.queue.length) { s.toMove = step.queue[0]; return s }
        establish(s)
        advance(s)
        return s
      }
      s.result = step.seat
      s.step = null
      return s
    }

    if (step?.kind === 'auction') {
      if (action === 'no bid') step.queue.shift()
      else {
        step.high = { seat, amount: move.amount }
        step.queue.push(step.queue.shift())
      }
      nextBidder(s)
      if (!s.step) endTurn(s)
      return s
    }

    if (step?.kind === 'route') {
      const way = step.options.find(o => o.action === action)
      s.step = null
      if (!way.stay) {
        s.positions[seat] = way.dest
        if (way.wages) {
          fromGeneral(s, seat, config.wages.notExact)
          s.events.push(`${seatLabel(seat)} collects $${config.wages.notExact} wages`)
        } else land(s, seat, way.dest)
      }
      if (!s.step) endTurn(s)
      return s
    }

    if (step?.kind === 'office') {
      const kind = move.kind
      if (action === 'leave the office') { endTurn(s); return s }
      if (kind === 'buy-idle') {
        // "the buyer draws the number of cards he desires to buy".
        const pool = officeIdle(s)
        const card = pool[Math.floor(random() * pool.length)]
        s.idle[card] = seat
        charge(s, seat, idle.buy, 'general')
        s.traded = 'buy'
        s.events.push(`${seatLabel(seat)} draws ${idleName(card)}`)
      } else if (kind === 'sell-idle' || kind === 'sell-gold') {
        const card = heldIdle(s, seat).find(c => isGoldMine(c) === (kind === 'sell-gold'))
        delete s.idle[card]
        fromGeneral(s, seat, kind === 'sell-gold' ? idle.goldMineSells : idle.sell)
        s.traded = 'sell'
      } else if (kind === 'bid-for') {
        s.traded = 'buy'
        auction(s, { pos: move.pos, lander: null, first: seat, office: step.pos })
      } else if (kind === 'return-idle' || kind === 'return-gold') {
        delete s.idle[heldIdle(s, seat).find(c => isGoldMine(c) === (kind === 'return-gold'))]
      } else if (kind === 'return-lot') {
        delete s.owners[move.pos]
        s.signs = s.signs.filter(p => p !== move.pos)
      } else if (kind === 'take-up') {
        charge(s, seat, landRent(s, move.pos), rentFund(s))
        s.owners[move.pos] = seat
      }
      return s
    }

    if (action === 'throw to leave Jail') {
      // Rule 9: "throw six or more spots before he may move out".
      const dice = nextThrow()
      s.events.push(`throws ${dice[0]}+${dice[1]}`)
      if (sum(dice) >= config.jail.leaveOn) {
        delete s.jail[seat]
        moveBy(s, seat, dice)
      }
      if (!s.step) endTurn(s)
      return s
    }

    if (action === 'throw') {
      const dice = nextThrow()
      s.events.push(`throws ${dice[0]}+${dice[1]}`)
      moveBy(s, seat, dice)
      if (!s.step) endTurn(s)
      return s
    }

    // Before the throw.
    if (move.kind === 'improve') {
      // Optional A: "buy from the General Land Office one or more Improvements
      // at the rate of $250 each, placing them on his own green Board-space
      // (Land In Use), only one on a space."
      charge(s, seat, improvements.cost, 'general')
      s.improved.push(move.pos)
    } else if (move.kind === 'sign') s.signs.push(move.pos)
    else if (move.kind === 'unsign') s.signs = s.signs.filter(p => p !== move.pos)
    else if (action === 'vote for Prosperity') {
      s.votes.push(seat)
      s.events.push(`${seatLabel(seat)} votes for Prosperity`)
      if (s.votes.length >= votesNeeded(s)) establish(s)
    }
    return s
  }


  // --- the end -----------------------------------------------------------------------

  // Prosperity: "When the player with the least money has $7000 (double his
  // original capital), Prosperity is achieved", and every player has won it.
  function winner(s) {
    if (!s || s.phase !== 'play') return null
    if (s.result !== null && s.result !== undefined) return s.result
    if (s.ruleset === 'prosperity' && !s.step && Math.min(...s.cash) >= prosperity.target) {
      return { team: [...Array(s.cash.length).keys()] }
    }
    return null
  }

  function describeSeat(s, seat) {
    if (!s || !Array.isArray(s.cash)) return null
    const cards = Object.values(s.owners).filter(o => o === seat).length + heldIdle(s, seat).length
    const built = s.improved.filter(p => s.owners[p] === seat).length
    const parts = [`$${s.cash[seat]}`]
    if (cards) parts.push(`${cards} card${cards === 1 ? '' : 's'}`)
    if (built) parts.push(`${built} improvement${built === 1 ? '' : 's'}`)
    if (s.jail[seat]) parts.push('in Jail')
    if (seat === 0) parts.push(s.ruleset === 'prosperity' ? `Prosperity (fund $${s.fund})` : "Landlord's Game")
    return parts.join(' · ')
  }

  // --- the AI ---------------------------------------------------------------------------
  //
  // Rules of thumb, as for 1906: keep a reserve, buy what earns more than it
  // costs, ride where the stop costs least, and vote for Prosperity when the
  // Landlord's Game is being lost.

  const RESERVE = 150

  function value(s, pos) {
    if (lots.includes(pos)) return at(pos).rent * 5
    return locals.includes(pos) ? 150 : 250
  }

  // What stopping on `pos` would cost `seat` (a gain is negative).
  function stopCost(s, seat, pos) {
    const space = at(pos)
    const prosper = s.ruleset === 'prosperity'
    if (pos === wagesPos) return -config.wages.notExact
    if (space.type === 'lot') {
      const owner = s.owners[pos]
      if (prosper) return landRent(s, pos)
      if (owner === seat) return 0
      if (owner === undefined) return -10
      if (s.signs.includes(pos)) return 200
      return landRent(s, pos) + (s.improved.includes(pos) ? improvements.rent : 0)
    }
    if (utilities.includes(pos)) {
      const owner = s.owners[pos]
      if (owner === seat && !s.public.includes(pos)) return -utilityRate(s, pos)
      return owner === undefined && !prosper ? -10 : utilityRate(s, pos)
    }
    if (space.type === 'go-to-jail' || space.type === 'jail') return prosper ? 0 : 200
    if (space.type === 'taxes') return 30
    if (space.type === 'luxury') return 25
    return -5
  }

  function policy(view, seat, moves) {
    const s = view
    const pick = (action) => moves.find(m => m.action === action)
    if (s.phase === 'setup') return [...moves].sort((a, b) => at(b.pos).rent - at(a.pos).rent)[0]
    const step = s.step
    if (step?.kind === 'big') return pick('establish Prosperity')
    if (step?.kind === 'auction') {
      const affordable = moves.filter(m => m.amount !== undefined && m.amount <= value(s, step.pos) && s.cash[seat] - m.amount >= RESERVE)
      if (!affordable.length) return pick('no bid')
      // Open near half the value, then raise by the least step.
      if (!step.high) return affordable.filter(m => m.amount <= value(s, step.pos) / 2).pop() || affordable[0]
      return affordable[0]
    }
    if (step?.kind === 'route') {
      const here = s.positions[seat]
      const score = (o) => {
        if (o.stay) return 0
        // Every space forward brings the wages a little nearer.
        const gain = ((ahead(here, o.dest) + size / 2) % size - size / 2) * config.wages.notExact / size
        return gain - stopCost(s, seat, o.dest)
      }
      return [...step.options].sort((a, b) => score(b) - score(a)).map(o => pick(o.action))[0]
    }
    if (step?.kind === 'office') {
      const by = (kind) => moves.find(m => m.kind === kind)
      if (s.ruleset === 'landlord') {
        const sell = by('sell-gold') || by('sell-idle')
        if (sell) return sell
        if (by('buy-idle') && s.cash[seat] - idle.buy >= RESERVE * 2 && heldIdle(s, seat).length < 2) return by('buy-idle')
      } else {
        // Idle Land costs rent at every Tax Office and earns nothing.
        const back = by('return-gold') || by('return-idle')
        if (back) return back
      }
      return pick('leave the office')
    }
    if (s.jail[seat]) return pick('throw to leave Jail')
    const vote = pick('vote for Prosperity')
    if (vote && (s.cash[seat] < 100 || (s.cash[seat] === Math.min(...s.cash) && Math.max(...s.cash) >= 1200))) return vote
    if (s.cash[seat] - improvements.cost >= RESERVE * 2) {
      const builds = moves.filter(m => m.kind === 'improve').sort((a, b) => at(b.pos).rent - at(a.pos).rent)
      if (builds.length) return builds[0]
    }
    return pick('throw')
  }

  return {
    sliceName: 'landlords',
    pureApplyMove: true,
    pieceTypes: ['checker'],
    vocabulary: { checker: { symbols: { 0: 'r', 1: 'b', 2: 'g', 3: 'y' } } },
    config,
    rules: ['dice.move', 'property.rent', 'treasury'],

    init(pluginConfig, { request } = {}) {
      rng = request ? request('core.rng') : null
      const s = opening(config.playerCount)
      for (const { pos, seat } of readTokenPositions ? readTokenPositions(config.setup) : []) {
        if (seat < s.positions.length && at(pos)) s.positions[seat] = pos
      }
      for (const { pos, seat } of readTrackHoldings ? readTrackHoldings(config.setup) : []) {
        if (seat < s.positions.length && lots.includes(pos)) {
          s.owners[pos] = seat
          if (!s.improved.includes(pos)) s.improved.push(pos)
        }
      }
      return s
    },

    // The Improvement Signs, in the colour of the card's holder (`pos-6:h1x1`).
    trackHoldings(slice) {
      return (slice?.improved || []).filter(pos => slice.owners[pos] !== undefined)
        .map(pos => ({ pos, seat: slice.owners[pos], count: 1 }))
    },

    getLegalMoves(slice) {
      if (!slice || winner(slice) !== null) return []
      return legalMoves(slice)
    },

    validateMove(move, slice) {
      if (move.action === 'resign') return true
      return legalMoves(slice).some(m => m.action === move.action)
    },

    applyMove(move, slice) {
      const legal = legalMoves(slice).find(m => m.action === move.action)
      if (!legal) return slice
      return play(slice, { ...legal, ...move })
    },

    firstPlayer(slice) {
      return slice && Number.isInteger(slice.toMove) ? slice.toMove : 0
    },

    turnEffects(slice) {
      return slice && Number.isInteger(slice.toMove) ? { next: slice.toMove } : null
    },

    checkWin: winner,
    describeSeat,

    describeMove(move, prev, next) {
      if (!next) return null
      const said = (next.events || []).join('; ')
      return said ? `${move.action}: ${said}` : move.action
    },

    policy,
  }
}

function titleCase(name) {
  return String(name).toLowerCase().replace(/(^|[\s.(-])([a-z])/g, (m, a, b) => a + b.toUpperCase())
}
