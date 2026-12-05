// Land and sea (engine#222, Tri-Tactics): which element each square is, and
// the fights the element decides before any table is read.
//
//   terrain:
//     sea        squares that are sea; every other square is land
//     river      squares that are whichever element stands on them
//     elements   { land: [types], sea: [types] } - each type's own element;
//                a type in neither has none and is at home anywhere
//     exempt     types never forfeit for being out of their element
//     riverCombat  { ships, land, except } - a ship on a river square beats
//                every land piece, and loses to `except`
//     coastCombat  { ships, land, except: [rules] } - a fight between a ship
//                and a land piece across the coast is lost by the attacker,
//                unless one of `except` ({ attacker, defender, result }) says
//                otherwise
//
// Types may be named by group wherever a type is named.
export function createTerrain(spec, { cellOf, isA }) {
  if (!spec) return null
  const sea = new Set((spec.sea || []).map(cellOf))
  const river = new Set((spec.river || []).map(cellOf))
  const elements = spec.elements || {}
  const exempt = spec.exempt || []

  function nativeOf(type) {
    for (const [element, refs] of Object.entries(elements)) {
      if (refs.some(ref => isA(type, ref))) return element
    }
    return null
  }

  // A river square is sea under a piece whose element is the sea, and land
  // under anything else.
  function elementAt(cell, piece) {
    if (river.has(cell)) return piece && nativeOf(piece.type) === 'sea' ? 'sea' : 'land'
    return sea.has(cell) ? 'sea' : 'land'
  }

  // The element a type must keep to, or null if it is at home anywhere.
  const boundTo = (type) => (exempt.some(ref => isA(type, ref)) ? null : nativeOf(type))

  const outOfElement = (piece, cell) => {
    const own = boundTo(piece.type)
    return own !== null && elementAt(cell, piece) !== own
  }

  // The result terrain decides on its own, or null to read on.
  function decide(attacker, defender, from, to) {
    // A piece caught out of its element is forfeit to anything not of it.
    if (outOfElement(defender, to) && nativeOf(attacker.type) !== nativeOf(defender.type)) return 'attacker'

    const rc = spec.riverCombat
    if (rc) {
      const shipOnRiver = (piece, cell) => river.has(cell) && isA(piece.type, rc.ships)
      if (shipOnRiver(attacker, from) && isA(defender.type, rc.land)) return isA(defender.type, rc.except) ? 'defender' : 'attacker'
      if (shipOnRiver(defender, to) && isA(attacker.type, rc.land)) return isA(attacker.type, rc.except) ? 'attacker' : 'defender'
    }

    const cc = spec.coastCombat
    if (cc && across(attacker, defender, from, to)) {
      const shipAndLand = (a, b) => isA(a.type, cc.ships) && isA(b.type, cc.land)
      if (shipAndLand(attacker, defender) || shipAndLand(defender, attacker)) {
        for (const rule of cc.except || []) {
          if (isA(attacker.type, rule.attacker) && isA(defender.type, rule.defender)) return rule.result
        }
        return 'defender'
      }
    }
    return null
  }

  const across = (attacker, defender, from, to) => elementAt(from, attacker) !== elementAt(to, defender)

  return { elementAt, across, decide, nativeOf, boundTo, isRiver: (cell) => river.has(cell), isSea: (cell) => sea.has(cell) }
}

// A value table (Tri-Tactics' card): `rows[attacker][i]` is the result when
// it attacks `columns[i]`. A cell is a type (that piece wins), or a symbol
// the `key` explains:
//   neither | both            nothing happens | both are removed
//   { coast: [types] }        the named types win across the coast; elsewhere
//                             nothing happens
//   { sea: [types], land: [types] }  who wins where both stand on the same
//                             element; across the coast nothing happens
export function createTable(spec, { isA, terrain }) {
  if (!spec) return null
  const column = new Map((spec.columns || []).map((type, i) => [type, i]))
  const key = spec.key || {}

  function winnerAmong(refs, attacker, defender) {
    if (refs.some(ref => isA(attacker.type, ref))) return 'attacker'
    if (refs.some(ref => isA(defender.type, ref))) return 'defender'
    return 'neither'
  }

  return function lookup(attacker, defender, from, to) {
    const row = spec.rows?.[attacker.type]
    const i = column.get(defender.type)
    if (!row || i === undefined) return null
    const cell = String(row[i] ?? '')
    if (cell === attacker.type) return 'attacker'
    if (cell === defender.type) return 'defender'
    const meaning = key[cell]
    if (meaning === undefined) throw new Error(`combat table: "${cell}" (${attacker.type} attacking ${defender.type}) is neither a type nor in the key`)
    if (meaning === 'neither' || meaning === 'both') return meaning
    const across = terrain ? terrain.across(attacker, defender, from, to) : false
    if (meaning.coast) return across ? winnerAmong(meaning.coast, attacker, defender) : 'neither'
    if (across) return 'neither'
    const element = terrain ? terrain.elementAt(from, attacker) : 'land'
    return winnerAmong(meaning[element] || [], attacker, defender)
  }
}
