// engine#220. A board may name its own files. Tamerlane's grid is thirteen
// columns wide so its two citadels have cells, and Murray's files a-k are the
// eleven between them; the citadels are x9 (Black's) and y2 (White's). The
// board's letters, the squares it answers to, the move log, move parsing and
// the play page's drawing all have to agree, and each had its own a, b, c.
import './../test-helpers/setup-rules-reader.js'
import '../src/bootstrap-plugins.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { fileNames } from '../../core/index.js'
import { algebraicToIndex, indexToAlgebraic } from '../../topologies/grid/index.js'
import { createGameForFamily, resolveFromDisk } from '../src/play.js'
import { findLegalMove } from '../src/fen.js'
import { findFamilyPlugin } from '../src/find-plugin.js'
import { boardToSetup } from '../src/serialise.js'
import { moveToSAN } from '../../plugins/chess/index.js'
import { resolve as cascadeResolve } from '../../schema/src/cascade-resolver.js'
import { renderFromEngine, attachPieceImages } from '../../render/index.js'

const FILES = 'xabcdefghijky'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

describe('a board that names its own files', () => {
  it('names and reads its squares by them', () => {
    expect(fileNames(FILES).label(0)).toBe('x')
    expect(fileNames(FILES).index('a')).toBe(1)
    expect(fileNames(null).label(0)).toBe('a')
    expect(indexToAlgebraic(8 * 13 + 12, 10, 13, FILES)).toBe('y2')
    expect(algebraicToIndex('x9', 10, 13, FILES)).toBe(1 * 13 + 0)
    expect(algebraicToIndex('m2', 10, 13, FILES)).toBe(-1)
  })

  const game = () => createGameForFamily('chess', { variant: 'tamerlane' })

  it('writes and reads moves in Murray\'s files', () => {
    const g = game()
    expect(g.topology.files).toBe(FILES)
    const move = findLegalMove(g, 'e3e4')
    expect(move).toBeTruthy()
    // e3 is the Firzan's Pawn, column 5 of the thirteen.
    expect(move.from).toBe(7 * 13 + 5)
    expect(g.getState().slice.board[move.from].type).toBe('pawn_fers')
    expect(moveToSAN(move, g.getState().slice.board, g.topology, g.getLegalMoves())).toBe('Pe4')
  })

  it('draws a live board with each piece on the square it is named by', () => {
    const resolved = resolveFromDisk('chess', 'tamerlane')
    const g = game()
    const plugin = findFamilyPlugin(g.raw.registry.getPlugins(), 'chess')
    const setup = boardToSetup(g.getState().slice, resolved.topology || {}, plugin.vocabulary, { players: ['white', 'black'] })
    // The board the page draws: the variant cascaded, and the live position.
    const { resolved: cascaded } = cascadeResolve({ family: { engine: {}, meta: {} }, variant: { engine: { topology: resolved.topology, render: resolved.render }, meta: {} } })
    const board = { ...resolved, render: cascaded.render, setup }
    const gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'pieces/gallery-index.json'), 'utf8'))
    const { images } = attachPieceImages(board, gallery)
    const svg = renderFromEngine(board, { pieceImages: images || {} }) || ''
    const rectSize = Number(/<rect[^>]*width="([\d.]+)"[^>]*data-sq="a2"/.exec(svg)?.[1])
    const rect = (sq) => Number(new RegExp(`<rect x="([\\d.]+)"[^>]*data-sq="${sq}"`).exec(svg)?.[1])
    const drawn = [...svg.matchAll(/<image href="[^"]*\/(wR|bR)\.svg" x="([\d.]+)"/g)].map(m => [m[1], Number(m[2])])
    // The square whose rect an image's left edge falls inside.
    const fileOf = (x) => ['a2', 'b2', 'k2', 'y2'].find(sq => x >= rect(sq) && x < rect(sq) + rectSize)
    // Rooks on a2 and k2 (White), a9 and k9 (Black); the citadels x9 and y2
    // are cells of their own.
    expect(svg).toContain('data-sq="x9"')
    expect(svg).toContain('data-sq="y2"')
    expect(drawn.filter(([s]) => s === 'wR').map(([, x]) => fileOf(x)).sort()).toEqual(['a2', 'k2'])
  })
})
