import { readFileSync } from 'fs'
import { join } from 'path'
import { depictionMismatches, buildPieceImages } from '../src/render-engine.js'

// engine#180. Gygax Chess's Dragon is `R`, and in a chess set `R` is a Rook.
// The letter resolved to a real image, so nothing fell back and the stand-in
// check saw nothing: all fifteen pieces were drawn as other pieces while every
// guard passed. A set now says what each image shows, and a piece drawn with
// an image of a different piece is reported.

const gallery = JSON.parse(readFileSync(join(process.cwd(), 'pieces', 'gallery-index.json'), 'utf8'))

function mismatches(set, vocabulary, fenMap, drawnAs) {
  const resolved = { pieces: { set, ...(fenMap ? { fenMap } : {}), ...(drawnAs ? { drawnAs } : {}) }, vocabulary }
  const { images } = buildPieceImages(set, gallery, fenMap || null, false)
  return depictionMismatches(resolved, gallery, images)
}

const GYGAX = {
  dragon: { symbols: { 0: 'R', 1: 'r' } },
  basilisk: { symbols: { 0: 'B', 1: 'b' } },
  paladin: { symbols: { 0: 'P', 1: 'p' } },
  king: { symbols: { 0: 'K', 1: 'k' } },
}

describe('a piece drawn with an image of another piece', () => {
  test('Gygax Chess on a chess set draws its Dragon as a Rook, and is reported', () => {
    const found = mismatches('mce-chess', GYGAX)
    expect(found).toEqual(expect.arrayContaining([
      expect.stringContaining('(rook)'),
      expect.stringContaining('(bishop)'),
      expect.stringContaining('(pawn)'),
    ]))
    // The King is a king in both, so it is not a mismatch.
    expect(found.some(m => m.includes('(king)'))).toBe(false)
  })

  test('on its own sets, every piece is itself', () => {
    expect(mismatches('ryley-gygax-gold-scarlet', GYGAX)).toEqual([])
    expect(mismatches('ryley-gygax', GYGAX)).toEqual([])
  })

  test('ordinary chess on a chess set is clean', () => {
    const chess = { rook: { symbols: { 0: 'R', 1: 'r' } }, bishop: { symbols: { 0: 'B', 1: 'b' } } }
    expect(mismatches('mce-chess', chess)).toEqual([])
  })

  test('a letter a fenMap points elsewhere shows what that image shows', () => {
    // Chak's Q is the Quetzal, drawn from its own image, not the Queen's.
    const quetzal = { quetzal: { symbols: { 0: 'Q', 1: 'q' } } }
    expect(mismatches('mce-chess', quetzal, { Q: 'wQuetzal', q: 'bQuetzal' })).toEqual([])
    // A letter pointed at the Queen's image still draws a Queen.
    const amazon = { amazon: { symbols: { 0: 'X', 1: 'x' } } }
    expect(mismatches('mce-chess', amazon, { X: 'wQ', x: 'bQ' })).toEqual(expect.arrayContaining([expect.stringContaining('(queen)')]))
  })

  test('a type drawn as another piece on purpose says so with drawnAs', () => {
    // Byzantine Chess's pawn_down is a Pawn going the other way round.
    const ring = { pawn_down: { symbols: { 0: 'O', 1: 'o' } } }
    const fenMap = { O: 'wP', o: 'bP' }
    expect(mismatches('mce-chess', ring, fenMap).length).toBeGreaterThan(0)
    expect(mismatches('mce-chess', ring, fenMap, { pawn_down: 'pawn' })).toEqual([])
    // It names one piece: drawn as a Queen it is still reported.
    expect(mismatches('mce-chess', ring, { O: 'wQ', o: 'bQ' }, { pawn_down: 'pawn' }).length).toBeGreaterThan(0)
  })

  test('a set that says nothing about its images is not guessed at', () => {
    expect(mismatches('kadagaden-xiangqi-wood', GYGAX)).toEqual([])
  })

  test('both Gygax sets say what all fifteen pieces show', () => {
    for (const id of ['ryley-gygax', 'ryley-gygax-gold-scarlet']) {
      const set = gallery.find(s => s.id === id)
      expect(Object.keys(set.depicts)).toHaveLength(15)
    }
  })
})
