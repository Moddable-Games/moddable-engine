// The Landlord's Game under the Economic Game Company rules of 1906
// (engine#186): Title Deeds dealt and bought, auctions with the lander's first
// option, houses and section rents, franchises with the Municipal Cinch and
// railroad monopolies, Speculation, Chance, Luxury, Jail and the Poor House,
// and the end after five wages. The same rules carry two of the edition's own
// variants: The Monarch of the World (one player holds all the land), and The
// Single Tax (voted in, after which land rent funds the public purchase of
// franchises, Free Colleges and rising wages).
//
// Every number and every card is read from the variant's frontmatter:
//
//   rules            1906
//   startingCash     { seats: cash } - cash by the number of players
//   deal             how many green cards are dealt round before play
//   wages            paid on reaching or passing the start
//   jail             { fine, maxTurns, countFrom } - countFrom: the space a
//                    player leaving Jail counts his move from
//   taxes            [[houses on the board, tax], ...] - the Absolute
//                    Necessities' tax once that many houses stand
//   houses           { cost, rent, max, sectionDoubling } - a section is the
//                    run of lots between two corners or railroads
//   franchises       { fee, cinch } - utilities; cinch when one player owns all
//   railroads        { counts: fare } - the fare by how many one player owns
//   eitherWay        [chance, chance] - a player between these may move back
//   officialPass     a double may jump between the next two corners
//   speculation      { ante, payouts, skin, brokerShare }
//   luxury           { cost, counts }
//   chance           the red pack: [{ text, take | pay | jail | to | throw }]
//   cardValue        what each card counts at the end; houseValue each house
//   endAfterWages    the game ends when one player has had wages this often
//   bidSteps         the raises offered in an auction
//   monarch          { landlord, cash } - The Monarch of the World
//   singleTax        { vote, fund, purchases, colleges, wagesFrom, wageStep,
//                    education, naturalOpportunities } - The Single Tax
//
// The board's spaces come from the board data the variant names.

export const KEYS_1906 = [
  'rules', 'deal', 'jail', 'taxes', 'houses', 'franchises', 'railroads', 'eitherWay',
  'officialPass', 'speculation', 'luxury', 'chance', 'cardValue', 'houseValue',
  'endAfterWages', 'bidSteps', 'monarch', 'singleTax', 'corners',
]

