// Every seat sees the board from its own side (engine#230).
//
// A room seats each player on their own device. Drawn from the first seat's
// side, the board showed three of four players their own army across the
// table or off to one side. Each variant with more than two seats declares its
// seats' turns as `render.seatTurns`, and seatTurn() reads them.
//
// Measured where the armies can be told apart (each in its own colour): drawn
// with each seat's turn, that seat's army is below the middle of the board,
// and in the same place for every seat, as each player sees their own.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily, resolveFromDisk } from '../src/play.js'
import { renderStateAsSvg, recolouredArtwork, seatTurn } from '../src/render-helper.js'

const ROOT = process.cwd()
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'play', 'playability-manifest.json'), 'utf8'))
const GALLERY = JSON.parse(readFileSync(join(ROOT, 'pieces', 'gallery-index.json'), 'utf8'))
const CONTENT = JSON.parse(readFileSync(join(ROOT, 'data', 'landlords-game-boards.json'), 'utf8'))
const ASSET_BASE = 'file://' + ROOT + '/'
const diskFetch = async (url) => ({ text: async () => readFileSync(url.slice('file://'.length), 'utf8') })

const CASES = MANIFEST.filter(e => e.playable && !e.shape).map(e => {
  const resolved = resolveFromDisk(e.family, e.variant)
  return { ...e, resolved, seats: resolved.players || [] }
}).filter(e => e.seats.length > 2 || e.resolved.render?.seatTurns)

const num = (tag, name) => Number((tag.match(new RegExp(` ${name}="([^"]*)"`)) || [])[1])

// The middle of the board: the middle of its cells as drawn.
function boardCentre(svg) {
  const at = [...svg.matchAll(/<(rect|circle|polygon)[^>]*data-sq="[^"]*"[^>]*>/g)].map(m => {
    const tag = m[0]
    if (m[1] === 'rect') return [num(tag, 'x') + num(tag, 'width') / 2, num(tag, 'y') + num(tag, 'height') / 2]
    if (m[1] === 'circle') return [num(tag, 'cx'), num(tag, 'cy')]
    const pts = tag.match(/points="([^"]*)"/)[1].trim().split(/\s+/).map(p => p.split(',').map(Number))
    return [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length]
  })
  const xs = at.map(p => p[0])
  const ys = at.map(p => p[1])
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

// A seat's army, told by its colour: a recoloured set's fill for that seat,
// or artwork named for it (`red-circle`).
function armyCentre(svg, seat, set) {
  const fill = set?.owners?.[seat]?.fill
  const mine = [...svg.matchAll(/<image[^>]*>/g)].map(m => m[0]).filter(tag => {
    const href = decodeURIComponent((tag.match(/ href="([^"]*)"/) || [])[1] || '')
    return (fill && href.includes(fill)) || href.split('/').pop().startsWith(`${seat}-`)
  })
  if (!mine.length) return null
  const pts = mine.map(tag => [num(tag, 'x') + num(tag, 'width') / 2, num(tag, 'y') + num(tag, 'height') / 2])
  return { x: pts.reduce((t, p) => t + p[0], 0) / pts.length, y: pts.reduce((t, p) => t + p[1], 0) / pts.length }
}

// A drawing of several boards turns each in its own frame.
function boardPairs(a, b) {
  const split = (svg) => { const parts = svg.split(/<g transform="translate\([^)]*\)" data-layer="\d+">/); return parts.length > 1 ? parts.slice(1) : [svg] }
  const as = split(a)
  const bs = split(b)
  return as.map((part, i) => [part, bs[i]])
}

// Each square's centre by id.
function squares(svg) {
  const out = new Map()
  for (const m of svg.matchAll(/<(rect|circle|polygon)[^>]*data-sq="([^"]+)"[^>]*>/g)) {
    const tag = m[0]
    if (out.has(m[2]) || /class="highlight"/.test(tag)) continue
    if (m[1] === 'rect') out.set(m[2], [num(tag, 'x') + num(tag, 'width') / 2, num(tag, 'y') + num(tag, 'height') / 2])
    else if (m[1] === 'circle') out.set(m[2], [num(tag, 'cx'), num(tag, 'cy')])
    else {
      const pts = tag.match(/points="([^"]*)"/)[1].trim().split(/\s+/).map(p => p.split(',').map(Number))
      out.set(m[2], [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length])
    }
  }
  return out
}

