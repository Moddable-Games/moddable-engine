// A board seen from another seat at the table (engine#228, engine#230).
//
// A flipped grid used to move only its pieces: the squares kept their places
// and their ids, so the piece drawn bottom-left stood on a rect that said it
// was the top-right square, and anything reading the drawing by its ids (a
// click, a highlight, a label) answered for the square on the other side.
//
// Here the layout itself is turned: a half turn for the seat opposite, a
// quarter turn for the seats either side of a four-seat board, a third for a
// three-seat board. Every square, line and mark moves to where the turn puts
// it and keeps its own id, so the drawing stays true to its ids. The turn is
// about the centre of the cells on a grid, and about the middle of the
// drawing on any other board.
//
// Pieces and writing are not turned over: only where they stand moves. A
// piece that shows its owner by which way it points turns with the board when
// asked (`turnPieces`). A grid's rank and file labels keep their places round
// the edge, and each now names the line the turned board puts beside it, so
// they read in that player's order.

// --- Points ---

// The cosine and sine of a turn, exact at the quarters: a half turn written
// as Math.cos(Math.PI) put every square a hair off where it belongs.
function trig(degrees) {
  const d = ((degrees % 360) + 360) % 360
  const exact = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[d]
  if (exact) return exact
  const r = d * Math.PI / 180
  return [Math.cos(r), Math.sin(r)]
}

// Where the turn takes a point. SVG's y runs down, so a positive angle turns
// clockwise on the page, as a `rotate()` transform does.
function turnPoint(x, y, c) {
  const dx = x - c.x
  const dy = y - c.y
  return { x: c.x + dx * c.cos - dy * c.sin, y: c.y + dx * c.sin + dy * c.cos }
}

// A step (a relative path move) turns without moving.
function turnStep(dx, dy, c) {
  return { x: dx * c.cos - dy * c.sin, y: dx * c.sin + dy * c.cos }
}

// The middle of the cells, which is what a grid turns about. Cells carry
// their centres, so this is the centre of the playing area on a board of
// squares and on a board of points alike, whatever margin lies round it.
//
// The edges are half a cell out from the outermost centres, which is where
// a board of squares ends. A label's own baseline offset can put a rank
// number a little below the last centre; measured against the centres, the
// bottom rank's number read as a label under the board and stayed put.
export function cellsCentre(cells) {
  const xs = cells.map(c => c.x)
  const ys = cells.map(c => c.y)
  const half = spacing([...xs, ...ys]) / 2
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
    left: Math.min(...xs) - half, right: Math.max(...xs) + half,
    top: Math.min(...ys) - half, bottom: Math.max(...ys) + half,
  }
}

// The smallest step between two cells along either axis: one cell.
function spacing(values) {
  const sorted = [...new Set(values.map(v => Math.round(v * 100) / 100))].sort((a, b) => a - b)
  let step = Infinity
  for (let i = 1; i < sorted.length; i++) step = Math.min(step, sorted[i] - sorted[i - 1])
  return Number.isFinite(step) ? step : 0
}

// --- Paths ---

// Each path command and how many numbers one use of it takes.
const PATH_ARITY = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 }

