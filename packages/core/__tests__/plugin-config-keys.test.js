import { unknownConfigKeys } from '../index.js'

describe('unknownConfigKeys', () => {
  it("does not report the resolver's own underscore notes, which every play page passes", () => {
    const config = { _variantMeta: {}, _variantFrontmatter: '', _variantBody: '', _declaredSurface: 'x', army: {} }
    expect(unknownConfigKeys(config, ['army'])).toEqual([])
  })

  it('still reports a misspelt key', () => {
    expect(unknownConfigKeys({ armee: {} }, ['army'])).toEqual(['armee'])
  })
})
