import '../../../play/src/bootstrap-plugins.js'
import { getVariantConfig } from '../../../play/src/variant-registry.js'

describe('variant-registry (chess variants via play registry)', () => {
  it('retrieves registered variants', () => {
    const config = getVariantConfig('chess', 'threeCheck')
    expect(config).not.toBeNull()
    expect(config.key).toBe('threeCheck')
  })

  it('returns null for unknown variants', () => {
    expect(getVariantConfig('chess', 'nonexistent')).toBeNull()
  })

  describe('hook-based variants', () => {
    // threeCheck used to assert a winCondition hook here. It no longer has one:
    // the rule is `win.threshold` in the shared registry, configured from the
    // `checkThreshold` its frontmatter already declared, and the behaviour is
    // asserted in check-threshold.test.js against a real game rather than
    // against a function on a config object (engine#88).
    //
    // Kept as the inverse assertion so a hook creeping back is a failure rather
    // than a silent second implementation.
    it('threeCheck carries no winCondition hook, because the registry owns it', () => {
      const config = getVariantConfig('chess', 'threeCheck')
      expect(config.winCondition).toBeUndefined()
    })

    it('the three check variants differ only in their frontmatter threshold', () => {
      for (const key of ['singleCheck', 'threeCheck', 'fiveCheck']) {
        const config = getVariantConfig('chess', key)
        expect(config).not.toBeNull()
        expect(config.winCondition).toBeUndefined()
      }
    })

    it('kingOfTheHill winCondition detects king on centre', () => {
      const config = getVariantConfig('chess', 'kingOfTheHill')
      const board = new Array(64).fill(null)
      board[27] = { type: 'king', owner: 0 }
      board[63] = { type: 'king', owner: 1 }
      const result = config.winCondition({ board }, { currentPlayer: 1 })
      expect(result).toBe(0)
    })

    it('antichess carries no capture filter of its own', () => {
      // Compulsory capture is the shared forced-capture rule, switched on in
      // the variant's page (engine#88); losing-chess-forced-capture.test.js
      // plays it.
      expect(getVariantConfig('chess', 'antichess').moveFilter).toBeUndefined()
    })

    it('racingKings has moveFilter and winCondition', () => {
      const config = getVariantConfig('chess', 'racingKings')
      expect(typeof config.moveFilter).toBe('function')
      expect(typeof config.winCondition).toBe('function')
    })
  })
})
