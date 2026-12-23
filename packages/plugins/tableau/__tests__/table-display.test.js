import { readFileSync } from 'fs'
import { createGameForFamily } from '../../../play/index.js'
import { findFamilyPlugin } from '../../../play/src/find-plugin.js'
import '../../../play/src/bootstrap-plugins.js'
import '../../../play/test-helpers/setup-rules-reader.js'

// Drawing a table for a page: the names shown are the page's, and the hand is
// laid out in the game's own order. Both are what the play page and a game
// room call on every draw, so a game that throws here cannot be shown at all.

function tableOf(family, variant) {
  const game = createGameForFamily(family, { variant, rngSeed: 7 })
  const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), family)
  return { game, plugin, slice: game.getState().slice }
}

describe('table display', () => {
  test('Canasta labels its partnerships with the names the page shows', () => {
    const { plugin, slice } = tableOf('standard-52', 'canasta')
    const view = plugin.projectForSeat(slice, 0)
    // A meld on the table for the first partnership, from seat 0's own hand.
    const melded = { ...view, melds: [{ K: view.hands[0].slice(0, 3) }, {}] }
    const groups = plugin.onTable(melded, ['Ann', 'Bob', 'Cat', 'Dan'])
    const labels = groups.map(g => g.label)
    expect(labels.some(l => l.startsWith('Ann & Cat'))).toBe(true)
  })

  test('Königrufen sorts a hand by its red and black suit orders', () => {
    const { plugin, slice } = tableOf('tarot-78', 'konigrufen')
    const sorted = plugin.sortForDisplay(slice.hands[0])
    expect(sorted).toHaveLength(slice.hands[0].length)
    // Within a suit, the game's own order, low to high: the King is last.
    const bySuit = {}
    for (const id of sorted) (bySuit[plugin.cardOf(id).suit] ||= []).push(plugin.cardOf(id).rank)
    for (const [suit, ranks] of Object.entries(bySuit)) {
      if (suit !== 'trumps' && ranks.includes('K')) expect(ranks[ranks.length - 1]).toBe('K')
    }
  })

  // Every table game, drawn as a page draws it: names capitalised for show,
  // the seat's hand sorted. Canasta and Königrufen once threw here, and only a
  // game room's deploy check noticed.
  const manifest = JSON.parse(readFileSync(new URL('../../../../play/playability-manifest.json', import.meta.url), 'utf8'))
  const tables = manifest.filter(v => v.playable && v.shape)
  test(`all ${tables.length} table games draw with display names and a sorted hand`, () => {
    expect(tables.length).toBeGreaterThan(40)
    const failed = []
    for (const { family, variant } of tables) {
      try {
        const { game, plugin, slice } = tableOf(family, variant)
        const names = game.raw.definition.players.names.map(n => String(n).charAt(0).toUpperCase() + String(n).slice(1))
        const view = plugin.projectForSeat(slice, 0)
        if (plugin.sortForDisplay && view.hands) plugin.sortForDisplay(view.hands[0] || [])
        plugin.onTable(view, names)
      } catch (e) {
        failed.push(`${family}/${variant}: ${e.message.slice(0, 60)}`)
      }
    }
    expect(failed).toEqual([])
  })
})
