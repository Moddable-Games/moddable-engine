// A board seen from the other side of the table (engine#228).
//
// A flipped grid used to move only its pieces: the squares kept their places
// and their ids, so the piece drawn bottom-left stood on a rect that said it
// was the top-right square, and anything reading the drawing by its ids (a
// click, a highlight, a label) answered for the square on the other side.
//
// Here the layout itself is given a half turn about the centre of its cells.
// Every square, line and mark moves to where the half turn puts it and keeps
// its own id, so the drawing stays true to its ids. Text is not turned upside
// down: only where it stands moves. A rank or file label moves along its own
// edge, so files still run along the bottom and ranks up the side, in the
// order a player on that side reads them.

// Where the half turn takes a point.
const turnX = (x, c) => 2 * c.x - x
const turnY = (y, c) => 2 * c.y - y

// The middle of the cells, which is what the board turns about. Cells carry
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

// Each path command and which of its arguments are x and y. An arc's radii,
// rotation and flags are left alone: a half turn keeps an arc's size, the
// angle of its axis and the way it sweeps, and moves only its end point.
const PATH_ARGS = {
  M: 'xy', L: 'xy', T: 'xy', H: 'x', V: 'y', C: 'xyxyxy', S: 'xyxy', Q: 'xyxy',
  A: '-----xy', Z: '',
}

function turnPath(d, c) {
  const tokens = String(d).match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || []
  const out = []
  let cmd = null
  let args = ''
  let k = 0
  for (const token of tokens) {
    if (/[A-Za-z]/.test(token)) {
      cmd = token
      args = PATH_ARGS[cmd.toUpperCase()]
      if (args === undefined) throw new Error(`turnLayout: path command ${cmd} is not one a board draws`)
      k = 0
      out.push(cmd)
      continue
    }
    const role = args[k % args.length]
    const value = Number(token)
    const relative = cmd === cmd.toLowerCase()
    // A relative step is turned by turning its direction round; an absolute
    // point by turning it about the centre.
    if (role === 'x') out.push(String(relative ? -value : turnX(value, c)))
    else if (role === 'y') out.push(String(relative ? -value : turnY(value, c)))
    else out.push(token)
    k++
  }
  return out.join(' ')
}

const flipAnchor = { start: 'end', end: 'start' }

// Where the half turn puts a line of text. Text is placed by its baseline,
// which the grid sets 0.35 of the font size below the middle of the letters
// unless the text says its baseline is central. The middle of the letters is
// what is turned, and the baseline put back under it; turning the baseline
// itself left every turned label sitting high.
function turnTextY(attrs, c) {
  const y = Number(attrs.y || 0)
  const central = ['central', 'middle'].includes(attrs['dominant-baseline'])
  const drop = central ? 0 : 0.35 * (Number(attrs['font-size']) || 0)
  return turnY(y - drop, c) + drop
}

function turnElement(el, c) {
  if (!el || !el.tag) return el
  const a = { ...el.attrs }
  if (a.transform) throw new Error(`turnLayout: a ${el.tag} with its own transform cannot be turned point by point`)
  const num = (v) => Number(v)
  if (el.tag === 'rect') {
    a.x = turnX(num(a.x || 0), c) - num(a.width || 0)
    a.y = turnY(num(a.y || 0), c) - num(a.height || 0)
  } else if (el.tag === 'circle' || el.tag === 'ellipse') {
    a.cx = turnX(num(a.cx || 0), c)
    a.cy = turnY(num(a.cy || 0), c)
  } else if (el.tag === 'line') {
    a.x1 = turnX(num(a.x1 || 0), c); a.y1 = turnY(num(a.y1 || 0), c)
    a.x2 = turnX(num(a.x2 || 0), c); a.y2 = turnY(num(a.y2 || 0), c)
  } else if (el.tag === 'polygon' || el.tag === 'polyline') {
    a.points = String(a.points).trim().split(/\s+/).map(pt => {
      const [x, y] = pt.split(',').map(Number)
      return `${turnX(x, c)},${turnY(y, c)}`
    }).join(' ')
  } else if (el.tag === 'path') {
    a.d = turnPath(a.d, c)
  } else if (el.tag === 'text') {
    // Moved, not turned: writing on the board stays the right way up.
    a.x = turnX(num(a.x || 0), c)
    a.y = turnTextY(a, c)
    if (flipAnchor[a['text-anchor']]) a['text-anchor'] = flipAnchor[a['text-anchor']]
  } else if (el.tag !== 'g') {
    throw new Error(`turnLayout: a ${el.tag} is not a shape a board draws`)
  }
  const turned = { ...el, attrs: a }
  if (el.children) turned.children = el.children.map(child => turnElement(child, c))
  return turned
}

// A label beside the board moves along the edge it stands on: one below or
// above the cells moves only across, one to the side moves only up or down.
function turnLabel(el, c) {
  if (!el || el.tag !== 'text') return turnElement(el, c)
  const a = { ...el.attrs }
  const x = Number(a.x || 0)
  const y = Number(a.y || 0)
  const beside = x < c.left || x > c.right
  const aboveOrBelow = y < c.top || y > c.bottom
  // A label in a corner, beside the board and below it at once, stays put;
  // one standing over the cells themselves turns with them.
  if (!beside) a.x = turnX(x, c)
  if (!aboveOrBelow) a.y = turnTextY(a, c)
  return { ...el, attrs: a }
}

/**
 * A grid layout as seen from the other side: elements and cells given a half
 * turn about the centre of the cells, labels moved along their edges. Ids are
 * untouched, which is the point.
 *
 * @returns {{ layout: object, centre: { x: number, y: number } }}
 */
export function turnLayout(layout) {
  if (!layout.cells || !layout.cells.length) return { layout, centre: null }
  const c = cellsCentre(layout.cells)
  return {
    centre: c,
    layout: {
      ...layout,
      elements: layout.elements.map(el => turnElement(el, c)),
      cells: layout.cells.map(cell => ({ ...cell, x: turnX(cell.x, c), y: turnY(cell.y, c) })),
      labels: (layout.labels || []).map(el => turnLabel(el, c)),
    },
  }
}
