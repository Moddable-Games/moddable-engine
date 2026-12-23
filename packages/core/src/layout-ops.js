// How a topology turns its drawing program into a layout: the shared part.
// A layout is { width, height, elements, cells, labels, defs }; `cells` are
// the elements a piece can stand on, found by their `data-sq`.
//
// Most topologies are given a list of ops ({ op: 'element', ... }) and run
// each through a handler; the three every such topology understands are here,
// and a topology adds its own beside them (graph draws edges and nodes).
// Others are given ready-made elements and only need their cells found.

function addCell(cells, attrs) {
  if (attrs && attrs['data-sq'] !== undefined) cells.push({ id: attrs['data-sq'], x: attrs.cx, y: attrs.cy })
}

export const LAYOUT_OPS = {
  element(op, elements, cells) {
    elements.push({ tag: op.tag, attrs: op.attrs, text: op.text, children: op.children })
    addCell(cells, op.attrs)
  },

  elements(op, elements, cells) {
    for (const item of op.items) {
      elements.push(item)
      addCell(cells, item.attrs)
    }
  },

  group(op, elements) {
    elements.push({ tag: 'g', attrs: op.attrs, children: op.children })
  },
}

export function runLayoutOps(config = {}, handlers = LAYOUT_OPS) {
  const elements = []
  const cells = []
  for (const op of config.ops || []) handlers[op.op](op, elements, cells)
  return { width: config.width || 0, height: config.height || 0, elements, cells, labels: [], defs: [] }
}

// A layout from elements already drawn: each with a `data-sq` is a cell.
export function layoutFromElements(config = {}, { labels = [] } = {}) {
  const elements = config.elements || []
  const cells = []
  for (const el of elements) {
    const key = el.attrs && el.attrs['data-sq']
    if (key !== undefined) cells.push({ id: key, element: el })
  }
  return { width: config.width || 0, height: config.height || 0, elements, cells, labels, defs: [] }
}
