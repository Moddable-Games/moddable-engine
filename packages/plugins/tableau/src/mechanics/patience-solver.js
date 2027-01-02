// A whole-deal solver for a patience layout with every card known: FreeCell
// deals every card face up, and a Klondike deal with its face-down cards and
// stock filled in by a guess (see `plannedMove` in patience.js). A policy that looks one move ahead,
// or searches only to the next card home, fills the free cells and jams: the
// dead end lies many moves behind the progress it chases (engine#285). This
// searches the whole deal to a win, best first, and the line it finds is
// then replayed move by move.
//
// The search knows nothing of any one game: it is handed the layout's own
// legal moves and the function that plays one, and reads the layout only for
// what every foundation game shares: columns, free cells, foundations built
// up by suit, and a stock and waste pile where the game has them.
//
//   legal(slice)         the moves from a layout
//   home(slice)          the moves that put a card home, found cheaply
//   play(move, slice)    the layout after a move
//   rank(id), suit(id), colour(id)   what a card is
//
// Returns `{ moves, solved }`: the moves from `slice` to a win, or, when none
// is found within `budget` layouts, the moves to the nearest layout reached,
// from which a fresh search starts with less left to do. Null when no move
// leads anywhere new.

// A card that may go home with nothing lost: an Ace or a Two, or a card whose
// two opposite-coloured suits are built at least to one below it, so nothing
// still in play could need it as a place to build.
function safeHome(id, slice, card) {
  const rank = card.rank(id)
  if (rank <= 2) return true
  const opposite = Object.entries(slice.foundations).filter(([key]) => card.colourOfSuit(key.split(':')[0]) !== card.colour(id))
  return opposite.length > 0 && opposite.every(([, pile]) => pile.length >= rank - 1)
}

// The layout as a string, for knowing one already seen. Columns and free
// cells are sets: the same cards in another column order is the same layout.
function layoutKey(slice) {
  const columns = slice.columns.map(col => col.map(x => x.id).join(',')).sort().join('|')
  const cells = slice.cells.filter(Boolean).sort().join(',')
  const home = Object.keys(slice.foundations).sort().map(key => slice.foundations[key].length).join(',')
  return `${columns}/${cells}/${home}/${(slice.stock || []).join(',')}/${(slice.waste || []).join(',')}`
}

// How far a layout is from done: every card not yet home, and for each suit the
// cards piled on the next one it needs, which must all move first (a card
// still in the stock or under the waste's top costs the same as two), and the
// face-down cards. Free
// cells in use and columns filled cost a little: they are the room a deal is
// solved with.
// What each face-down card costs: turning them over is most of what a
// Klondike deal asks, and a guide that did not count them solved 15 of 30
// deals seen whole, against 19 with (FreeCell has none).
const FACE_DOWN = 3

function distance(slice, card) {
  // Every card still to go home.
  const cells = slice.cells || []
  let total = 2 * (slice.columns.reduce((n, col) => n + col.length, 0) + (slice.stock || []).length + (slice.waste || []).length + cells.filter(Boolean).length)
  const depth = new Map()
  for (const col of slice.columns) col.forEach((x, at) => depth.set(x.id, col.length - 1 - at))
  for (const id of slice.stock || []) depth.set(id, 2)
  const waste = slice.waste || []
  waste.forEach((id, at) => depth.set(id, at === waste.length - 1 ? 0 : 2))
  for (const [key, pile] of Object.entries(slice.foundations)) {
    if (pile.length === 13) continue
    const suit = key.split(':')[0]
    const wanted = card.find(suit, pile.length + 1)
    total += (depth.get(wanted) ?? 0) * 3
  }
  total += FACE_DOWN * slice.columns.reduce((n, col) => n + col.filter(x => !x.up).length, 0)
  total += cells.filter(Boolean).length
  total += slice.columns.filter(col => col.length).length
  return total
}

// A binary heap of [priority, item], least first.
function createHeap() {
  const items = []
  return {
    get size() { return items.length },
    push(priority, item) {
      items.push([priority, item])
      let i = items.length - 1
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (items[parent][0] <= items[i][0]) break
        ;[items[parent], items[i]] = [items[i], items[parent]]
        i = parent
      }
    },
    pop() {
      const top = items[0]
      const last = items.pop()
      if (items.length) {
        items[0] = last
        let i = 0
        for (;;) {
          const l = 2 * i + 1, r = l + 1
          let least = i
          if (l < items.length && items[l][0] < items[least][0]) least = l
          if (r < items.length && items[r][0] < items[least][0]) least = r
          if (least === i) break
          ;[items[least], items[i]] = [items[i], items[least]]
          i = least
        }
      }
      return top[1]
    },
  }
}

// Plays every safe card home, as a player would without thinking, and
// returns the layout and the moves that did it.
function autoHome(slice, homeMoves, play, card) {
  const moves = []
  for (;;) {
    const home = homeMoves(slice).find(m => safeHome(m.cards[0], slice, card))
    if (!home || slice.finished !== null) return { slice, moves }
    moves.push(home)
    slice = play(home, slice)
  }
}

// How much a move's length counts against its distance: below 1, the search
// leans towards a short way home over the shortest, which a whole FreeCell
// deal is too big to find.
const PATH_WEIGHT = 0.3

export function solveLayout(start, { legal, home, play, card, budget = 60000 }) {
  const first = autoHome(start, home, play, card)
  if (first.slice.finished === 0) return { moves: first.moves, solved: true }
  const seen = new Set([layoutKey(first.slice)])
  const heap = createHeap()
  // Each entry: the layout, the moves to it, and how many.
  const startAway = distance(first.slice, card)
  heap.push(startAway, { slice: first.slice, path: first.moves, length: first.moves.length })
  let expanded = 0
  let nearest = null
  while (heap.size && expanded < budget) {
    const node = heap.pop()
    expanded++
    for (const move of legal(node.slice)) {
      const after = autoHome(play(move, node.slice), home, play, card)
      const path = [...node.path, move, ...after.moves]
      if (after.slice.finished === 0) return { moves: path, solved: true }
      if (after.slice.finished !== null) continue
      const key = layoutKey(after.slice)
      if (seen.has(key)) continue
      seen.add(key)
      const away = distance(after.slice, card)
      if (!nearest || away < nearest.away) nearest = { away, path }
      heap.push(away + PATH_WEIGHT * path.length, { slice: after.slice, path, length: path.length })
    }
  }
  // A line that ends no nearer than it began gains nothing; the caller has
  // its own judgement for that.
  return nearest && nearest.away < startAway ? { moves: nearest.path, solved: false } : null
}