// A path turned point by point. The walker follows the current point, since a
// horizontal line (`H`) turned a quarter is a vertical one and is written out
// as a line to its turned end. An arc keeps its radii and its flags (a turn
// keeps the way it sweeps), turns its axis by the angle and moves its end.
function turnPath(d, c) {
  const tokens = String(d).match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || []
  const out = []
  let at = { x: 0, y: 0 }
  let start = { x: 0, y: 0 }
  let i = 0
  let cmd = null
  const num = () => Number(tokens[i++])
  const pt = (p) => { const q = turnPoint(p.x, p.y, c); return `${q.x} ${q.y}` }
  const step = (dx, dy) => { const q = turnStep(dx, dy, c); return `${q.x} ${q.y}` }
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) {
      cmd = tokens[i++]
      if (PATH_ARITY[cmd.toUpperCase()] === undefined) throw new Error(`turnLayout: path command ${cmd} is not one a board draws`)
      if (cmd.toUpperCase() === 'Z') { out.push(cmd); at = start; continue }
    } else if (cmd === null) {
      throw new Error(`turnLayout: path "${d}" starts with a number`)
    }
    const upper = cmd.toUpperCase()
    const rel = cmd !== upper
    if (upper === 'H' || upper === 'V') {
      const v = num()
      const end = upper === 'H'
        ? { x: rel ? at.x + v : v, y: at.y }
        : { x: at.x, y: rel ? at.y + v : v }
      out.push(rel ? `l ${step(end.x - at.x, end.y - at.y)}` : `L ${pt(end)}`)
      at = end
      continue
    }
    if (upper === 'A') {
      const [rx, ry, rot, large, sweep, x, y] = [num(), num(), num(), num(), num(), num(), num()]
      const end = rel ? { x: at.x + x, y: at.y + y } : { x, y }
      const angle = (rot + c.angle) % 360
      out.push(`${cmd} ${rx} ${ry} ${angle} ${large} ${sweep} ${rel ? step(x, y) : pt(end)}`)
      at = end
      continue
    }
    const pairs = PATH_ARITY[upper] / 2
    const parts = [cmd]
    let end = at
    for (let k = 0; k < pairs; k++) {
      const x = num()
      const y = num()
      const p = rel ? { x: at.x + x, y: at.y + y } : { x, y }
      parts.push(rel ? step(x, y) : pt(p))
      end = p
    }
    out.push(parts.join(' '))
    at = end
    if (upper === 'M') {
      start = end
      // Numbers after a move's first pair are lines.
      cmd = rel ? 'l' : 'L'
    }
  }
  return out.join(' ')
}

// --- Text ---

// Text is placed by its baseline, which sits 0.35 of the font size below the
// middle of the letters unless the text says its baseline is central. The
// middle of the letters is what is turned, and the baseline put back under
// it; turning the baseline itself left every turned label sitting high.
function baselineDrop(attrs) {
  const central = ['central', 'middle'].includes(attrs['dominant-baseline'])
  return central ? 0 : 0.35 * (Number(attrs['font-size']) || 0)
}

// A half turn reverses which way text runs from its anchor; a quarter turn
// sends it along the other axis, where a centred anchor is the safe one.
function turnAnchor(anchor, c) {
  if (!anchor || anchor === 'middle') return anchor
  if (c.sin === 0) return c.cos < 0 ? { start: 'end', end: 'start' }[anchor] : anchor
  return 'middle'
}

// Writing kept the right way up: its middle moves, it does not turn over.
function turnText(attrs, c) {
  const drop = baselineDrop(attrs)
  const mid = turnPoint(Number(attrs.x || 0), Number(attrs.y || 0) - drop, c)
  const anchor = turnAnchor(attrs['text-anchor'], c)
  return { ...attrs, x: mid.x, y: mid.y + drop, ...(anchor ? { 'text-anchor': anchor } : {}) }
}

// Writing set at an angle (a label across the middle of a board) keeps its
// angle, as a piece does, and only its place turns. The middle of its letters
// is what turns, measured along the slant.
function turnTiltedText(attrs, c) {
  const m = /^\s*rotate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)\s*$/.exec(attrs.transform)
  if (!m) throw new Error(`turnLayout: writing set with "${attrs.transform}" cannot be turned point by point`)
  const slant = Number(m[1]) * Math.PI / 180
  const [cos, sin] = [Math.cos(slant), Math.sin(slant)]
  const [px, py] = [Number(m[2]), Number(m[3])]
  const drop = baselineDrop(attrs)
  // Where the middle of the letters is drawn, then where the turn puts it.
  const lx = Number(attrs.x || 0) - px
  const ly = Number(attrs.y || 0) - drop - py
  const middle = { x: px + lx * cos - ly * sin, y: py + lx * sin + ly * cos }
  const turned = turnPoint(middle.x, middle.y, c)
  // The text is drawn about its own turned pivot: undo the slant to read the
  // middle's offset from the pivot in the text's own frame.
  const pivot = turnPoint(px, py, c)
  const ox = turned.x - pivot.x
  const oy = turned.y - pivot.y
  const anchor = turnAnchor(attrs['text-anchor'], c)
  return {
    ...attrs,
    x: pivot.x + ox * cos + oy * sin,
    y: pivot.y - ox * sin + oy * cos + drop,
    transform: `rotate(${m[1]} ${pivot.x} ${pivot.y})`,
    ...(anchor ? { 'text-anchor': anchor } : {}),
  }
}

