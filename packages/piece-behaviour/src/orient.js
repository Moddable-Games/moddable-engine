// Turning a movement spec to face the way a seat advances.
//
// A spec is written from the first seat's side of the board: forward is up,
// row -1. A piece that cares which way it faces (`directional: true`) has to
// be turned for every other seat before it moves. Three plugins each did this
// with a copy of their own, and each copy covered a different part of a spec:
// chess reached into positional cases and kept a level component, xiangqi
// reached into `firstMove`, shogi turned seats that advance sideways. None did
// all of it, so a piece that needed two of those (Gygax Chess's Sylph for a
// seat advancing sideways) could not be played by any of them.
//
// `advance` is the seat's forward step as [dr, dc]: [-1, 0] for the first
// seat, [1, 0] for the seat opposite, [0, 1] or [0, -1] for a seat on a side.
//
// Two ways to face the other end of the board, and plugins differ on purpose:
//
//     rotate   a half turn: forward and left both reverse. Shogi's pieces are
//              turned round, and a lance or a gold general is the same piece
//              seen from the other side.
//     reflect  a mirror across the board's middle: forward reverses and left
//              stays left. Chess and xiangqi read their armies as mirror
//              images, the way a printed diagram shows them.
//
// The two differ only for a piece that is not symmetrical left to right, and
// only for the seat opposite. A seat on a side is a quarter turn either way.
//
// Only the row and column turn. A third component is a level on a stacked
// board, and up is up for every seat.

function turnOffset(offset, advance, mode) {
  const [ar, ac] = advance
  // An axial hex vector is { q, r }. The only turn a seat needs on a hex
  // board is a half turn, which negates both components as it does on a grid.
  if (offset && !Array.isArray(offset) && typeof offset === 'object') {
    return ar === 1 && ac === 0 ? { q: -offset.q, r: -offset.r } : offset
  }
  if (!Array.isArray(offset)) return offset
  const [dr, dc, ...level] = offset
  if (ar === 1 && ac === 0) return mode === 'reflect' ? [-dr, dc, ...level] : [-dr, -dc, ...level]
  if (ar === 0 && ac === 1) return [dc, -dr, ...level]
  if (ar === 0 && ac === -1) return [-dc, dr, ...level]
  return offset
}

/**
 * The spec as the seat advancing along `advance` moves it. Returns the spec
 * itself, unchanged, for a seat that advances up the board.
 *
 * Every place a spec holds movement is turned: offsets and directions, the
 * parts of a compose, the move and capture of a divergent piece, each case of
 * a positional piece, and a first move.
 */
export function orientSpec(spec, advance, mode = 'rotate') {
  if (!advance || (advance[0] === -1 && advance[1] === 0)) return spec
  if (Array.isArray(spec)) return spec.map(leg => orientSpec(leg, advance, mode))
  if (!spec || typeof spec !== 'object') return spec
  const turn = (s) => orientSpec(s, advance, mode)
  const out = { ...spec }
  if (Array.isArray(out.offsets)) out.offsets = out.offsets.map(o => turnOffset(o, advance, mode))
  if (Array.isArray(out.dirs)) out.dirs = out.dirs.map(o => turnOffset(o, advance, mode))
  if (out.divergent) out.divergent = { move: turn(out.divergent.move), capture: turn(out.divergent.capture) }
  if (out.firstMove) out.firstMove = turn(out.firstMove)
  if (out.type === 'compose' && Array.isArray(out.parts)) out.parts = out.parts.map(turn)
  // A positional piece keeps its movement inside its cases. The regions the
  // cases name are not turned: they are declared per seat where they differ.
  if (Array.isArray(out.cases)) out.cases = out.cases.map(c => ({ ...c, move: turn(c.move || c.spec) }))
  return out
}
