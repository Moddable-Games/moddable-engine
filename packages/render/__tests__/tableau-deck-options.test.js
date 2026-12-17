import { renderTableauLayout } from '../src/render-tableau.js'

// A table diagram deals from the pack the game declares, not the deck type's
// default: Belote's 7-to-Ace, Mexican Train's double-twelve set, Canasta's two
// packs. It once read only the `deal:` block, and drew 52 cards for Belote.

function cardsDrawn(layout) {
  const ids = []
  const walk = (el) => {
    if (!el || typeof el !== 'object') return
    if (el.attrs?.['data-card']) ids.push(el.attrs['data-card'])
    ;(el.children || []).forEach(walk)
  }
  layout.elements.forEach(walk)
  return ids
}
const zones = (layout) => layout.elements.map(e => e.attrs?.['data-zone']).filter(Boolean).join(' | ')

describe('table diagrams deal from the declared pack', () => {
  test('a rank subset: no card below the 7 is dealt', () => {
    const layout = renderTableauLayout({
      components: { deck: { type: 'standard-52', subset: [7, 8, 9, 10, 'J', 'Q', 'K', 'A'] } },
      deal: { defaultPlayers: 4, perPlayer: 5, community: 0 },
    })
    const dealt = cardsDrawn(layout)
    expect(dealt.length).toBeGreaterThan(0)
    for (const label of dealt) expect(label).not.toMatch(/^[2-6][♠♥♣♦]/)
    expect(zones(layout)).toMatch(/12 cards/)
  })

  test('two packs: the stock holds what is left of 104', () => {
    const layout = renderTableauLayout({
      components: { deck: { type: 'standard-52', count: 2, jokers: 0 } },
      deal: { defaultPlayers: 4, perPlayer: 11, community: 0 },
    })
    expect(zones(layout)).toMatch(/60 cards/)
  })

  test('a larger domino set: four hands of fifteen can be dealt', () => {
    const layout = renderTableauLayout({
      components: { deck: { type: 'dominoes-28', maxPips: 12 } },
      deal: { defaultPlayers: 4, perPlayer: 15, community: 0 },
    })
    expect(zones(layout)).toMatch(/Player 4 — 15/)
  })
})
