import { LAYOUT_OPS, runLayoutOps, layoutFromElements } from '../src/layout-ops.js'

// How a topology's drawing program becomes a layout, shared by hex, pit,
// track and graph (ops) and triangular and trisection (drawn elements). Every
// board they draw is also checked byte for byte by boards:diff.

describe('runLayoutOps', () => {
  const config = {
    width: 10,
    height: 20,
    ops: [
      { op: 'element', tag: 'circle', attrs: { 'data-sq': 'a1', cx: 1, cy: 2 } },
      { op: 'elements', items: [{ tag: 'rect', attrs: {} }, { tag: 'circle', attrs: { 'data-sq': 'b1', cx: 3, cy: 4 } }] },
      { op: 'group', attrs: { id: 'g' }, children: [] },
    ],
  }

  it('draws every op, and makes a cell of each element with a data-sq', () => {
    const layout = runLayoutOps(config)
    expect(layout.width).toBe(10)
    expect(layout.elements.map(el => el.tag)).toEqual(['circle', 'rect', 'circle', 'g'])
    expect(layout.cells).toEqual([{ id: 'a1', x: 1, y: 2 }, { id: 'b1', x: 3, y: 4 }])
    expect(layout.labels).toEqual([])
  })

  it('runs a topology\'s own ops beside the shared ones', () => {
    const handlers = { ...LAYOUT_OPS, dot(op, elements) { elements.push({ tag: 'dot' }) } }
    expect(runLayoutOps({ ops: [{ op: 'dot' }] }, handlers).elements).toEqual([{ tag: 'dot' }])
  })
})

describe('layoutFromElements', () => {
  it('finds the cells among elements already drawn, and keeps the labels given', () => {
    const cell = { tag: 'path', attrs: { 'data-sq': 'x' } }
    const layout = layoutFromElements({ elements: [{ tag: 'rect', attrs: {} }, cell] }, { labels: ['L'] })
    expect(layout.cells).toEqual([{ id: 'x', element: cell }])
    expect(layout.labels).toEqual(['L'])
    expect(layoutFromElements({ elements: [] }).labels).toEqual([])
  })
})