// --- Elements ---

// Things with no place of their own: definitions, filters and their steps.
// A filter's region is measured on whatever uses it, so it moves with that.
const PLACELESS = new Set(['defs', 'filter', 'feDropShadow', 'feGaussianBlur', 'feOffset', 'feMerge', 'feMergeNode',
  'feFlood', 'feComposite', 'feColorMatrix', 'title', 'desc', 'linearGradient', 'radialGradient', 'stop'])

// A group turned about a point (a piece pointing at the seat it belongs to)
// keeps its angle once the point itself is moved: the piece is moved, not
// turned over. Where pieces point at their owner it turns with the board too.
function turnRotation(transform, c, extra) {
  const m = /^\s*rotate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+))?\s*\)\s*$/.exec(transform)
  if (!m) throw new Error(`turnLayout: a transform "${transform}" cannot be turned point by point`)
  const p = turnPoint(m[2] === undefined ? 0 : Number(m[2]), m[3] === undefined ? 0 : Number(m[3]), c)
  return `rotate(${(Number(m[1]) + extra) % 360} ${p.x} ${p.y})`
}

// The box a turned rect covers. A quarter turn of a rect is a rect; any other
// turn is not, so a rect that is not the board's frame is drawn as the
// polygon of its turned corners.
function turnRect(el, a, c) {
  const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(k => Number(a[k] || 0))
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => turnPoint(px, py, c))
  if (c.square) {
    const xs = corners.map(p => p.x)
    const ys = corners.map(p => p.y)
    return { ...el, attrs: { ...a, x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } }
  }
  const { x: _x, y: _y, width: _w, height: _h, rx: _rx, ry: _ry, ...rest } = a
  return { ...el, tag: 'polygon', attrs: { ...rest, points: corners.map(p => `${p.x},${p.y}`).join(' ') } }
}

function turnElement(el, c, inTurnedGroup = false) {
  if (!el || !el.tag) return el
  if (PLACELESS.has(el.tag)) return el
  const a = { ...el.attrs }
  // The table a board sits on - a rect round every cell - stays where it is
  // for a turn that is not a quarter: a star board's frame turned by a third
  // would sit askew round a board that looks the same as before.
  if (el.tag === 'rect' && !c.square && c.frames && c.frames(a)) return el
  if (a.transform && el.tag === 'text') return { ...el, attrs: turnTiltedText(a, c) }
  if (a.transform) {
    if (el.tag !== 'g') throw new Error(`turnLayout: a ${el.tag} with its own transform cannot be turned point by point`)
    // A group placed as a frame - moved to a point, then turned - holds its
    // drawing in its own coordinates: a space on a track, say. The frame
    // moves to where the turn puts its point and turns with the board, so a
    // space faces the seat the board now faces. Its contents stay in its frame.
    const frame = /^\s*translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)(?:\s*rotate\(\s*(-?[\d.]+)\s*\))?\s*$/.exec(a.transform)
    if (frame) {
      const p = turnPoint(Number(frame[1]), Number(frame[2]), c)
      a.transform = `translate(${p.x},${p.y}) rotate(${(Number(frame[3] || 0) + c.angle) % 360})`
      return { ...el, attrs: a }
    }
    const holdsPiece = (el.children || []).some(child => child.tag === 'image')
    a.transform = turnRotation(a.transform, c, c.turnPieces && holdsPiece ? c.angle : 0)
  }
  const num = (v) => Number(v || 0)
  if (el.tag === 'rect') return turnRect(el, a, c)
  if (el.tag === 'image') {
    const w = num(a.width)
    const h = num(a.height)
    const mid = turnPoint(num(a.x) + w / 2, num(a.y) + h / 2, c)
    a.x = mid.x - w / 2
    a.y = mid.y - h / 2
    // A piece standing on its own (no seat turn round it) that points at its
    // owner turns about its own middle.
    if (c.turnPieces && !inTurnedGroup) a.transform = `rotate(${c.angle} ${mid.x} ${mid.y})`
  } else if (el.tag === 'circle' || el.tag === 'ellipse') {
    const p = turnPoint(num(a.cx), num(a.cy), c)
    a.cx = p.x
    a.cy = p.y
    if (el.tag === 'ellipse' && c.sin !== 0 && c.cos === 0) [a.rx, a.ry] = [a.ry, a.rx]
  } else if (el.tag === 'line') {
    const p1 = turnPoint(num(a.x1), num(a.y1), c)
    const p2 = turnPoint(num(a.x2), num(a.y2), c)
    Object.assign(a, { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y })
  } else if (el.tag === 'polygon' || el.tag === 'polyline') {
    a.points = String(a.points).trim().split(/\s+/).map(pt => {
      const [x, y] = pt.split(',').map(Number)
      const p = turnPoint(x, y, c)
      return `${p.x},${p.y}`
    }).join(' ')
  } else if (el.tag === 'path') {
    a.d = turnPath(a.d, c)
  } else if (el.tag === 'text') {
    return { ...el, attrs: turnText(a, c) }
  } else if (el.tag !== 'g') {
    throw new Error(`turnLayout: a ${el.tag} is not a shape a board draws`)
  }
  const turned = { ...el, attrs: a }
  if (el.children) {
    const turnedGroup = inTurnedGroup || !!el.attrs?.transform
    turned.children = el.children.map(child => turnElement(child, c, turnedGroup))
  }
  return turned
}

