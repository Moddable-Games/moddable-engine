import '../../../play/src/bootstrap-plugins.js'
import { getVariantConfig } from '../../../play/src/variant-registry.js'

describe('variant-registry (chess variants via play registry)', () => {
  it('retrieves registered variants', () => {
    const config = getVariantConfig('chess', 'horde')
    expect(config).not.toBeNull()
    expect(config.key).toBe('horde')
  })

  it('returns null for unknown variants', () => {
    expect(getVariantConfig('chess', 'nonexistent')).toBeNull()
  })

  describe('hook-based variants', () => {
    // These variants once carried hooks (a win condition, an evaluator, a
    // capture filter). Each is now made entirely of shared rules switched on in
    // its page (engine#88): checks counted to a threshold, a zone, compulsory
    // capture, losing every piece, never giving check, each with the AI's reading of it. So none
    // has a module to put a hook in, and one coming back is a failure here as
    // well as in check-duplication's hook count. Their behaviour is played in
    // check-threshold, zone-win, losing-chess-forced-capture, no-pieces-win
    // rule-evaluate and no-check-rule.
    it('variants made of shared rules have no module of their own', () => {
      for (const key of ['singleCheck', 'threeCheck', 'fiveCheck', 'kingOfTheHill', 'antichess', 'giveaway', 'suicideChess', 'omnicide', 'racingKings', 'checklessChess']) {
        expect(getVariantConfig('chess', key)).toBeNull()
      }
    })
  })
})
