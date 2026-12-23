import { registerSection, sheetSection, sheetSectionTypes, renderSheet, buildSheetPages } from '../index.js'

// engine#254: sheet sections are a registry, drawn as element records and
// serialised by the render package.

const SHIPPED = ['header', 'stats', 'track', 'inventory', 'list', 'progress', 'skills', 'notes', 'assets',
  'choices', 'extras', 'aspects', 'pyramid', 'stress', 'consequences', 'ratings', 'harm']

describe('sheet sections', () => {
  test('every shipped section type is registered', () => {
    expect(sheetSectionTypes().sort()).toEqual([...SHIPPED].sort())
  })

  test('a system adds a section type without editing the shipped ones', () => {
    registerSection('clocks', (section, values, y) => ({
      elements: [{ tag: 'circle', attrs: { cx: 10, cy: y + 5, r: 4, class: 'clock' } }],
      height: 10,
    }))
    const [page] = renderSheet({ title: 'Scoundrel', sections: [{ type: 'header', fields: [] }, { type: 'clocks' }] })
    expect(page).toMatch(/<circle cx="10" cy="5" r="4" class="clock"/)
    expect(sheetSection('clocks')).toBeInstanceOf(Function)
  })

  test('a section type nobody registered draws nothing and breaks nothing', () => {
    const { pages } = buildSheetPages({ sections: [{ type: 'no-such-section' }, { type: 'notes', lines: 2 }] })
    expect(pages).toHaveLength(1)
    expect(pages[0]).toHaveLength(1)
  })

  test('sections are element records: the render package writes and escapes them', () => {
    const { pages } = buildSheetPages({ title: 'Kit & Kaboodle <3', sections: [{ type: 'header', fields: [{ id: 'name', label: 'Name' }] }] })
    const title = pages[0][0].elements.find(e => e.tag === 'text')
    expect(title.text).toBe('Kit & Kaboodle <3')
    expect(renderSheet({ title: 'Kit & Kaboodle <3', sections: [{ type: 'header' }] })[0]).toContain('Kit &amp; Kaboodle &lt;3')
  })

  test('a sheet too tall for one page flows onto the next', () => {
    const tall = Array.from({ length: 12 }, () => ({ type: 'notes', lines: 8 }))
    const pages = renderSheet({ sections: tall })
    expect(pages.length).toBeGreaterThan(1)
    expect(pages[1]).toContain('Page 2')
  })

  test('registering needs a type and a draw function', () => {
    expect(() => registerSection('', () => {})).toThrow(/type/)
    expect(() => registerSection('x', null)).toThrow(/draw function/)
  })
})
