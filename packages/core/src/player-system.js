export function createPlayerSystem(config) {
  // Which seat opens. Nearly every game starts with the first seat, and the
  // index was written in rather than declared - so a game whose second seat
  // moves first could not say so.
  const { players, startIndex = 0, turnOrder = null } = config
  const sliceName = '__players'

  // A declared order, for a game whose seats do not simply take turns round
  // the table. Tandem Chess plays two boards in one game, and the turn-based
  // form its source gives - "South begins by moving a white piece. North
  // replies by moving a black piece followed by a white piece" - opens with
  // one seat and then repeats a cycle of four that keeps each board
  // alternating:
  //
  //     turnOrder: { opening: [0], cycle: [1, 2, 0, 3] }
  //
  // A seat that has been eliminated is skipped, so when one board finishes the
  // other carries on between its own two seats.
  const orderAt = turnOrder
    ? (step) => {
        const opening = turnOrder.opening || []
        if (step < opening.length) return opening[step]
        const cycle = turnOrder.cycle || []
        return cycle[(step - opening.length) % cycle.length]
      }
    : null

  // How far through the declared order a slice has got. One that does not
  // say is taken to stand at its seat's place in the cycle.
  function stepOf(s) {
    if (s.orderStep !== undefined && s.orderStep !== null) return s.orderStep
    const opening = turnOrder.opening || []
    const at = (turnOrder.cycle || []).indexOf(s.currentIndex)
    return at >= 0 ? opening.length + at : 0
  }

  function initState() {
    return {
      currentIndex: startIndex,
      passCount: 0,
      turnActions: 0,
      eliminated: [],
      // Seats commanded by another seat: { [commandedIdx]: commanderIdx }.
      // Elimination was modelled here from the start; being eliminated and
      // still having your pieces fight on for whoever killed you was not.
      controlledBy: {},
      // A seat that plays once after every other seat, rather than taking its
      // place in the rotation. Djambi's centre cell grants this.
      interleavedIndex: null,
      lastNormalIndex: 0,
      // How far through a declared `turnOrder` the game has got.
      orderStep: 0,
    }
  }

  function current(store) {
    const s = store.get(sliceName)
    return players[s.currentIndex]
  }

  function getCurrentIndex(store) {
    return store.get(sliceName).currentIndex
  }

  function nextActiveIndex(fromIndex, eliminated) {
    const len = players.length
    let idx = (fromIndex + 1) % len
    let checked = 0
    while (eliminated.includes(idx) && checked < len) {
      idx = (idx + 1) % len
      checked++
    }
    return idx
  }

  // With an interleaved seat set, the order is not a rotation. That seat plays
  // after each of the others: 0,1,0,2,0,3,0,1 with 0 interleaved. So the
  // rotation runs among everyone else and the interleaved seat is inserted
  // between its steps, which means remembering where the rotation had got to.
  function nextIndex(s) {
    // A players slice built by the AI's search records the seat to move and
    // no more: no eliminations, no step through the order. Asked about one,
    // this read `s.eliminated` of nothing and threw, so Vierschach's AI threw
    // whenever its search reached a seat with no move.
    const eliminated = s.eliminated || []
    if (orderAt) {
      let step = stepOf(s) + 1
      // A full lap of the cycle with nobody left to move ends the search.
      const limit = step + (turnOrder.opening || []).length + (turnOrder.cycle || []).length
      while (eliminated.includes(orderAt(step)) && step < limit) step++
      return { currentIndex: orderAt(step), orderStep: step, lastNormalIndex: s.currentIndex }
    }
    const interleaved = s.interleavedIndex
    if (interleaved === null || interleaved === undefined) {
      return { currentIndex: nextActiveIndex(s.currentIndex, eliminated), lastNormalIndex: s.currentIndex }
    }
    if (s.currentIndex !== interleaved) {
      // Someone else has just played; the interleaved seat answers.
      return { currentIndex: interleaved, lastNormalIndex: s.currentIndex }
    }
    // The interleaved seat has just played; the rotation resumes where it was,
    // skipping the interleaved seat since it plays every other turn anyway.
    const len = players.length
    let idx = (s.lastNormalIndex + 1) % len
    let checked = 0
    while ((eliminated.includes(idx) || idx === interleaved) && checked < len) {
      idx = (idx + 1) % len
      checked++
    }
    return { currentIndex: idx, lastNormalIndex: s.lastNormalIndex }
  }

  function advance(store) {
    const s = store.get(sliceName)
    store.set(sliceName, {
      ...s,
      ...nextIndex(s),
      passCount: 0,
      turnActions: 0,
    })
  }

  function pass(store) {
    const s = store.get(sliceName)
    store.set(sliceName, {
      ...s,
      ...nextIndex(s),
      passCount: s.passCount + 1,
      turnActions: 0,
    })
  }

  function getPassCount(store) {
    return store.get(sliceName).passCount
  }

  function forceTurn(playerId, store) {
    const idx = players.indexOf(playerId)
    if (idx === -1) throw new Error(`Unknown player: ${playerId}`)
    const s = store.get(sliceName)
    store.set(sliceName, { ...s, currentIndex: idx })
  }

  function isCurrentPlayer(playerId, store) {
    return current(store) === playerId
  }

  function getAll() {
    return [...players]
  }

  function getPlayerCount() {
    return players.length
  }

  function getActiveCount(store) {
    const s = store.get(sliceName)
    return players.length - s.eliminated.length
  }

  function isEliminated(playerIndex, store) {
    const s = store.get(sliceName)
    return s.eliminated.includes(playerIndex)
  }

  // One seat, or several at once: a board of Tandem Chess finishing takes both
  // of its seats out of the turn order together.
  function eliminate(playerIndex, store) {
    const s = store.get(sliceName)
    const seats = (Array.isArray(playerIndex) ? playerIndex : [playerIndex]).filter(i => !s.eliminated.includes(i))
    if (!seats.length) return
    store.set(sliceName, {
      ...s,
      eliminated: [...s.eliminated, ...seats],
    })
  }

  // One seat commands another's surviving pieces. The pieces keep their own
  // owner so they keep their colour on the board, which is what the physical
  // game does - a captured party fights on in its own livery.
  function setControl(commandedIndex, commanderIndex, store) {
    const s = store.get(sliceName)
    const controlledBy = { ...s.controlledBy }
    controlledBy[commandedIndex] = commanderIndex
    // A seat that already commanded others hands them on with itself.
    for (const [seat, holder] of Object.entries(controlledBy)) {
      if (Number(holder) === commandedIndex) controlledBy[seat] = commanderIndex
    }
    store.set(sliceName, { ...s, controlledBy })
  }

  function controllerOf(playerIndex, store) {
    const s = store.get(sliceName)
    const holder = s.controlledBy?.[playerIndex]
    return holder === undefined ? playerIndex : holder
  }

  // Every seat this one moves for, itself included.
  function seatsCommandedBy(playerIndex, store) {
    const s = store.get(sliceName)
    const seats = [playerIndex]
    for (const [seat, holder] of Object.entries(s.controlledBy || {})) {
      if (Number(holder) === playerIndex) seats.push(Number(seat))
    }
    return seats
  }

  // Who plays next, when the game rather than the rotation decides: a trick's
  // winner leads the next, and the holder of a named card opens (engine#176).
  function setCurrent(playerIndex, store) {
    const s = store.get(sliceName)
    if (playerIndex < 0 || playerIndex >= players.length) throw new Error(`No seat ${playerIndex}`)
    store.set(sliceName, { ...s, currentIndex: playerIndex, passCount: 0, turnActions: 0 })
  }

  function setInterleaved(playerIndex, store) {
    const s = store.get(sliceName)
    store.set(sliceName, { ...s, interleavedIndex: playerIndex })
  }

  function getInterleaved(store) {
    return store.get(sliceName).interleavedIndex ?? null
  }

  function incrementActions(store) {
    const s = store.get(sliceName)
    store.set(sliceName, { ...s, turnActions: s.turnActions + 1 })
  }

  function getTurnActions(store) {
    return store.get(sliceName).turnActions
  }

  // Who plays after the turn recorded in a players slice, without moving the
  // turn on: the declared order, eliminated seats and interleaving included.
  // A plugin judging a position for the seat about to move asks this rather
  // than working the order out a second time.
  function peekNext(state) {
    return nextIndex(state).currentIndex
  }

  // The seats due to play after the one recorded, each once, in the order
  // they will play: a plugin settling what a move did to everyone still to
  // move walks this, not the seat numbers (engine#246).
  function seatsAfter(state) {
    const seats = []
    // A search hands over the players record it carries, which need not list
    // the eliminated seats.
    let s = { ...state, eliminated: state.eliminated || [] }
    for (let i = 0; i < players.length * 4 && seats.length < players.length - 1; i++) {
      const next = nextIndex(s)
      s = { ...s, ...next }
      if (next.currentIndex === state.currentIndex) continue
      if (!seats.includes(next.currentIndex)) seats.push(next.currentIndex)
    }
    return seats
  }

  return {
    sliceName,
    initState,
    peekNext,
    seatsAfter,
    current,
    getCurrentIndex,
    advance,
    pass,
    getPassCount,
    forceTurn,
    isCurrentPlayer,
    getAll,
    getPlayerCount,
    getActiveCount,
    isEliminated,
    eliminate,
    setControl,
    controllerOf,
    seatsCommandedBy,
    setInterleaved,
    setCurrent,
    getInterleaved,
    incrementActions,
    getTurnActions,
  }
}
