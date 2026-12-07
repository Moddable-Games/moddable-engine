// A grid drawn flipped is the same drawing given a half turn (engine#228).
//
// The flip used to move the pieces and leave the squares, so a piece stood on
// a square whose id named the square opposite. Anything reading the drawing by
// its ids - a click, a highlight - answered for the wrong square.
//
// Measured on every playable grid variant: drawn flipped, each square is where
// a half turn about the board's centre puts it, under the same id, and the
// pieces are where the same half turn puts them. Squares and pieces moving
// together is what keeps the drawing true to its ids.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily } from '../src/play.js'
import { renderStateAsSvg } from '../src/render-helper.js'

const MANIFEST = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
const GALLERY = JSON.parse(readFileSync(join(process.cwd(), 'pieces', 'gallery-index.json'), 'utf8'))
const BOARDS = MANIFEST.filter(e => e.playable && !e.shape)

// Floor: a sweep that measured nothing would pass.
const GRID_FLOOR = 200

const attr = (tag, name) => {
  const m = tag.match(new RegExp(` ${name}="([^"]*)"`))
  return m ? Number(m[1]) : NaN
}

// Each square's centre by id, and every piece's centre. Squares drawn as
// rects or circles; a board of squares names a shape for each.
function measure(svg) {
  const squares = new Map()
  for (const m of svg.matchAll(/<(rect|circle)[^>]*data-sq="([^"]+)"[^>]*>/g)) {
    const tag = m[0]
    if (/class="highlight"/.test(tag)) continue
    const centre = m[1] === 'rect'
      ? { x: attr(tag, 'x') + attr(tag, 'width') / 2, y: attr(tag, 'y') + attr(tag, 'height') / 2 }
      : { x: attr(tag, 'cx'), y: attr(tag, 'cy') }
    squares.set(m[2], centre)
  }
  const pieces = [...svg.matchAll(/<image[^>]*>/g)].map(m => ({
    x: attr(m[0], 'x') + attr(m[0], 'width') / 2,
    y: attr(m[0], 'y') + attr(m[0], 'height') / 2,
  }))
  return { squares, pieces }
}

const key = (p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`

function checkVariant(family, variant) {
  const game = createGameForFamily(family, { variant, rngSeed: 1 })
  const opts = { variant, gallery: GALLERY }
  const up = renderStateAsSvg(family, game.getState(), opts)
  const turned = renderStateAsSvg(family, game.getState(), { ...opts, flipped: true })
  // Boards that are not grids turn the whole drawing with a transform, and
  // ring boards rebuild themselves turned; neither is what this measures.
  if (!up || !up.includes('data-sq') || /rotate\(180/.test(turned) || /<path[^>]*data-sq/.test(up)) return null
  const upBoards = boardsOf(up)
  const turnedBoards = boardsOf(turned)
  if (measure(up).squares.size < 4) return null
  if (upBoards.length !== turnedBoards.length) return `${family}/${variant}: ${upBoards.length} boards drawn, ${turnedBoards.length} flipped`
  for (let i = 0; i < upBoards.length; i++) {
    const wrong = turnedWrongly(measure(upBoards[i]), measure(turnedBoards[i]))
    if (wrong) return `${family}/${variant}${upBoards.length > 1 ? ` board ${i + 1}` : ''}: ${wrong}`
  }
  return 'ok'
}

// A game of several boards draws each in its own translated group, and each
// board turns about its own centre, in its own frame.
function boardsOf(svg) {
  const parts = svg.split(/<g transform="translate\([^)]*\)" data-layer="\d+">/)
  return parts.length > 1 ? parts.slice(1) : [svg]
}

function turnedWrongly(a, b) {
  const xs = [...a.squares.values()].map(p => p.x)
  const ys = [...a.squares.values()].map(p => p.y)
  const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  const turn = (p) => ({ x: 2 * c.x - p.x, y: 2 * c.y - p.y })
  const wrong = []
  for (const [id, p] of a.squares) {
    const q = b.squares.get(id)
    if (!q || key(q) !== key(turn(p))) wrong.push(id)
  }
  if (wrong.length) return `squares not turned with their ids: ${wrong.slice(0, 4).join(', ')}`
  const expected = a.pieces.map(turn).map(key).sort()
  const actual = b.pieces.map(key).sort()
  if (JSON.stringify(expected) !== JSON.stringify(actual)) return 'pieces did not turn with the squares'
  return null
}

describe('a flipped grid is the same drawing given a half turn', () => {
  const results = BOARDS.map(({ family, variant }) => {
    try { return checkVariant(family, variant) } catch (err) {
      // A track drawn from a data file the caller must hand in (the Landlord's
      // Game): not a grid, so not this check's to measure.
      if (/pass it as opts\.content/.test(err.message)) return null
      return `${family}/${variant} threw: ${err.message}`
    }
  })

  it('measures enough grid variants to mean something', () => {
    expect(results.filter(r => r === 'ok').length).toBeGreaterThanOrEqual(GRID_FLOOR)
  })

  it('every square keeps its id and every piece its square', () => {
    expect(results.filter(r => r && r !== 'ok')).toEqual([])
  })
})
