// A live board is written with brackets round every symbol longer than a
// letter, and the renderer read a bracketed setup as large shogi, keying its
// art by seat prefix and code. Tamerlane's eleven kinds of Pawn (`[PP]`,
// `[dp]`, ...) map to the Pawn through `pieces.fenMap`, and on the play page
// all twenty-two were drawn with the stand-in.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import '../../play/src/bootstrap-plugins.js'
import '../../play/test-helpers/setup-rules-reader.js'
import { createGameForFamily, resolveFromDisk } from '../../play/src/play.js'
import { findFamilyPlugin } from '../../play/src/find-plugin.js'
import { boardToSetup } from '../../play/src/serialise.js'
import { renderFromEngine, attachPieceImages } from '../index.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'pieces/gallery-index.json'), 'utf8'))

it('a bracketed symbol the fenMap names is drawn with the image it maps to', () => {
  const resolved = resolveFromDisk('chess', 'tamerlane')
  const game = createGameForFamily('chess', { variant: 'tamerlane' })
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), 'chess')
  const setup = boardToSetup(game.getState().slice, resolved.topology || {}, plugin.vocabulary, { players: ['white', 'black'] })
  expect(setup).toContain('[PP]')
  const rendered = { ...resolved, setup }
  const { images } = attachPieceImages(rendered, gallery)
  const svg = renderFromEngine(rendered, { pieceImages: images }) || ''
  const drawn = (file) => svg.split(`/${file}"`).length - 1
  expect(drawn('wP.svg')).toBe(11)
  expect(drawn('bP.svg')).toBe(11)
  expect(drawn('wS.svg') + drawn('bS.svg')).toBe(0)
})
