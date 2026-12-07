/**
 * Headless DOM tests for game-play surface features.
 * Each test asserts observable requirements through the same construction
 * path the application uses (createGameController + renderFromEngine).
 */
import fs from 'fs'
import path from 'path'
import { createGameController } from '../../packages/play/src/game-controller.js'
import { createChessPlugin } from '../../packages/plugins/chess/index.js'
import { createGameFromDefinition } from '../../packages/game/index.js'
import { createGridTopology } from '../../packages/topologies/grid/index.js'
import { renderFromEngine, attachPieceImages, fenToPosition } from '../../packages/render/src/render-engine.js'
import { createCellAddressing } from '../play-cells.js'
import { CAPTURE_BURST_THEME, ANIM_THEME, BOARD_THEMES, PIECE_STYLES } from '../play-shared.js'

const GALLERY_PATH = path.resolve(process.cwd(), 'pieces/gallery-index.json')
const gallery = fs.existsSync(GALLERY_PATH)
  ? JSON.parse(fs.readFileSync(GALLERY_PATH, 'utf8'))
  : null

function createChessGame(pluginConfig = {}) {
  return createGameFromDefinition(
    {
      topology: { type: 'grid', rows: 8, cols: 8 },
      players: { names: ['white', 'black'], count: 2 },
      plugins: { chess: pluginConfig },
      render: { alternating: true },
    },
    {
      topologies: { grid: (config) => createGridTopology(config) },
      pluginFactories: { chess: (cfg, ctx) => createChessPlugin(cfg, ctx) },
    }
  )
}

describe('AI scheduling', () => {
  it('produces a move when AI is the first player to act', (done) => {
    const game = createChessGame()
    const ctrl = createGameController(game, {
      players: { white: 'ai', black: 'human' },
      onMove: (move, player) => {
        expect(player).toBe('white')
        expect(move.from).toBeGreaterThanOrEqual(0)
        expect(move.to).toBeGreaterThanOrEqual(0)
        expect(ctrl.currentPlayer()).toBe('black')
        done()
      },
    })
    expect(ctrl.getState().aiThinking).toBe(true)
  })

  it('AI moves immediately after human move when AI is player 2', (done) => {
    const game = createChessGame()
    let humanMoved = false
    const ctrl = createGameController(game, {
      players: { white: 'human', black: 'ai' },
      onMove: (move, player) => {
        if (player === 'white') {
          humanMoved = true
        } else if (player === 'black') {
          expect(humanMoved).toBe(true)
          expect(ctrl.currentPlayer()).toBe('white')
          done()
        }
      },
    })
    ctrl.handleClick(52)
    ctrl.handleClick(36)
  })
})

