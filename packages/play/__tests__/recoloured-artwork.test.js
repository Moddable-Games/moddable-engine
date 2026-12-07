// Every army of a recoloured piece set is drawn in its own colour, server-side
// too (engine#229).
//
// A set like Chaturaji's or four-player chess's is one base art recoloured per
// owner. The play page recoloured in the browser; renderStateAsSvg drew the
// base art for every army, so a four-player game drawn by the SDK showed four
// white armies and no player could tell their pieces apart.
//
// Measured on every playable variant whose set is recoloured: with the
// artwork recolouredArtwork() returns, every piece is drawn from recoloured
// art, and the board shows as many colours as it has armies.
import '../src/bootstrap-plugins.js'
import '../test-helpers/setup-rules-reader.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createGameForFamily, resolveFromDisk } from '../src/play.js'
import { renderStateAsSvg, recolouredArtwork } from '../src/render-helper.js'

const ROOT = process.cwd()
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'play', 'playability-manifest.json'), 'utf8'))
const GALLERY = JSON.parse(readFileSync(join(ROOT, 'pieces', 'gallery-index.json'), 'utf8'))

// The engine's files read from disk, as a server without network access would.
const ASSET_BASE = 'file://' + ROOT + '/'
const diskFetch = async (url) => ({ text: async () => readFileSync(url.slice('file://'.length), 'utf8') })

const recolouredSet = (resolved) => {
  const set = GALLERY.find(s => s.id === resolved?.pieces?.set)
  return set && set.owners && set.baseSet ? set : null
}

const CASES = MANIFEST.filter(e => e.playable && !e.shape)
  .map(e => ({ ...e, set: recolouredSet(resolveFromDisk(e.family, e.variant)) }))
  .filter(e => e.set)

const images = (svg) => [...svg.matchAll(/<image[^>]*href="([^"]*)"/g)].map(m => m[1])

describe('recoloured piece sets draw each army in its own colour', () => {
  it('finds the four-player and recoloured variants to measure', () => {
    // Four-handed chess, Chaturaji, Djambi and four-player shogi at least.
    expect(CASES.length).toBeGreaterThanOrEqual(4)
  })

  it.each(CASES.map(c => [`${c.family}/${c.variant}`, c]))('%s', async (_, { family, variant, set }) => {
    const game = createGameForFamily(family, { variant, rngSeed: 1 })
    const pieceImages = await recolouredArtwork(family, variant, { gallery: GALLERY, fetch: diskFetch, assetBase: ASSET_BASE })
    expect(pieceImages).not.toBeNull()
    const svg = renderStateAsSvg(family, game.getState(), { variant, gallery: GALLERY, pieceImages })
    const drawn = images(svg)
    expect(drawn.length).toBeGreaterThan(0)
    // Every piece drawn from recoloured art, none from the base set's file.
    expect(drawn.filter(h => !h.startsWith('data:'))).toEqual([])
    // One colour on the board for each seat's army: the base art drawn for
    // every army showed one.
    const fills = Object.values(set.owners).map(o => o.fill)
    const seen = new Set(drawn.map(h => fills.find(f => decodeURIComponent(h).includes(f))).filter(Boolean))
    expect(seen.size).toBe(game.raw.definition.players.names.length)
  })
})