// Every square where a turn by `turn` puts it, under its own id. The centre of
// the turn is the board's own business, so it is solved from the first square
// (q = c + R(p - c)) and every other square must agree with it.
function turnedWrongly(up, turned, turn) {
  const a = turn * 2 * Math.PI
  const [cos, sin] = [Math.cos(a), Math.sin(a)]
  const [id, p] = up.entries().next().value
  const q = turned.get(id)
  if (!q) return `square ${id} missing`
  const r = [q[0] - (cos * p[0] - sin * p[1]), q[1] - (sin * p[0] + cos * p[1])]
  const det = 2 - 2 * cos
  const c = [((1 - cos) * r[0] - sin * r[1]) / det, (sin * r[0] + (1 - cos) * r[1]) / det]
  const wrong = []
  for (const [key, [x, y]] of up) {
    const want = [c[0] + cos * (x - c[0]) - sin * (y - c[1]), c[1] + sin * (x - c[0]) + cos * (y - c[1])]
    const got = turned.get(key)
    if (!got || Math.abs(got[0] - want[0]) > 0.01 || Math.abs(got[1] - want[1]) > 0.01) wrong.push(key)
  }
  return wrong.length ? `squares not turned with their ids: ${wrong.slice(0, 4).join(', ')}` : null
}

// The angles pieces are drawn at: a piece's own turn or the group's round it.
function pieceAngles(svg) {
  return [...svg.matchAll(/(?:<g transform="rotate\((-?[\d.]+)[^"]*"[^>]*>)?<image([^>]*)>/g)].map(m => {
    const own = m[2].match(/ transform="rotate\((-?[\d.]+)/)
    return ((Number(m[1] || 0) + Number(own ? own[1] : 0)) % 360 + 360) % 360
  }).sort((x, y) => x - y)
}

describe('each seat sees the board from its own side', () => {
  it('finds the boards of three or more seats', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(15)
  })

  it.each(CASES.map(c => [`${c.family}/${c.variant}`, c]))('%s', async (_, { family, variant, resolved, seats }) => {
    // One turn per seat, declared.
    expect(resolved.render?.seatTurns).toHaveLength(seats.length)
    const game = createGameForFamily(family, { variant, rngSeed: 1 })
    const set = GALLERY.find(s => s.id === resolved.pieces?.set)
    const pieceImages = await recolouredArtwork(family, variant, { gallery: GALLERY, fetch: diskFetch, assetBase: ASSET_BASE })
    const views = seats.map((seat, i) => renderStateAsSvg(family, game.getState(), {
      variant, gallery: GALLERY, content: CONTENT, pieceImages, turn: seatTurn(family, variant, i),
    }))
    // Each view is the board turned: squares where the turn puts them, and
    // pieces at the angles they were drawn at, unless they point at their
    // owner, when they turn with the board.
    const up = views[0]
    const upTurn = seatTurn(family, variant, 0)
    const base = upTurn ? renderStateAsSvg(family, game.getState(), { variant, gallery: GALLERY, content: CONTENT, pieceImages }) : up
    for (const [i, svg] of views.entries()) {
      const turn = seatTurn(family, variant, i)
      if (!turn || !svg.includes('data-sq')) continue
      for (const [k, [bu, tu]] of boardPairs(base, svg).entries()) {
        const wrong = turnedWrongly(squares(bu), squares(tu), turn)
        expect([seats[i], k, wrong]).toEqual([seats[i], k, null])
      }
      if (!resolved.pieces?.directional) expect([seats[i], pieceAngles(svg)]).toEqual([seats[i], pieceAngles(base)])
    }
    const armies = views.map((svg, i) => {
      const army = armyCentre(svg, seats[i], set)
      return army && { army, centre: boardCentre(svg) }
    })
    if (armies.some(a => !a)) return
    for (const [i, { army, centre }] of armies.entries()) {
      // Below the middle of the board, as the seat sees it.
      expect([seats[i], army.y > centre.y]).toEqual([seats[i], true])
      // Where the first seat sees its own.
      const first = armies[0].army
      // (Rounded to the nearest unit; `+ 0` turns a rounded -0 into 0.)
      expect([seats[i], Math.round(army.x - first.x) + 0, Math.round(army.y - first.y) + 0]).toEqual([seats[i], 0, 0])
    }
  })
})