export function createRules1906(config, spaces, { readTokenPositions, readTrackHoldings } = {}) {
  const size = spaces.length
  const at = (pos) => spaces.find(s => s.pos === pos) || null
  const nameOf = (pos) => {
    const space = at(pos)
    if (!space) return String(pos)
    return titleCase(space.split?.name ? `${space.name} / ${space.split.name}` : space.name)
  }
  const corners = config.corners || spaces.filter(s => s.type === 'corner').map(s => s.pos)
  const startPos = spaces.find(s => /MOTHER EARTH/i.test(s.name))?.pos ?? size
  const jailPos = spaces.find(s => /^JAIL$/i.test(s.name))?.pos ?? null
  const poorPos = spaces.find(s => /POOR\s*HOUSE/i.test(s.split?.name || s.name))?.pos ?? null
  const isJailSpace = (space) => space.type === 'go-to-jail' || space.role === 'go-to-jail'
  // The green pack: every space sold by card, the Broker's License included.
  // A Luxury is a purple card bought on the space, not dealt.
  const greenCards = spaces.filter(s => s.price && s.type !== 'luxury').map(s => s.pos)
  const speculationPos = spaces.find(s => /SPECULATION/i.test(s.name))?.pos ?? null
  const lots = spaces.filter(s => s.type === 'lot').map(s => s.pos)
  const railroads = spaces.filter(s => s.type === 'railroad').map(s => s.pos)
  const utilities = spaces.filter(s => s.type === 'franchise').map(s => s.pos)
  const houses = config.houses || {}
  const single = config.singleTax || null
  const naturals = single?.naturalOpportunities || []

  // Sections: the lots between one corner or railroad and the next.
  const sections = []
  {
    let run = []
    for (const space of spaces) {
      if (space.type === 'corner' || space.type === 'railroad') {
        if (run.length) sections.push(run)
        run = []
      } else if (space.type === 'lot') run.push(space.pos)
    }
    if (run.length) sections.push(run)
  }
  const sectionOf = (pos) => sections.find(list => list.includes(pos)) || [pos]

  let rng = null
  const random = () => (rng ? rng.next() : 0.5)
  const die = () => 1 + Math.floor(random() * 6)
  const throwDice = (given) => (Array.isArray(given) && given.length === 2 ? [...given] : [die(), die()])
  const isDouble = (dice) => dice[0] === dice[1]
  const sum = (dice) => dice[0] + dice[1]

  const wrap = (pos) => ((pos - 1) % size + size) % size + 1
  const ahead = (from, to) => ((to - from) % size + size) % size
  // Whether a move of `steps` forward from `from` reaches or passes the start.
  const reachesStart = (from, steps) => steps >= (ahead(from, startPos) || size)

  // --- money ----------------------------------------------------------------------
  //
  // Money moves between the players, the PUBLIC TREASURY and the MISCELLANEOUS
  // pile, which is the bank. What leaves or enters the pile is counted, so a
  // test can prove no money is made or lost anywhere else.

  function fromBank(s, seat, amount) {
    s.cash[seat] += amount
    s.bank.out += amount
  }

  function toBank(s, amount) {
    s.bank.in += amount
  }

  // A seat pays `amount` to another seat, 'treasury' or 'bank'. One who cannot
  // pays what he has; under the ordinary rules he then goes to the Poor House.
  // `rent`: a land rent, fine or bid paid in, which under the Single Tax goes
  // towards public purchases.
  function charge(s, seat, amount, to, rent = false) {
    if (amount <= 0 || to === seat) return true
    const paid = Math.min(s.cash[seat], amount)
    s.cash[seat] -= paid
    if (to === 'treasury') s.treasury += paid
    else if (to === 'bank') toBank(s, paid)
    else if (to !== seat) s.cash[to] += paid
    if (to === 'treasury' && rent && s.single) {
      s.single.fund += paid
      fund(s)
    }
    if (paid < amount) {
      s.events.push(`${seatLabel(seat)} cannot pay $${amount}`)
      if (!s.single && poorPos !== null) toPoorHouse(s, seat)
      return false
    }
    return true
  }

  const seatLabel = (seat) => `player ${seat + 1}`

  // --- rents -----------------------------------------------------------------------

  const houseCount = (s) => Object.values(s.houses).reduce((n, h) => n + h.count, 0)

  function tax(s) {
    let amount = 0
    for (const [built, value] of config.taxes || []) if (houseCount(s) >= built) amount = value
    return amount
  }

  // Land rent, doubled for each level of houses every lot of its section has.
  function landRent(s, pos) {
    const base = at(pos)?.rent || 0
    if (!houses.sectionDoubling) return base
    const level = Math.min(...sectionOf(pos).map(p => s.houses[p]?.count || 0))
    return base * 2 ** level
  }

  const houseRent = (s, pos) => (s.houses[pos]?.count || 0) * (houses.rent || 0)

  // What a franchise space charges a player who does not own it.
  function franchiseCharge(s, pos) {
    const owner = s.owners[pos]
    const space = at(pos)
    if (space.type === 'railroad') {
      const held = owner === undefined ? 0 : railroads.filter(p => s.owners[p] === owner).length
      return Number(config.railroads?.[held] ?? config.railroads?.[1] ?? space.fare ?? 0)
    }
    const cinch = owner !== undefined && utilities.every(p => s.owners[p] === owner)
    return cinch ? config.franchises.cinch : config.franchises.fee
  }

  const isPublic = (s, pos) => !!s.single?.public.includes(pos)
  const college = (s, pos) => !!s.single?.colleges.includes(pos)

  // What stopping on `pos` would ask of `seat`, before anything is bought:
  // whether he can afford the move.
  function costOf(s, seat, pos) {
    const space = at(pos)
    if (!space) return 0
    if (space.type === 'lot') {
      if (s.single) return landRent(s, pos) + (s.houses[pos] && s.houses[pos].owner !== seat ? houseRent(s, pos) : 0)
      const owner = s.owners[pos]
      if (owner === seat) return 0
      return landRent(s, pos) + houseRent(s, pos)
    }
    if (space.type === 'necessity' || space.split?.type === 'necessity') return s.single ? 0 : tax(s)
    if (space.type === 'railroad' || space.type === 'franchise') {
      if (isPublic(s, pos) || s.owners[pos] === seat) return 0
      return franchiseCharge(s, pos)
    }
    return 0
  }

  // --- the Single Tax ----------------------------------------------------------------
  //
  // Each `fund` in the PUBLIC TREASURY buys the next thing in turn: the
  // franchises in the order given (the holder is paid, or the bank if the card
  // is in the pack), then the Free Colleges, then a rise in wages.

  function fund(s) {
    if (!s.single) return
    const amount = single.fund
    // "When the cash in the PUBLIC TREASURY from land rents and fines amounts to $50"
    while (s.single.fund >= amount && s.treasury >= amount) {
      s.single.fund -= amount
      s.treasury -= amount
      const step = s.single.next
      const purchases = single.purchases || []
      const colleges = single.colleges || []
      if (step < purchases.length) {
        const pos = purchases[step]
        const holder = s.owners[pos]
        if (holder !== undefined) s.cash[holder] += amount
        else toBank(s, amount)
        delete s.owners[pos]
        s.pack = s.pack.filter(p => p !== pos)
        s.single.public.push(pos)
        s.events.push(`the public buys ${nameOf(pos)}${holder !== undefined ? ` from ${seatLabel(holder)}` : ''}; it is free`)
      } else if (step < purchases.length + colleges.length) {
        const pos = colleges[step - purchases.length]
        toBank(s, amount)
        s.single.colleges.push(pos)
        s.events.push(`a Free College is built on ${nameOf(pos)}`)
      } else {
        toBank(s, amount)
        s.wages = s.wages < single.wagesFrom ? single.wagesFrom : s.wages + single.wageStep
        s.events.push(`wages are raised to $${s.wages}`)
      }
      s.single.next++
    }
  }

  function startSingleTax(s) {
    // "Begin game under single tax with empty PUBLIC TREASURY."
    toBank(s, s.treasury)
    s.treasury = 0
    s.single = { next: 0, public: [], colleges: [], fund: 0 }
    s.events.push('the Single Tax is in operation')
  }

  // --- setting up ----------------------------------------------------------------------

  function shuffled(list) {
    const out = list.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  // "Determine first player by throwing dice": the highest throw, the tied
  // throwing again.
  function firstPlayer(count) {
    let seats = [...Array(count).keys()]
    while (seats.length > 1) {
      const thrown = seats.map(seat => [seat, sum(throwDice())])
      const best = Math.max(...thrown.map(([, n]) => n))
      seats = thrown.filter(([, n]) => n === best).map(([seat]) => seat)
    }
    return seats[0]
  }

  function opening(count) {
    const cashBySeats = config.startingCash
    const cash = typeof cashBySeats === 'object' ? Number(cashBySeats[count] ?? Object.values(cashBySeats)[0]) : Number(cashBySeats)
    const s = {
      board: Object.fromEntries(spaces.map(sp => [sp.pos, null])),
      phase: 'deal',
      first: 0,
      turnOf: 0,
      toMove: 0,
      positions: new Array(count).fill(startPos),
      cash: new Array(count).fill(cash),
      treasury: 0,
      bank: { out: 0, in: 0 },
      owners: {},
      houses: {},
      pack: [],
      dealt: [...Array(count)].map(() => []),
      bought: new Array(count).fill(false),
      luxuries: new Array(count).fill(0),
      education: new Array(count).fill(0),
      professors: new Array(count).fill(0),
      wagesTimes: new Array(count).fill(0),
      wages: config.wages,
      jail: {},
      poor: {},
      natural: {},
      votes: [],
      single: null,
      step: null,
      pending: null,
      events: [],
      _size: size,
    }
    const pack = shuffled(greenCards)
    if (config.monarch) {
      // "giving to one player all of the land and giving to the other players
      // all other advantages of the game. Provide each player with $100."
      const landlord = config.monarch.landlord
      s.cash = s.cash.map(() => config.monarch.cash)
      const others = [...Array(count).keys()].filter(seat => seat !== landlord)
      let i = 0
      for (const pos of pack) {
        if (lots.includes(pos)) s.owners[pos] = landlord
        else s.owners[pos] = others[i++ % others.length]
      }
      s.phase = 'play'
    } else {
      // "deal out one around, to the left, until 24 have been dealt, then place
      // the remainder of the pack on the board."
      for (let i = 0; i < config.deal && i < pack.length; i++) s.dealt[i % count].push(pack[i])
      s.pack = pack.slice(config.deal).sort((a, b) => a - b)
    }
    s.first = firstPlayer(count)
    if (s.phase === 'play') s.turnOf = s.toMove = s.first
    return s
  }

  // --- Jail, the Poor House, Natural Opportunities ---------------------------------------

  function toJail(s, seat) {
    s.positions[seat] = jailPos
    s.jail[seat] = 0
    s.events.push(`${seatLabel(seat)} goes to Jail`)
  }

  function toPoorHouse(s, seat) {
    s.positions[seat] = poorPos
    s.poor[seat] = true
    s.events.push(`${seatLabel(seat)} goes to the Poor House`)
  }

  function payWages(s, seat) {
    if (config.monarch && seat === config.monarch.landlord) return
    fromBank(s, seat, s.wages)
    s.wagesTimes[seat]++
    s.events.push(`wages $${s.wages}`)
  }

  // --- moving -------------------------------------------------------------------------
  //
  // A throw may take a player more than one way: back as well as forward
  // between the Chances, and on a double the "official pass" that jumps the
  // nine spaces between the next two corners (counting the jump as one). A way
  // that ends on Speculation may be refused; one that ends on Luxury may be
  // bought or turned back from.

  const luxuryPos = spaces.find(s => s.type === 'luxury')?.pos ?? null
  const nextCorner = (pos) => {
    const d = Math.min(...corners.map(c => ahead(pos, c) || size))
    return { at: wrap(pos + d), d }
  }

  function ways(s, seat, from, dice, { back = true, pass = true } = {}) {
    const total = sum(dice)
    const out = [{ how: 'move to', dest: wrap(from + total), wages: reachesStart(from, total), progress: total }]
    const [low, high] = config.eitherWay || []
    if (back && low !== undefined && from > low && from < high) out.push({ how: 'move back to', dest: wrap(from - total), wages: false, progress: -total })
    if (pass && config.officialPass && isDouble(dice)) {
      const first = nextCorner(from)
      if (first.d < total) {
        const second = nextCorner(first.at)
        const travelled = first.d + second.d + (total - first.d - 1)
        out.push({ how: 'use the pass to', dest: wrap(second.at + total - first.d - 1), wages: reachesStart(from, travelled), progress: travelled })
      }
    }
    const options = []
    for (const way of out) {
      const label = `${way.how} ${way.dest} ${nameOf(way.dest)}`
      if (way.dest === speculationPos) {
        options.push({ ...way, kind: 'speculate', action: `speculate (${label})` })
        if (!options.some(o => o.kind === 'stay')) options.push({ kind: 'stay', action: 'refuse to move' })
      } else if (way.dest === luxuryPos) {
        if (s.cash[seat] >= config.luxury.cost) options.push({ ...way, kind: 'luxury', action: `buy a luxury (${label})` })
        // "if he does not purchase it he moves backward from the space last occupied by him"
        const backTo = wrap(from - total)
        options.push({ kind: 'go', dest: backTo, wages: false, progress: -total, action: `decline the luxury: back to ${backTo} ${nameOf(backTo)}` })
      } else {
        options.push({ ...way, kind: 'go', action: label })
      }
    }
    return options
  }

  const wayCost = (s, seat, way) =>
    way.kind === 'go' ? costOf(s, seat, way.dest)
      : way.kind === 'speculate' ? config.speculation.ante
        : way.kind === 'luxury' ? config.luxury.cost
          : 0

  // Under the Single Tax a player who cannot afford any move his throw allows
  // goes to a NATURAL OPPORTUNITY space instead (Rule 8).
  function affordable(s, seat, options) {
    return options.filter(way => wayCost(s, seat, way) <= s.cash[seat])
  }

  function naturalWays() {
    return naturals.map((n, index) => ({ kind: 'natural', index, action: `go to ${n.name}` }))
  }

  // Offer the ways a throw allows, or take the only one.
  function offer(s, seat, options) {
    if (!options.length) return
    if (options.length === 1) return take(s, seat, options[0])
    s.step = { kind: 'route', seat, options }
    s.toMove = seat
  }

  function take(s, seat, way) {
    s.step = null
    if (way.kind === 'stay') { s.events.push('refuses to move'); return }
    if (way.kind === 'natural') {
      const n = naturals[way.index]
      s.natural[seat] = way.index
      s.positions[seat] = n.corner
      s.events.push(`to ${n.name}`)
      return
    }
    s.positions[seat] = way.dest
    s.events.push(`to ${way.dest} ${nameOf(way.dest)}`)
    if (way.wages) payWages(s, seat)
    if (way.kind === 'luxury') {
      charge(s, seat, config.luxury.cost, 'bank')
      s.luxuries[seat]++
      s.events.push(`buys a luxury for $${config.luxury.cost}`)
      return
    }
    if (way.kind === 'speculate') return speculate(s, seat)
    land(s, seat, way.dest)
  }

  // --- landing ------------------------------------------------------------------------

  function land(s, seat, pos) {
    const space = at(pos)
    if (!space) return
    if (isJailSpace(space)) {
      if (college(s, pos)) return attendCollege(s, seat)
      return toJail(s, seat)
    }
    if (space.split?.type === 'necessity' && !s.single) {
      charge(s, seat, tax(s), 'treasury')
      return
    }
    switch (space.type) {
      case 'lot': {
        if (s.single) {
          // Rule 4: the full land rent to the Treasury, then house rent to the
          // owner of any house, or the right to build on an unimproved lot.
          if (!charge(s, seat, landRent(s, pos), 'treasury', true)) return
          const house = s.houses[pos]
          if (house && house.owner !== seat) charge(s, seat, houseRent(s, pos), house.owner)
          else if (!house && s.cash[seat] >= houses.cost) {
            s.step = { kind: 'build-here', seat, pos }
            s.toMove = seat
          }
          return
        }
        const owner = s.owners[pos]
        if (owner === undefined) return auction(s, { pos, opener: seat, min: space.price, then: 'rent' })
        if (owner !== seat) charge(s, seat, landRent(s, pos) + houseRent(s, pos), owner)
        return
      }
      case 'necessity':
        if (!s.single) charge(s, seat, tax(s), 'treasury')
        return
      case 'railroad':
      case 'franchise': {
        if (isPublic(s, pos)) return
        const owner = s.owners[pos]
        if (owner === undefined) return auction(s, { pos, opener: seat, min: space.price, then: 'rent' })
        if (owner !== seat) charge(s, seat, franchiseCharge(s, pos), owner)
        return
      }
      case 'chance':
        return chance(s, seat)
      default:
        if (pos === speculationPos) return speculate(s, seat)
    }
  }

  function attendCollege(s, seat) {
    s.education[seat]++
    s.events.push('takes an Education card')
    if (s.education[seat] >= single.education) {
      s.education[seat] -= single.education
      s.professors[seat]++
      s.events.push('exchanges them for a Professor card')
    }
  }

  // --- auctions -----------------------------------------------------------------------
  //
  // Rule 7: the lander may buy at the sale price "provided no other player bids
  // more", and has "the first option" at the highest bid. The others bid in
  // turn from the lander's left; one who does not bid is out. Then the lander
  // buys at the highest price bid, or the highest bidder must take it.

  function auction(s, { pos, opener, min, then }) {
    const count = s.cash.length
    const extra = then === 'build' ? houses.cost : 0
    const queue = []
    for (let i = 1; i < count; i++) {
      const seat = (opener + i) % count
      if (s.cash[seat] >= min + extra) queue.push(seat)
    }
    s.step = { kind: 'auction', pos, opener, min, then, high: null, queue }
    nextBidder(s)
  }

  function nextBidder(s) {
    const step = s.step
    const done = !step.queue.length || (step.high && step.queue.length === 1 && step.queue[0] === step.high.seat)
    if (done) step.stage = 'option'
    s.toMove = done ? step.opener : step.queue[0]
  }

  const auctionPrice = (step) => (step.high ? step.high.amount : step.min)

  function bids(s) {
    const step = s.step
    const seat = step.queue[0]
    const extra = step.then === 'build' ? houses.cost : 0
    const amounts = step.high
      ? (config.bidSteps || [5]).map(n => step.high.amount + n)
      : [step.min, ...(config.bidSteps || [5]).map(n => step.min + n)]
    return amounts.filter(a => a > 0 && s.cash[seat] >= a + extra)
  }

  function settle(s, buyer, price) {
    const { pos, opener, then } = s.step
    s.step = null
    if (buyer !== null) {
      // Rule 4: "The bid money (or rent) is paid into the PUBLIC TREASURY."
      charge(s, buyer, price, 'treasury', then === 'build')
      if (then === 'build') {
        charge(s, buyer, houses.cost, 'bank')
        s.houses[pos] = { owner: buyer, count: 1 }
        s.events.push(`${seatLabel(buyer)} builds on ${nameOf(pos)}${price ? ` for $${price} and the house` : ''}`)
      } else {
        s.owners[pos] = buyer
        s.pack = s.pack.filter(p => p !== pos)
        s.events.push(`${seatLabel(buyer)} buys ${nameOf(pos)} for $${price}`)
      }
    } else {
      s.events.push(`nobody buys ${nameOf(pos)}`)
    }
    if (then === 'build') { s.toMove = opener; return }
    if (then === 'speculate') return speculate(s, opener, true)
    // "If the first player does not buy the lot and some other player does,
    // the first player pays the land rent to the purchaser. If no player buys
    // it the land rent is paid into the PUBLIC TREASURY."
    if (buyer === opener) return
    const space = at(pos)
    const amount = space.type === 'lot' ? landRent(s, pos) : franchiseCharge(s, pos)
    charge(s, opener, amount, buyer === null ? 'treasury' : buyer, space.type === 'lot')
  }

  // --- Speculation ---------------------------------------------------------------------

  // `settled`: the License has just been offered, so whoever holds it now (or
  // nobody: "if the card is purchased by no one at this time, he pays the
  // ante into the MISCELLANEOUS pile") stands.
  function speculate(s, seat, settled = false) {
    // "the ownership of Speculation card for Broker's License is determined as are Title Deeds under Rule 7"
    if (!settled && s.pack.includes(speculationPos)) {
      return auction(s, { pos: speculationPos, opener: seat, min: at(speculationPos).price, then: 'speculate' })
    }
    const rules = config.speculation
    const broker = s.owners[speculationPos]
    const payee = broker === undefined ? 'bank' : broker
    if (!charge(s, seat, rules.ante, payee)) return
    const dice = nextThrow()
    s.pending = dice
    const total = sum(dice)
    let win = 0
    if (isDouble(dice)) win = rules.payouts.double
    else if ((rules.skin || []).includes(total)) {
      s.events.push(`speculates: ${dice.join('+')}, a skin game`)
      if (broker !== undefined) {
        toJail(s, broker)
        delete s.owners[speculationPos]
        s.pack = [...s.pack, speculationPos].sort((a, b) => a - b)
      }
      return
    } else win = Number(rules.payouts[total] || 0)
    s.events.push(`speculates: ${dice.join('+')}, wins $${win}`)
    if (!win) return
    fromBank(s, seat, win)
    charge(s, seat, Math.round(win * rules.brokerShare), payee)
  }

  // --- Chance ---------------------------------------------------------------------------

  function chance(s, seat) {
    const pack = config.chance || []
    if (!pack.length) return
    const index = Number.isInteger(given.card) ? given.card % pack.length : Math.floor(random() * pack.length)
    const card = pack[index]
    s.events.push(`Chance: "${card.text}"`)
    if (card.take) fromBank(s, seat, card.take)
    if (card.pay) charge(s, seat, card.pay, 'treasury')
    if (card.jail) return toJail(s, seat)
    if (card.to !== undefined) {
      s.positions[seat] = card.to
      s.events.push(`to ${card.to} ${nameOf(card.to)}`)
      return
    }
    if (card.throw) {
      const dice = nextThrow()
      s.pending = dice
      const from = s.positions[seat]
      if (card.throw === 'back') {
        const dest = wrap(from - sum(dice))
        return take(s, seat, { kind: 'go', dest, wages: false })
      }
      return offer(s, seat, ways(s, seat, from, dice, { back: false }))
    }
  }

  // Throws a move asks for beyond its first: a move may say what they came up
  // with (`throws`), and a Chance card (`card`), so a test or a replay plays
  // that outcome.
  let given = {}
  const nextThrow = () => throwDice(Array.isArray(given.throws) && given.throws.length ? given.throws.shift() : null)

  function endTurn(s) {
    s.step = null
    s.turnOf = (s.turnOf + 1) % s.cash.length
    s.toMove = s.turnOf
  }

  // --- whose move, and what it may be ------------------------------------------------------

  function legalMoves(s) {
    const seat = s.toMove
    if (s.phase === 'deal') {
      const moves = s.dealt[seat].filter(pos => s.cash[seat] >= at(pos).price)
        .map(pos => ({ action: `buy ${nameOf(pos)}`, pos }))
      moves.push({ action: 'done buying' })
      return moves
    }
    const step = s.step
    if (step?.kind === 'route') return step.options.map(o => ({ action: o.action }))
    if (step?.kind === 'build-here') return [{ action: 'build here' }, { action: 'end turn' }]
    if (step?.kind === 'auction') {
      if (step.stage === 'option') {
        const price = auctionPrice(step)
        const extra = step.then === 'build' ? houses.cost : 0
        const moves = []
        if (s.cash[seat] >= price + extra) moves.push({ action: `${step.then === 'build' ? 'build' : 'buy'} for $${price}` })
        moves.push({ action: 'decline' })
        return moves
      }
      return [...bids(s).map(amount => ({ action: `bid ${amount}`, amount })), { action: 'no bid' }]
    }
    if (s.jail[seat] !== undefined) {
      const moves = []
      const out = s.jail[seat] >= config.jail.maxTurns
      if (s.cash[seat] >= config.jail.fine || out) moves.push({ action: `pay the $${config.jail.fine} fine` })
      if (!out) moves.push({ action: 'throw for a double' })
      return moves
    }
    const moves = [{ action: 'throw' }]
    if (s.natural[seat] !== undefined || s.poor[seat]) return moves
    if (s.cash[seat] >= houses.cost) {
      for (const pos of lots) {
        const house = s.houses[pos]
        if (s.single ? !house : s.owners[pos] === seat && (house?.count || 0) < houses.max) {
          moves.push({ action: `build on ${nameOf(pos)}`, pos })
        }
      }
    }
    if (single && !s.single && !s.votes.includes(seat)) moves.push({ action: 'vote for the Single Tax' })
    return moves
  }

  function play(slice, move) {
    const s = JSON.parse(JSON.stringify(slice))
    s.events = []
    given = { throws: Array.isArray(move.throws) ? move.throws.map(t => [...t]) : [], card: move.card }
    const seat = s.toMove
    const action = move.action
    const step = s.step

    if (s.phase === 'deal') {
      if (action === 'done buying') {
        // "Cards not purchased must be returned to the pack."
        s.pack = [...s.pack, ...s.dealt[seat]].sort((a, b) => a - b)
        s.dealt[seat] = []
        s.bought[seat] = true
        const count = s.cash.length
        const next = [...Array(count).keys()].map(i => (seat + 1 + i) % count).find(i => !s.bought[i])
        if (next === undefined) {
          s.phase = 'play'
          s.turnOf = s.toMove = s.first
          s.events.push(`${seatLabel(s.first)} throws highest and starts`)
        } else s.toMove = next
        return s
      }
      charge(s, seat, at(move.pos).price, 'treasury')
      s.owners[move.pos] = seat
      s.dealt[seat] = s.dealt[seat].filter(p => p !== move.pos)
      return s
    }

    if (step?.kind === 'route') {
      take(s, seat, step.options.find(o => o.action === action))
      if (!s.step) endTurn(s)
      return s
    }

    if (step?.kind === 'build-here') {
      s.step = null
      if (action === 'build here') {
        charge(s, seat, houses.cost, 'bank')
        s.houses[step.pos] = { owner: seat, count: 1 }
        s.events.push(`builds on ${nameOf(step.pos)}`)
      }
      endTurn(s)
      return s
    }

    if (step?.kind === 'auction') {
      if (step.stage === 'option') {
        const buyer = action === 'decline' ? (step.high ? step.high.seat : null) : seat
        settle(s, buyer, auctionPrice(step))
      } else if (action === 'no bid') {
        step.queue.shift()
        nextBidder(s)
        return s
      } else {
        step.high = { seat, amount: move.amount ?? Number(action.split(' ')[1]) }
        step.queue.push(step.queue.shift())
        s.events.push(`bids $${step.high.amount}`)
        nextBidder(s)
        return s
      }
      if (!s.step && step.then !== 'build') endTurn(s)
      return s
    }

    if (action.startsWith('pay the')) {
      charge(s, seat, config.jail.fine, 'treasury', true)
      delete s.jail[seat]
      s.leaving = seat
      return s
    }

    if (action === 'vote for the Single Tax') {
      s.votes.push(seat)
      s.events.push(`${seatLabel(seat)} votes for the Single Tax`)
      if (s.votes.length >= single.vote) startSingleTax(s)
      return s
    }

    if (action.startsWith('build on')) {
      if (s.single) {
        // Rule 4: "provided no other player bids against him for the privilege"
        auction(s, { pos: move.pos, opener: seat, min: 0, then: 'build' })
        return s
      }
      charge(s, seat, houses.cost, 'bank')
      const house = s.houses[move.pos] || { owner: seat, count: 0 }
      s.houses[move.pos] = { owner: seat, count: house.count + 1 }
      s.events.push(`builds on ${nameOf(move.pos)}`)
      return s
    }

    const dice = throwDice(move.dice)
    s.pending = dice
    s.events.push(`throws ${dice.join('+')}`)

    if (action === 'throw for a double') {
      if (!isDouble(dice)) {
        s.jail[seat]++
        endTurn(s)
        return s
      }
      delete s.jail[seat]
      offer(s, seat, ways(s, seat, config.jail.countFrom - 1, dice, { back: false, pass: false }))
      if (!s.step) endTurn(s)
      return s
    }

    let from = s.positions[seat]
    if (s.leaving === seat) {
      from = config.jail.countFrom - 1
      delete s.leaving
    }
    if (s.natural[seat] !== undefined) {
      // "just before throwing in his next turn he takes from the MISCELLANEOUS
      // pile the wages called for by the NATURAL OPPORTUNITY space ... pays his
      // rent for such space into the PUBLIC TREASURY, throws his dice, and
      // moves out."
      const n = naturals[s.natural[seat]]
      delete s.natural[seat]
      fromBank(s, seat, n.wages)
      charge(s, seat, n.rent, 'treasury', true)
      s.events.push(`collects $${n.wages} at ${n.name}`)
      from = n.corner
    }
    let options = ways(s, seat, from, dice)
    if (s.poor[seat]) {
      // "Then he throws again and moves out if he can afford to make the move."
      options = affordable(s, seat, options)
      if (!options.length) { s.events.push('stays in the Poor House'); endTurn(s); return s }
      delete s.poor[seat]
    } else if (s.single) {
      const can = affordable(s, seat, options)
      options = can.length ? can : naturalWays()
    }
    offer(s, seat, options)
    if (!s.step) endTurn(s)
    return s
  }

  // --- the end --------------------------------------------------------------------------

  function wealth(s, seat) {
    const cards = Object.entries(s.owners)
      .filter(([pos, owner]) => owner === seat && !(s.single && lots.includes(Number(pos)))).length
    const built = Object.values(s.houses).filter(h => h.owner === seat).reduce((n, h) => n + h.count, 0)
    return s.cash[seat] + config.cardValue * (cards + s.professors[seat]) +
      config.luxury.counts * s.luxuries[seat] + config.houseValue * built
  }

  function winner(s) {
    if (s.phase !== 'play' || s.step) return null
    if (!s.wagesTimes.some(n => n >= config.endAfterWages)) return null
    const scores = s.cash.map((_, seat) => wealth(s, seat))
    const best = Math.max(...scores)
    const leaders = scores.flatMap((n, seat) => (n === best ? [seat] : []))
    return leaders.length === 1 ? leaders[0] : 'draw'
  }

  function describeSeat(s, seat) {
    if (!s || !Array.isArray(s.cash)) return null
    const cards = Object.values(s.owners).filter(o => o === seat).length
    const built = Object.values(s.houses).filter(h => h.owner === seat).reduce((n, h) => n + h.count, 0)
    const parts = [`$${s.cash[seat]}`]
    if (cards) parts.push(`${cards} card${cards === 1 ? '' : 's'}`)
    if (built) parts.push(`${built} house${built === 1 ? '' : 's'}`)
    if (s.luxuries[seat]) parts.push(`${s.luxuries[seat]} luxur${s.luxuries[seat] === 1 ? 'y' : 'ies'}`)
    if (s.professors[seat]) parts.push(`${s.professors[seat]} Professor`)
    if (s.education[seat]) parts.push(`${s.education[seat]} Education`)
    parts.push(`wages ${s.wagesTimes[seat]}/${config.endAfterWages}`)
    if (s.jail[seat] !== undefined) parts.push('in Jail')
    if (s.poor[seat]) parts.push('in the Poor House')
    if (s.natural[seat] !== undefined) parts.push(`at ${naturals[s.natural[seat]].name}`)
    return `${parts.join(' · ')}  (worth ${wealth(s, seat)})`
  }

  // --- the AI ---------------------------------------------------------------------------
  //
  // Rules of thumb rather than a search: auctions put every other seat's
  // choices between a throw and its outcome, which a search cannot plan
  // through. Keep enough in hand for a trip round the board (Rule 1: "one
  // generally needs between $50 and $75 to pay expenses"), buy what is worth
  // more than it costs, and go where the throw costs least.

  const RESERVE = 75

  // What owning a card is worth to `seat`: what it counts at the end, and what
  // it may earn.
  function worth(s, seat, pos) {
    const space = at(pos)
    if (space.type === 'lot') return s.single ? 0 : config.cardValue + space.rent * 4
    if (space.type === 'railroad') return config.cardValue + 20 + 25 * railroads.filter(p => s.owners[p] === seat).length
    if (space.type === 'franchise') return config.cardValue + 20 + (utilities.some(p => s.owners[p] === seat) ? 60 : 0)
    return config.cardValue + 20
  }

  function wayScore(s, seat, way) {
    // Wages come once a lap, so every space forward is worth a share of them.
    let score = (way.progress || 0) * s.wages / size
    if (way.kind === 'stay') return 0
    if (way.kind === 'natural') return naturals[way.index].wages - naturals[way.index].rent
    if (way.kind === 'speculate') return score + 25
    if (way.kind === 'luxury') return score + (s.cash[seat] - config.luxury.cost >= RESERVE ? 25 : -50)
    const space = at(way.dest)
    score -= costOf(s, seat, way.dest)
    if (isJailSpace(space) && !college(s, way.dest)) score -= 40
    if (space.type === 'chance') score += 5
    if ((space.type === 'lot' || space.type === 'railroad' || space.type === 'franchise') && s.owners[way.dest] === undefined && !s.single) score += 10
    return score
  }

  function policy(view, seat, moves) {
    const s = view
    const pick = (action) => moves.find(m => m.action === action)
    if (s.phase === 'deal') {
      const buys = moves.filter(m => m.pos !== undefined)
        .filter(m => s.cash[seat] - at(m.pos).price >= RESERVE && at(m.pos).price <= worth(s, seat, m.pos))
        .sort((a, b) => worth(s, seat, b.pos) - worth(s, seat, a.pos))
      return buys[0] || pick('done buying')
    }
    const step = s.step
    if (step?.kind === 'route') {
      const scored = step.options.map(o => [wayScore(s, seat, o), o])
      scored.sort((a, b) => b[0] - a[0])
      return pick(scored[0][1].action)
    }
    if (step?.kind === 'build-here') return pick(s.cash[seat] - houses.cost >= RESERVE ? 'build here' : 'end turn')
    if (step?.kind === 'auction') {
      const value = step.then === 'build' ? 25 : worth(s, seat, step.pos)
      if (step.stage === 'option') {
        const buy = moves.find(m => m.action !== 'decline')
        const price = auctionPrice(step)
        return buy && price <= value && s.cash[seat] - price >= RESERVE / 2 ? buy : pick('decline')
      }
      const bid = moves.find(m => m.amount !== undefined && m.amount <= value && s.cash[seat] - m.amount >= RESERVE)
      return bid || pick('no bid')
    }
    if (s.jail[seat] !== undefined) {
      const pay = moves.find(m => m.action.startsWith('pay'))
      return pay && (s.cash[seat] - config.jail.fine >= RESERVE || !pick('throw for a double')) ? pay : pick('throw for a double')
    }
    const vote = pick('vote for the Single Tax')
    if (vote) return vote
    if (s.cash[seat] - houses.cost >= RESERVE * 2) {
      const builds = moves.filter(m => m.pos !== undefined)
      if (builds.length) {
        // Where a house earns most: the section nearest complete, then the dearest rent.
        const rank = (pos) => {
          const section = sectionOf(pos)
          const built = section.filter(p => (s.houses[p]?.count || 0) > (s.houses[pos]?.count || 0)).length
          return built * 100 + (at(pos).rent || 0)
        }
        builds.sort((a, b) => rank(b.pos) - rank(a.pos))
        return builds[0]
      }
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
      for (const { pos, seat, count } of readTrackHoldings ? readTrackHoldings(config.setup) : []) {
        if (seat < s.positions.length && at(pos)) s.houses[pos] = { owner: seat, count }
      }
      return s
    },

    // The houses, for the board to draw (`pos-6:h1x2`).
    trackHoldings(slice) {
      return Object.entries(slice?.houses || {}).map(([pos, h]) => ({ pos: Number(pos), seat: h.owner, count: h.count }))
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

    // The first player is decided by a throw of the dice (or, after the deal,
    // by the slice), not by seat order.
    firstPlayer(slice) {
      return slice && Number.isInteger(slice.toMove) ? slice.toMove : 0
    },

    // Who plays next is the game's to say: an auction passes the bidding round
    // the table and back to the lander, who then finishes his turn.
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
