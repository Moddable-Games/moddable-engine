// A board drawn flipped is the same drawing given a half turn (engine#228).
//
// The flip used to move the pieces and leave the squares, so a piece stood on
// a square whose id named the square opposite. Anything reading the drawing by
// its ids - a click, a highlight - answered for the wrong square.
//
// Measured on every playable board: drawn flipped, each square or point is
// where a half turn puts it, under the same id, and the pieces are where the
// same half turn puts them. Squares and pieces moving together is what keeps
// the drawing true to its ids.
//
// Boards that are not grids used to be turned by one rotation round the whole
// drawing, which stood every piece on its head: a chess piece on a hex board
// upside down. Pieces are now moved, never turned over, so no group may turn
// the drawing wholesale.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily, resolveFromDisk } from '../src/play.js'
import { renderStateAsSvg } from '../src/render-helper.js'
import { attachPieceImages } from '../../render/src/render-engine.js'

const MANIFEST = JSON.parse(readFileSync(join(process.cwd(), 'play', 'playability-manifest.json'), 'utf8'))
const CONTENT = JSON.parse(readFileSync(join(process.cwd(), 'data', 'landlords-game-boards.json'), 'utf8'))
const GALLERY = JSON.parse(readFileSync(join(process.cwd(), 'pieces', 'gallery-index.json'), 'utf8'))
const BOARDS = MANIFEST.filter(e => e.playable && !e.shape)

// Floor: a sweep that measured nothing would pass.
const BOARD_FLOOR = 260

const attr = (tag, name) => {
  const m = tag.match(new RegExp(` ${name}="([^"]*)"`))
  return m ? Number(m[1]) : NaN
}

// The middle of a polygon: the mean of its corners, which a half turn keeps.
function polygonCentre(tag) {
  const points = (tag.match(/ points="([^"]*)"/) || [])[1]
  const xy = String(points || '').trim().split(/\s+/).map(p => p.split(',').map(Number))
  return { x: xy.reduce((t, p) => t + p[0], 0) / xy.length, y: xy.reduce((t, p) => t + p[1], 0) / xy.length }
}

// Each square's centre by id, and every piece's centre. Squares drawn as
// rects, circles, ellipses or polygons (hexes, triangles).
function measure(svg) {
  const squares = new Map()
  for (const m of svg.matchAll(/<(rect|circle|ellipse|polygon)[^>]*data-sq="([^"]+)"[^>]*>/g)) {
    const tag = m[0]
    if (/class="highlight"/.test(tag)) continue
    const centre = m[1] === 'rect'
      ? { x: attr(tag, 'x') + attr(tag, 'width') / 2, y: attr(tag, 'y') + attr(tag, 'height') / 2 }
      : m[1] === 'polygon' ? polygonCentre(tag)
        : { x: attr(tag, 'cx'), y: attr(tag, 'cy') }
    // A point drawn twice (a ring and its hit area) is one point.
    if (!squares.has(m[2])) squares.set(m[2], centre)
  }
  // A piece's angle: its own turn, or the turn of the group just round it.
  const pieces = [...svg.matchAll(/(?:<g transform="rotate\((-?[\d.]+)[^"]*"[^>]*>)?<image([^>]*)>/g)].map(m => {
    const tag = m[0]
    const own = tag.match(/<image[^>]* transform="rotate\((-?[\d.]+)/)
    return {
      x: attr(tag.slice(tag.indexOf('<image')), 'x') + attr(tag.slice(tag.indexOf('<image')), 'width') / 2,
      y: attr(tag.slice(tag.indexOf('<image')), 'y') + attr(tag.slice(tag.indexOf('<image')), 'height') / 2,
      angle: ((Number(m[1] || 0) + Number(own ? own[1] : 0)) % 360 + 360) % 360,
      href: (tag.match(/<image[^>]* href="([^"]*)"/) || [])[1],
    }
  })
  return { squares, pieces }
}

// Within a hundredth of a unit: rounding both to a decimal place split values
// that sat on a half (244.65) to either side of it.
const near = (p, q) => Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01

