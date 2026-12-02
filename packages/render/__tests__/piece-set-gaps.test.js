import '../../play/test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { pieceSetGaps } from '../src/render-engine.js'
import { resolveFromDisk } from '../../play/src/play.js'

// engine#212. The Pieces menu worked out which sets suit a variant from the
// letters in its setup, and a set asked for in the URL was never checked at
// all, so Congo, Jieqi, Chu and Wa drew blanks or one image over and over.
// pieceSetGaps asks the draw path's own question of every symbol on the board.

const gallery = JSON.parse(readFileSync(join(process.cwd(), 'pieces', 'gallery-index.json'), 'utf8'))

// The board as the play page hands it to the renderer.
function asDrawn(family, variant) {
  const resolved = resolveFromDisk(family, variant)
  const fenMap = resolved.plugins?.[family]?.render?.fenMap
  return fenMap ? { ...resolved, pieces: { ...resolved.pieces, fenMap } } : resolved
}

describe('pieceSetGaps (engine#212)', () => {
  it.each([
    ['chess', 'congo', 'kadagaden-1kbyte-gambit'],
    ['xiangqi', 'jieqi', 'kaneo'],
    ['shogi', 'chu-shogi', 'kahu-shogi-kanji-red-wood'],
    ['shogi', 'wa-shogi', 'kahu-shogi-kanji-3d'],
  ])('finds what %s/%s cannot be drawn with from %s', (family, variant, set) => {
    expect(pieceSetGaps(asDrawn(family, variant), set, gallery).length).toBeGreaterThan(0)
  })

  it.each([
    ['chess', 'standard'], ['chess', 'congo'], ['xiangqi', 'jieqi'], ['shogi', 'chu-shogi'],
    ['shogi', 'wa-shogi'], ['shogi', 'standard'], ['xiangqi', 'standard'], ['draughts', 'international'],
  ])('finds nothing wrong with the set %s/%s names', (family, variant) => {
    const board = asDrawn(family, variant)
    expect(pieceSetGaps(board, board.pieces.set, gallery)).toEqual([])
  })

  it('does not take a stone set for a board of many different pieces', () => {
    expect(pieceSetGaps(asDrawn('shogi', 'chu-shogi'), 'playstrategy-go-classic', gallery))
      .toEqual(expect.arrayContaining([expect.stringMatching(/drawn with the image of/)]))
  })

  // Sittuyin starts with pawns only; the rest are placed during the opening.
  it('counts the pieces a variant places, not only those it starts with', () => {
    const board = asDrawn('chess', 'sittuyin')
    const pawnsOnly = { id: 'pawns-only', pieces: { wP: 'wP.svg', bP: 'bP.svg', wK: 'wK.svg', bK: 'bK.svg' } }
    expect(pieceSetGaps(board, 'pawns-only', [...gallery, pawnsOnly]).length).toBeGreaterThan(0)
  })

  // Go starts empty; what it will draw is in its vocabulary.
  it('checks an empty board against what will be played on it', () => {
    const board = asDrawn('go', 'standard')
    expect(pieceSetGaps(board, board.pieces.set, gallery)).toEqual([])
    expect(pieceSetGaps(board, 'lichess-cburnett', gallery).length).toBeGreaterThan(0)
    expect(pieceSetGaps(board, 'kahu-shogi-kanji-brown', gallery).length).toBeGreaterThan(0)
  })

  it('names a set the gallery does not have', () => {
    expect(pieceSetGaps(asDrawn('chess', 'standard'), 'no-such-set', gallery)).toEqual(["set 'no-such-set' is not in the gallery"])
  })
})
