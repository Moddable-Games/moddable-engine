import { renderTableauLayout } from '../src/render-tableau.js'
import { createTableauTopology } from '../../topologies/tableau/index.js'

// engine#240. Patience diagrams deal into the columns their topology declares,
// and draw the top row it declares: Klondike's stock and waste, FreeCell's free
// cells and no stock, Spider's stock and eight foundations. They were drawn as
// a radial table instead, and Spider's single seat put the ring at 1e17.

const zones = (layout) => layout.elements.map(e => e.attrs?.['data-zone']).filter(Boolean)
const cards = (layout) => {
  const out = []
  const walk = (el) => {
    if (!el || typeof el !== 'object') return
    if (el.attrs?.['data-card']) out.push(el.attrs['data-card'])
    ;(el.children || []).forEach(walk)
  }
  layout.elements.forEach(walk)
  return out
}
const patience = (topology, deck = {}) => renderTableauLayout({
  type: 'tableau', layout: 'tableau', ...topology,
  components: { deck: { type: 'standard-52', ...deck } },
  deal: { defaultPlayers: 1, perPlayer: 0, community: 0, remainder: 'draw' },
})

describe('patience table diagrams', () => {
  test('Klondike: seven columns 1 to 7, a stock of 24 and a waste pile, only each last card face up', () => {
    const layout = patience({ columns: 7, cascade: [1, 2, 3, 4, 5, 6, 7], foundations: 4 })
    const z = zones(layout)
    expect(z.filter(s => s.startsWith('Column')).map(s => s.match(/(\d+) cards/)[1])).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    expect(z).toContain('Stock — 24 cards (face down)')
    expect(z.some(s => s.startsWith('Waste'))).toBe(true)
    expect(cards(layout).filter(c => c === 'Face down')).toHaveLength(21)
  })

  test('FreeCell: every card dealt face up into eight columns, four free cells, no stock or waste', () => {
    const layout = patience({ columns: 8, cascade: [7, 7, 7, 7, 6, 6, 6, 6], foundations: 4, stock: false, waste: false, reserve: 4, faceUp: 'all' })
    const z = zones(layout)
    expect(z.filter(s => s.startsWith('Free cell'))).toHaveLength(4)
    expect(z.some(s => s.startsWith('Stock') || s.startsWith('Waste') || s.startsWith('Draw'))).toBe(false)
    const dealt = cards(layout)
    expect(dealt).toHaveLength(52)
    expect(dealt).not.toContain('Face down')
  })

  test('Spider: two packs, ten columns, a stock of 50 and eight foundations, in a drawing of sensible size', () => {
    const layout = patience({ columns: 10, cascade: [6, 6, 6, 6, 5, 5, 5, 5, 5, 5], foundations: 8, waste: false }, { count: 2 })
    const z = zones(layout)
    expect(z.filter(s => s.startsWith('Column'))).toHaveLength(10)
    expect(z).toContain('Stock — 50 cards (face down)')
    expect(z.filter(s => s.startsWith('Foundation'))).toHaveLength(8)
    expect(z.some(s => s.startsWith('Waste'))).toBe(false)
    expect(layout.width).toBeLessThan(1000)
    expect(layout.height).toBeLessThan(1000)
  })

  test('a one-seat table with no columns declared stays a sensible size', () => {
    const layout = renderTableauLayout({
      type: 'tableau', layout: 'radial', components: { deck: { type: 'standard-52', count: 2 } },
      deal: { defaultPlayers: 1, perPlayer: 0, community: 0, remainder: 'draw' },
    })
    expect(layout.width).toBeLessThan(2000)
    expect(layout.height).toBeLessThan(2000)
  })

  test('the topology has the cells it declares', () => {
    const keys = (cfg) => createTableauTopology({ layout: 'tableau', columns: 2, cascade: [1, 1], ...cfg }).getAllCells()
    expect(keys({})).toEqual(expect.arrayContaining(['draw', 'waste']))
    const freecell = keys({ stock: false, waste: false, reserve: 4 })
    expect(freecell).not.toContain('draw')
    expect(freecell).not.toContain('waste')
    expect(freecell.filter(k => k.startsWith('reserve-'))).toHaveLength(4)
  })
})