describe('flip: the board is drawn turned round, true to its own ids (engine#228)', () => {
  const resolved = {
    topology: { type: 'grid', rows: 8, cols: 8 },
    render: { cellColor: 'checkered', interactive: true, labels: { show: true } },
    setup: '8/8/8/8/8/8/8/R7',
    pieces: { set: 'chessnut' },
  }
  const rectOf = (svg, id) => {
    const m = svg.match(new RegExp(`<rect[^>]*data-sq="${id}"[^>]*>`))
    const num = (k) => Number(m[0].match(new RegExp(` ${k}="([^"]*)"`))[1])
    return { x: num('x'), y: num('y'), width: num('width'), height: num('height') }
  }

  it('the addressing does not depend on which way up the board is drawn', () => {
    const cells = createCellAddressing({ rows: 8, cols: 8, idStyle: 'algebraic' })
    expect(cells.toId(0)).toBe('a8')
    expect(cells.toId(63)).toBe('h1')
    expect(cells.setFlipped).toBeUndefined()
  })

  it('a1 is drawn top right and h8 bottom left, each under its own id', () => {
    const svg = renderFromEngine(resolved, { flipped: true })
    const a1 = rectOf(svg, 'a1')
    const h8 = rectOf(svg, 'h8')
    expect(a1.x).toBeGreaterThan(h8.x)
    expect(a1.y).toBeLessThan(h8.y)
    expect(rectOf(svg, 'a1')).toEqual(rectOf(renderFromEngine(resolved), 'h8'))
  })

  it('the piece on a1 stands inside the square that says it is a1, upright', () => {
    if (!gallery) return
    const pieceImages = attachPieceImages(resolved, gallery).images || {}
    const svg = renderFromEngine(resolved, { pieceImages, flipped: true })
    const image = svg.match(/<image[^>]*href="[^"]*wR[^"]*"[^>]*>/)[0]
    const num = (k) => Number(image.match(new RegExp(` ${k}="([^"]*)"`))[1])
    const cx = num('x') + num('width') / 2
    const cy = num('y') + num('height') / 2
    const a1 = rectOf(svg, 'a1')
    expect(cx).toBeGreaterThan(a1.x)
    expect(cx).toBeLessThan(a1.x + a1.width)
    expect(cy).toBeGreaterThan(a1.y)
    expect(cy).toBeLessThan(a1.y + a1.height)
    expect(image).not.toMatch(/rotate/)
  })

  it('a highlight on a1 lands on a1', () => {
    const svg = renderFromEngine(resolved, { flipped: true, highlights: ['a1'] })
    const mark = svg.match(/<rect[^>]*class="highlight"[^>]*>/)[0]
    const num = (k) => Number(mark.match(new RegExp(` ${k}="([^"]*)"`))[1])
    const a1 = rectOf(svg, 'a1')
    expect({ x: num('x'), y: num('y') }).toEqual({ x: a1.x, y: a1.y })
  })

  it('a wall drawn along the squares turns about the same centre as the squares', () => {
    const walled = { ...resolved, render: { ...resolved.render, overlays: [{ corners: [[0, 0], [0, 2]] }] } }
    const svg = renderFromEngine(walled, { flipped: true })
    const turn = svg.match(/<g transform="rotate\(180 ([\d.]+) ([\d.]+)\)">\s*<path/)
    expect(turn).not.toBeNull()
    const a1 = rectOf(svg, 'a1')
    const h8 = rectOf(svg, 'h8')
    expect(Number(turn[1])).toBeCloseTo((a1.x + h8.x + a1.width) / 2)
    expect(Number(turn[2])).toBeCloseTo((a1.y + h8.y + a1.height) / 2)
  })

  it('files read h to a along the bottom and ranks 1 to 8 down the side, the right way up', () => {
    const svg = renderFromEngine(resolved, { flipped: true })
    const labels = [...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(m => ({
      text: m[2], x: Number(m[1].match(/ x="([^"]*)"/)[1]), y: Number(m[1].match(/ y="([^"]*)"/)[1]), attrs: m[1],
    }))
    const files = labels.filter(l => /^[a-h]$/.test(l.text)).sort((p, q) => p.x - q.x).map(l => l.text)
    const ranks = labels.filter(l => /^[1-8]$/.test(l.text)).sort((p, q) => p.y - q.y).map(l => l.text)
    expect(files).toEqual(['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'])
    expect(ranks).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(new Set(labels.filter(l => /^[a-h]$/.test(l.text)).map(l => l.y)).size).toBe(1)
    for (const l of labels) expect(l.attrs).not.toMatch(/rotate/)
  })
})

describe('board theme', () => {
  it('theme light/dark colours appear in rendered cell fills', () => {
    const resolved = {
      topology: { type: 'grid', rows: 8, cols: 8 },
      surface: { colors: { 'cell-light': '#ff0000', 'cell-dark': '#00ff00' } },
      render: { cellColor: 'checkered' },
      setup: '8/8/8/8/8/8/8/8',
      pieces: {},
    }
    const svg = renderFromEngine(resolved, {})
    expect(svg).toContain('#ff0000')
    expect(svg).toContain('#00ff00')
  })

  it('ops-based boards use the ops light/dark values for cell fills', () => {
    const resolved = {
      topology: { type: 'grid', rows: 8, cols: 8 },
      surface: { colors: {} },
      render: { ops: [{ op: 'cells', pattern: 'checkered', light: '#aabbcc', dark: '#112233', interactive: true }] },
      setup: '8/8/8/8/8/8/8/8',
      pieces: {},
    }
    const svg = renderFromEngine(resolved, {})
    expect(svg).toContain('#aabbcc')
    expect(svg).toContain('#112233')
  })

  it('changing ops light/dark produces different cell fills (theme switch)', () => {
    const makeResolved = (light, dark) => ({
      topology: { type: 'grid', rows: 8, cols: 8 },
      surface: { colors: {} },
      render: { ops: [{ op: 'cells', pattern: 'checkered', light, dark, interactive: true }] },
      setup: '8/8/8/8/8/8/8/8',
      pieces: {},
    })
    const classicSvg = renderFromEngine(makeResolved('#f0d9b5', '#b58863'), {})
    const neonSvg = renderFromEngine(makeResolved('#1a1a2e', '#0f0f1a'), {})
    expect(classicSvg).toContain('#f0d9b5')
    expect(neonSvg).toContain('#1a1a2e')
    expect(neonSvg).not.toContain('#f0d9b5')
  })

  it('BOARD_THEMES defines light and dark for every theme', () => {
    const themes = Object.entries(BOARD_THEMES)
    expect(themes.length).toBeGreaterThan(3)
    for (const [key, theme] of themes) {
      expect(theme.light).toBeTruthy()
      expect(theme.dark).toBeTruthy()
      expect(theme.label).toBeTruthy()
    }
  })
})

describe('piece set picker', () => {
  const describeWithGallery = gallery ? describe : describe.skip

  describeWithGallery('variant-aware filtering', () => {
    it('gallery entries use name field', () => {
      expect(gallery.length).toBeGreaterThan(1)
      const valid = gallery.filter(s => s.id && (s.name || s.label))
      expect(valid.length).toBeGreaterThan(10)
    })

    it('standard chess filters to sets with all 6 piece types per side', () => {
      const needed = new Set(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'])
      const compatible = gallery.filter(s => {
        if (!s.id || !s.pieces) return false
        for (const key of needed) {
          if (!s.pieces[key]) return false
        }
        return true
      })
      expect(compatible.length).toBeGreaterThan(5)
      expect(compatible.length).toBeLessThan(gallery.length)
    })

    it('a set lacking fairy pieces is excluded for capablanca', () => {
      const needed = new Set(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'wA', 'wC', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP', 'bA', 'bC'])
      const compatible = gallery.filter(s => {
        if (!s.id || !s.pieces) return false
        for (const key of needed) {
          if (!s.pieces[key]) return false
        }
        return true
      })
      const standardOnly = gallery.filter(s => s.id && s.pieces && s.pieces['wK'] && !s.pieces['wA'])
      expect(standardOnly.length).toBeGreaterThan(0)
      for (const s of standardOnly) {
        expect(compatible.find(c => c.id === s.id)).toBeUndefined()
      }
    })
  })
})

describe('piece recolouring', () => {
  it('render produces pieces without circle elements when no surface override', () => {
    if (!gallery) return
    const resolved = {
      topology: { type: 'grid', rows: 8, cols: 8 },
      render: { cellColor: 'checkered' },
      setup: 'K7/8/8/8/8/8/8/8',
      pieces: { set: 'chessnut' },
    }
    const pieceResult = attachPieceImages(resolved, gallery)
    const svg = renderFromEngine(resolved, {
      pieceImages: pieceResult.images || {},
      pieceSurfaceMap: {},
      pieceSurface: null,
    })
    const pieceGroup = svg.match(/<g pointer-events="none">([\s\S]*?)<\/g>/)
    expect(pieceGroup).not.toBeNull()
    expect(pieceGroup[1]).toContain('<image')
    expect(pieceGroup[1]).not.toContain('<circle')
  })

  it('PIECE_STYLES provides fill, stroke, and detail for each non-auto style', () => {
    const styles = Object.entries(PIECE_STYLES).filter(([k]) => k !== 'auto')
    expect(styles.length).toBeGreaterThan(3)
    for (const [key, style] of styles) {
      expect(style.light.fill).toBeTruthy()
      expect(style.light.stroke).toBeTruthy()
      expect(style.dark.fill).toBeTruthy()
      expect(style.dark.stroke).toBeTruthy()
      expect(style.dark.detail).toBeTruthy()
    }
  })
})

describe('capture burst', () => {
  it('theme defines particles, duration, and colours for burst rendering', () => {
    expect(CAPTURE_BURST_THEME.particles).toBeGreaterThan(0)
    expect(CAPTURE_BURST_THEME.duration).toBeGreaterThan(0)
    expect(CAPTURE_BURST_THEME.colors.length).toBeGreaterThan(0)
    expect(CAPTURE_BURST_THEME.radius).toBeGreaterThan(0)
    expect(CAPTURE_BURST_THEME.spread).toBeGreaterThan(0)
  })
})

describe('animation', () => {
  it('onAnimateMove fires with from/to coordinates after a legal move', (done) => {
    const game = createChessGame()
    const ctrl = createGameController(game, {
      players: { white: 'human', black: 'human' },
      onAnimateMove: (move, state, callback) => {
        expect(move.from).toBe(52)
        expect(move.to).toBe(36)
        expect(typeof callback).toBe('function')
        callback()
        done()
      },
    })
    ctrl.handleClick(52)
    ctrl.handleClick(36)
  })

  it('ANIM_THEME defines named speeds with ms durations and multiple styles', () => {
    expect(Object.keys(ANIM_THEME.speeds).length).toBeGreaterThan(2)
    expect(ANIM_THEME.speeds.normal).toBeGreaterThan(ANIM_THEME.speeds.fast)
    expect(ANIM_THEME.styles).toContain('slide')
    expect(ANIM_THEME.styles).toContain('arc')
    expect(ANIM_THEME.styles.length).toBeGreaterThan(2)
  })
})