// --- Labels ---

// Which edge of the board a label stands beside, if one: a label in a corner
// (beside the board and below it at once) is none, and stays put.
function sideOf(x, y, box) {
  const beside = x < box.left ? 'left' : x > box.right ? 'right' : null
  const aboveOrBelow = y < box.top ? 'top' : y > box.bottom ? 'bottom' : null
  if (beside && aboveOrBelow) return 'corner'
  return beside || aboveOrBelow
}

const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }

// Rank and file labels keep their places round the board. Each label's place
// on the board's edge is turned with the board, which tells which edge, and
// where along it, the line it names now lies. It is then written where the
// unturned board writes labels on that edge, in the same way; an edge the
// board does not label sends it to the edge opposite, so files stay along the
// bottom and ranks up the side, read in the order the player sees them.
function turnLabels(labels, c) {
  const box = c.box
  const sides = {}
  for (const el of labels) {
    if (!el || el.tag !== 'text') continue
    const side = sideOf(Number(el.attrs.x || 0), Number(el.attrs.y || 0) - baselineDrop(el.attrs), box)
    if (side && side !== 'corner' && !sides[side]) sides[side] = el.attrs
  }
  const near = (a, b) => Math.abs(a - b) < 0.5
  return labels.map(el => {
    if (!el || el.tag !== 'text') return turnElement(el, c)
    const a = el.attrs
    const x = Number(a.x || 0)
    const mid = Number(a.y || 0) - baselineDrop(a)
    const side = sideOf(x, mid, box)
    if (side === 'corner') return el
    if (!side) return { ...el, attrs: turnText(a, c) }
    const onEdge = { left: [box.left, mid], right: [box.right, mid], top: [x, box.top], bottom: [x, box.bottom] }[side]
    const q = turnPoint(onEdge[0], onEdge[1], c)
    let to = near(q.x, box.left) ? 'left' : near(q.x, box.right) ? 'right' : near(q.y, box.top) ? 'top' : 'bottom'
    if (!sides[to] && sides[OPPOSITE[to]]) to = OPPOSITE[to]
    const ref = sides[to]
    if (!ref) return { ...el, attrs: turnText(a, c) }
    const placed = { ...a, 'text-anchor': ref['text-anchor'], 'dominant-baseline': ref['dominant-baseline'] }
    if (!placed['text-anchor']) delete placed['text-anchor']
    if (!placed['dominant-baseline']) delete placed['dominant-baseline']
    if (to === 'left' || to === 'right') {
      placed.x = Number(ref.x)
      placed.y = q.y + baselineDrop(placed)
    } else {
      placed.x = q.x
      placed.y = Number(ref.y)
    }
    return { ...el, attrs: placed }
  })
}

// --- The turn ---

// A turn the board has: its cells land on its cells. A quarter turn of an
// oblong board, or a third of a square one, would leave the board a
// different shape, and a seat would see squares where there are none.
function landsOnItself(cells, c) {
  const tolerance = Math.max(0.5, spacing([...cells.map(p => p.x), ...cells.map(p => p.y)]) / 4)
  const at = cells.map(p => [p.x, p.y])
  return cells.every(p => {
    const q = turnPoint(p.x, p.y, c)
    return at.some(([x, y]) => Math.abs(x - q.x) < tolerance && Math.abs(y - q.y) < tolerance)
  })
}