function checkVariant(family, variant) {
  const game = createGameForFamily(family, { variant, rngSeed: 1 })
  const opts = { variant, gallery: GALLERY, content: CONTENT }
  const up = renderStateAsSvg(family, game.getState(), opts)
  const turned = renderStateAsSvg(family, game.getState(), { ...opts, flipped: true })
  if (!up) return null
  const wholesale = turnsWholesale(turned)
  if (wholesale) return `${family}/${variant}: ${wholesale}`
  // Ring boards rebuild themselves turned, with cells drawn as paths; a board
  // with no ids has no squares to measure.
  if (!up.includes('data-sq') || /<path[^>]*data-sq/.test(up)) return null
  const upBoards = boardsOf(up)
  const turnedBoards = boardsOf(turned)
  if (measure(up).squares.size < 4) return null
  if (upBoards.length !== turnedBoards.length) return `${family}/${variant}: ${upBoards.length} boards drawn, ${turnedBoards.length} flipped`
  for (let i = 0; i < upBoards.length; i++) {
    const wrong = turnedWrongly(measure(upBoards[i]), measure(turnedBoards[i]), directional(family, variant))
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

// A rotation that holds more than one thing - groups inside it - is turning
// the drawing, not a piece or a wall. That is what stood pieces on their heads.
function turnsWholesale(svg) {
  for (const m of svg.matchAll(/<g transform="rotate\(([^)]*)\)"[^>]*>/g)) {
    const inside = svg.slice(m.index + m[0].length, svg.indexOf('</g>', m.index + m[0].length))
    if (inside.includes('<g')) return `the drawing is turned by rotate(${m[1]}), pieces and all`
  }
  return null
}

// A half turn takes a point p to 2c - p. Where the centre c lies is the
// board's own business (a grid turns about its squares, a hex board about the
// middle of its drawing), so it is read off the first square and every other
// square and piece must agree with it.
// Pieces that show their owner by which way they point (shogi's) point the
// other way on a flipped board. Where the set draws each side its own way,
// a piece is drawn with the other side's artwork for the same piece, so the
// writing sits as the set drew it for that side; otherwise it turns half
// round. Null for pieces with no direction, which keep their angle and art.
function directional(family, variant) {
  const resolved = resolveFromDisk(family, variant)
  if (!resolved?.pieces?.directional) return null
  const images = attachPieceImages(resolved, GALLERY).images || {}
  const other = new Map()
  if (!resolved.pieceRotations) {
    for (const [key, href] of Object.entries(images)) {
      const pair = key[0] === 'w' ? images['b' + key.slice(1)] : null
      if (pair) { other.set(href, pair); other.set(pair, href) }
    }
  }
  return { other }
}

function turnedWrongly(a, b, pointsAtOwner) {
  const [firstId, first] = a.squares.entries().next().value
  const firstTurned = b.squares.get(firstId)
  if (!firstTurned) return `square ${firstId} missing when flipped`
  const c = { x: (first.x + firstTurned.x) / 2, y: (first.y + firstTurned.y) / 2 }
  const turn = (p) => ({ x: 2 * c.x - p.x, y: 2 * c.y - p.y })
  const wrong = []
  for (const [id, p] of a.squares) {
    const q = b.squares.get(id)
    if (!q || !near(q, turn(p))) wrong.push(id)
  }
  if (wrong.length) return `squares not turned with their ids: ${wrong.slice(0, 4).join(', ')}`
  // Each piece where the half turn puts it, matched one to one, and pointing
  // the way it should: half round for a piece that points at its owner, as
  // it was for any other.
  const unmatched = [...b.pieces]
  for (const p of a.pieces) {
    const at = turn(p)
    const i = unmatched.findIndex(q => near(at, q))
    if (i < 0) return 'pieces did not turn with the squares'
    const q = unmatched[i]
    const swaps = pointsAtOwner && pointsAtOwner.other.has(p.href)
    const want = {
      angle: pointsAtOwner && !swaps ? (p.angle + 180) % 360 : p.angle,
      href: swaps ? pointsAtOwner.other.get(p.href) : p.href,
    }
    if (q.angle !== want.angle || q.href !== want.href) {
      const name = (h) => String(h).split('/').pop()
      return `${name(p.href)} at ${p.angle} degrees is drawn flipped as ${name(q.href)} at ${q.angle}, not ${name(want.href)} at ${want.angle}`
    }
    unmatched.splice(i, 1)
  }
  if (unmatched.length) return 'pieces did not turn with the squares'
  return null
}

describe('a flipped board is the same drawing given a half turn', () => {
  const results = BOARDS.map(({ family, variant }) => {
    try { return checkVariant(family, variant) } catch (err) {
      return `${family}/${variant} threw: ${err.message}`
    }
  })

  it('measures enough boards to mean something', () => {
    expect(results.filter(r => r === 'ok').length).toBeGreaterThanOrEqual(BOARD_FLOOR)
  })

  it('every square keeps its id, every piece its square, and nothing is turned over wholesale', () => {
    expect(results.filter(r => r && r !== 'ok')).toEqual([])
  })
})
