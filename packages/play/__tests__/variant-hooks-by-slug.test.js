import '../src/bootstrap-plugins.js'
import { getVariantConfig, getRegisteredFamilies, setVariantSources } from '../src/variant-registry.js'
import * as chessVariants from '../../plugins/chess/index.js'
import * as goVariants from '../../plugins/go/index.js'

// The play page names a variant by its slug - the file name, and what its
// menu and URLs carry - and has no rule files to read a key from. Every test
// that built a variant ran in Node, where the registry could read the file, so
// none saw that a slug differing from its key (fog-of-war / fogOfWar) found no
// hooks in the browser: Fog of War played without fog, King of the Hill
// without the hill, Duck Chess without the duck, and 26 more as plain chess.
//
// No sources are set here, which is the browser's position.

const hooked = [
  ...Object.values(chessVariants).filter(v => v && typeof v === 'object' && v.key).map(v => ['chess', v]),
  ...Object.values(goVariants).filter(v => v && typeof v === 'object' && v.key).map(v => ['go', v]),
]

beforeAll(() => setVariantSources(null, null))

describe('variant hooks are found by the slug the page asks for', () => {
  it('the families are registered and there are hooks to check', () => {
    expect(getRegisteredFamilies()).toContain('chess')
    // A floor against the list collapsing to nothing, not a target: modules
    // shrink as their rules move into the shared registry.
    expect(hooked.filter(([, v]) => v.slug && v.slug !== v.key).length).toBeGreaterThan(10)
  })

  it.each(hooked.filter(([, v]) => v.slug).map(([f, v]) => [f, v.slug, v]))('%s/%s', (family, slug, hooks) => {
    const found = getVariantConfig(family, slug)
    expect(found?.key).toBe(hooks.key)
  })
})