/**
 * A board layout as one seat sees it: turned by `turn` (a fraction of a full
 * turn, clockwise on the page: 1/2 for the seat opposite, 1/4 and 3/4 for the
 * seats either side, 1/3 and 2/3 round a three-seat board). Ids are
 * untouched, which is the point, and nothing is turned upside down.
 *
 * A grid turns about the centre of its cells and its labels keep their places
 * round the edge. Any other board names its centre (the middle of its drawing,
 * for a half turn); a turn other than a half is made about the middle of its
 * cells, since that is what the board's shape is symmetric about. A turn
 * under which the cells do not land on cells throws.
 *
 * @param {object} layout   { width, height, elements, cells, labels }
 * @param {{ turn?: number, centre?: {x,y}, turnPieces?: boolean }} [opts]
 * @returns {{ layout: object, centre: object|null, angle: number }}
 */
export function turnLayout(layout, { turn = 0.5, centre, turnPieces = false } = {}) {
  const angle = ((Math.round(turn * 360 * 1000) / 1000) % 360 + 360) % 360
  if (!angle) return { layout, centre: null, angle: 0 }
  const cells = layout.cells || []
  const placed = cells.filter(cell => Number.isFinite(cell.x) && Number.isFinite(cell.y))
  const fromCells = placed.length ? cellsCentre(placed) : null
  const about = angle === 180 && centre ? centre : fromCells ? { x: fromCells.x, y: fromCells.y } : centre
  if (!about) return { layout, centre: null, angle: 0 }
  const [cos, sin] = trig(angle)
  const open = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity }
  const box = fromCells || open
  const c = { x: about.x, y: about.y, cos, sin, angle, square: angle % 90 === 0, turnPieces, box }
  // The table a board sits on: a rect holding every cell.
  if (fromCells) {
    c.frames = (a) => {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(k => Number(a[k] || 0))
      return x <= fromCells.left && y <= fromCells.top && x + w >= fromCells.right && y + h >= fromCells.bottom
    }
  }
  if (angle !== 180 && placed.length && !landsOnItself(placed, c)) {
    throw new Error(`turnLayout: this board does not look the same turned by ${turn} of a turn: its cells do not land on cells`)
  }
  return {
    centre: c,
    angle,
    layout: {
      ...layout,
      elements: layout.elements.map(el => turnElement(el, c)),
      cells: cells.map(cell => {
        if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return cell
        const p = turnPoint(cell.x, cell.y, c)
        return { ...cell, x: p.x, y: p.y }
      }),
      labels: turnLabels(layout.labels || [], c),
    },
  }
}

// --- Each seat's turn ---

// A turn written in frontmatter: a number, or a fraction such as "1/3",
// which says a third exactly where 0.333 does not.
function readTurn(value) {
  if (typeof value === 'number') return value
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(value))
  if (m && Number(m[2])) return Number(m[1]) / Number(m[2])
  const n = Number(value)
  if (String(value).trim() !== '' && Number.isFinite(n)) return n
  throw new Error(`seatTurns: "${value}" is not a fraction of a turn`)
}

/**
 * The turn a seat sees the board from: how far round the drawing turns,
 * clockwise, so that the seat's own side is at the bottom.
 *
 * A variant declares its seats' turns as `render.seatTurns`, one per seat in
 * seat order (`[0, "3/4", "1/2", "1/4"]` round a square board, `[0, "1/3",
 * "2/3"]` round Yalta's). Undeclared, two seats face each other ([0, 1/2])
 * and every other seat sees the board as drawn.
 *
 * @param {object} resolved   the variant's resolved frontmatter
 * @param {number} seat       0-based
 * @param {number} [seatCount]  defaults to the players the variant names
 */
export function seatTurnFrom(resolved, seat, seatCount) {
  const declared = resolved?.render?.seatTurns
  if (Array.isArray(declared) && declared[seat] !== undefined) return readTurn(declared[seat])
  const seats = seatCount ?? (Array.isArray(resolved?.players) ? resolved.players.length : 2)
  if (seats === 2) return seat === 1 ? 0.5 : 0
  return 0
}
