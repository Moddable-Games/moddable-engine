import { readFileSync } from 'fs'
import { join } from 'path'
import { depictionMismatches, buildPieceImages, attachPieceImages } from '../src/render-engine.js'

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

// engine#257. A letter means different pieces in different games: in a chess
// set `C` is Capablanca's Chancellor (rook and knight), and Grand Chess writes
// its Cardinal (bishop and knight) as `C`. The board followed the letter, so
// the Cardinal was drawn as a Chancellor and the Marshal (`M`) as an Amazon.
describe('a piece is drawn with the image the set says shows it', () => {
  const GRAND = {
    marshal: { symbols: { 0: 'M', 1: 'm' } },
    cardinal: { symbols: { 0: 'C', 1: 'c' } },
    queen: { symbols: { 0: 'Q', 1: 'q' } },
  }
  const images = (vocabulary, set = 'mce-chess') => attachPieceImages({ pieces: { set }, vocabulary }, gallery).images
  const file = (path) => path.split('/').pop()

  test('Grand Chess: the Cardinal draws as the bishop-knight, the Marshal as the rook-knight', () => {
    const drawn = images(GRAND)
    expect(file(drawn.C)).toBe('wA.svg')
    expect(file(drawn.c)).toBe('bA.svg')
    expect(file(drawn.M)).toBe('wC.svg')
    expect(file(drawn.m)).toBe('bC.svg')
    expect(file(drawn.Q)).toBe('wQ.svg')
  })

  test('and nothing on the board is reported as another piece', () => {
    expect(depictionMismatches({ pieces: { set: 'mce-chess' }, vocabulary: GRAND }, gallery, images(GRAND))).toEqual([])
  })

  test('Capablanca, whose letters already match, is unchanged', () => {
    const capablanca = { archbishop: { symbols: { 0: 'A', 1: 'a' } }, chancellor: { symbols: { 0: 'C', 1: 'c' } } }
    const drawn = images(capablanca)
    expect(file(drawn.A)).toBe('wA.svg')
    expect(file(drawn.C)).toBe('wC.svg')
  })

  test('a piece the set names nowhere keeps its letter, and is still reported', () => {
    const camel = { camel: { symbols: { 0: 'C', 1: 'c' } } }
    expect(file(images(camel).C)).toBe('wC.svg')
    expect(mismatches('mce-chess', camel)).toEqual(expect.arrayContaining([expect.stringContaining('(chancellor)')]))
  })

  test('a fenMap the variant gives still wins', () => {
    const drawn = attachPieceImages({ pieces: { set: 'mce-chess', fenMap: { C: 'wC', c: 'bC' } }, vocabulary: GRAND }, gallery).images
    expect(file(drawn.C)).toBe('wC.svg')
  })
})

// engine#259: the fairy set says what its added images show, so a camel or a
// kheshig finds its own picture by name, and a variant's fenMap settles only
// the letters it names.
describe('fairy pieces find the image that shows them', () => {
  const images = (pieces, vocabulary) => attachPieceImages({ pieces, vocabulary }, gallery).images
  const file = (path) => path.split('/').pop()
  const METAMACHY = {
    eagle: { symbols: { 0: 'A', 1: 'a' } },
    camel: { symbols: { 0: 'M', 1: 'm' } },
    cannon: { symbols: { 0: 'C', 1: 'c' } },
  }

  test('a Camel and an Eagle are drawn as themselves, not as the Amazon and Archbishop their letters key', () => {
    const drawn = images({ set: 'mce-fairy-complete' }, METAMACHY)
    expect(file(drawn.M)).toBe('White_chess_camel.svg')
    expect(file(drawn.a)).toBe('eagle.svg')
    expect(file(drawn.C)).toBe('wCannon.svg')
    expect(depictionMismatches({ pieces: { set: 'mce-fairy-complete' }, vocabulary: METAMACHY }, gallery, drawn)).toEqual([])
  })

  test('a fenMap for one letter leaves the others where the set sends them', () => {
    const drawn = images({ set: 'mce-fairy-complete', fenMap: { A: 'wKnightArcher', a: 'bKnightArcher' } }, METAMACHY)
    expect(file(drawn.A)).toBe('wKnightArcher.svg')
    // Without the set's word under the fenMap, the Cannon fell back to its
    // letter's image, the Chancellor.
    expect(file(drawn.C)).toBe('wCannon.svg')
    expect(file(drawn.m)).toBe('Black_chess_camel.svg')
  })
})
