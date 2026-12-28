import { concentricRings } from './concentric-rings.js'
import { starStations } from './star.js'
import { gridCrossGraph } from './grid-cross.js'
import { runLayoutOps } from '../../../core/index.js'
// A graph board may be given its points and lines outright, or it may name a
// structure and let the structure generate them. `structure:
// concentric-rings` existed only as a rendering instruction, so every morris
// variant carried a complete engine block and still had no board to play on.
const GENERATORS = { 'concentric-rings': concentricRings, star: starStations, 'grid-cross': gridCrossGraph }

// Either shape is a board: points and lines, or a structure that makes them.
// Requiring `nodes` and `edges` outright rejected every Asalto board, which
// names its cross and lets the structure draw it.
export const schema = {
  type: 'graph',
  required: [],
  validate(config) {
    return Boolean(config.nodes && config.edges) || Boolean(GENERATORS[config.structure])
  },
}

export function createGraphTopology(config) {
  const generated = !config.nodes && GENERATORS[config.structure]
    ? GENERATORS[config.structure](config.params || {})
    : null
  const nodes = config.nodes || generated?.nodes || []
  const edges = config.edges || generated?.edges || []
  const mills = config.mills || generated?.mills || []
  const { directed = false } = config
  const adjacency = new Map()
  const nodeSet = new Set()

  for (const node of nodes) {
    const name = typeof node === 'string' ? node : node.name
    nodeSet.add(name)
    adjacency.set(name, [])
  }

  for (const edge of edges) {
    const [from, to] = Array.isArray(edge) ? edge : [edge.from, edge.to]
    if (adjacency.has(from)) adjacency.get(from).push(to)
    if (!directed && adjacency.has(to)) adjacency.get(to).push(from)
  }

  function isValid(node) {
    return nodeSet.has(node)
  }

  // The lines of three a structure defines. Empty for a graph that declares
  // none, which is every graph board that is not a mill game.
  function getMills() {
    return mills
  }

  function neighbours(node) {
    return adjacency.get(node) || []
  }

  function distance(from, to) {
    if (from === to) return 0
    const visited = new Set([from])
    const queue = [[from, 0]]
    while (queue.length > 0) {
      const [current, dist] = queue.shift()
      for (const n of neighbours(current)) {
        if (n === to) return dist + 1
        if (!visited.has(n)) {
          visited.add(n)
          queue.push([n, dist + 1])
        }
      }
    }
    return -1
  }

  function shortestPath(from, to) {
    if (from === to) return [from]
    const visited = new Set([from])
    const queue = [[from, [from]]]
    while (queue.length > 0) {
      const [current, path] = queue.shift()
      for (const n of neighbours(current)) {
        if (n === to) return [...path, n]
        if (!visited.has(n)) {
          visited.add(n)
          queue.push([n, [...path, n]])
        }
      }
    }
    return null
  }

  function getNodes() {
    return [...nodeSet]
  }

  function getEdges() {
    const result = []
    const seen = new Set()
    for (const [from, targets] of adjacency) {
      for (const to of targets) {
        const key = directed ? `${from}->${to}` : [from, to].sort().join('-')
        if (!seen.has(key)) {
          seen.add(key)
          result.push([from, to])
        }
      }
    }
    return result
  }

  function degree(node) {
    const adj = adjacency.get(node)
    return adj ? adj.length : 0
  }

  function hasEdge(from, to) {
    const adj = adjacency.get(from)
    return adj ? adj.includes(to) : false
  }

  function toJSON(node) {
    return node
  }

  function fromJSON(str) {
    return str
  }

  // Where each node lies, for a board whose nodes carry lattice coordinates
  // (the star). A jump or a ray on such a board goes straight; on a board of
  // bare names, any path is a line.
  const coords = new Map()
  const byCoord = new Map()
  for (const node of nodes) {
    if (typeof node !== 'object' || node.x === undefined || node.y === undefined) continue
    coords.set(node.name, [node.x, node.y])
    byCoord.set(`${node.x},${node.y}`, node.name)
  }
  function beyond(from, via) {
    const a = coords.get(from), b = coords.get(via)
    if (!a || !b) return null
    const next = byCoord.get(`${2 * b[0] - a[0]},${2 * b[1] - a[1]}`) || null
    // The point beyond must be joined to this one by a drawn line.
    return next && neighbours(via).includes(next) ? next : null
  }

  // Where a node lies on its lattice, as [row, col], for a board that has one.
  function toRC(node) {
    const c = coords.get(node)
    return c ? [c[1], c[0]] : null
  }

  function jumpPairs(from, directions) {
    const adj = neighbours(from)
    const pairs = []
    for (const over of adj) {
      if (coords.size) {
        const landing = beyond(from, over)
        if (landing) pairs.push({ over, landing })
        continue
      }
      for (const landing of neighbours(over)) {
        if (landing !== from && !adj.includes(landing)) {
          pairs.push({ over, landing })
        }
      }
    }
    return pairs
  }

  // One ray per neighbour, running straight on across the lattice. Only a
  // board with coordinates has straight lines to run along.
  function rays(from, _directions, maxSteps = Infinity) {
    const out = []
    for (const first of neighbours(from)) {
      const ray = [first]
      let prev = from, here = first
      while (ray.length < maxSteps) {
        const next = beyond(prev, here)
        if (!next) break
        ray.push(next)
        prev = here
        here = next
      }
      out.push(coords.size ? ray : [first])
    }
    return out
  }

  function adjacentPairs(from) {
    const adj = neighbours(from)
    const pairs = []
    for (const adjacent of adj) {
      for (const far of neighbours(adjacent)) {
        if (far !== from) {
          pairs.push({ adjacent, far })
        }
      }
    }
    return pairs
  }

  function getLayout(opts = {}) {
    const { nodeRadius = 12, width = 400, height = 400 } = opts
    const nodeList = getNodes()
    const positions = opts.positions || circularLayout(nodeList, width, height)

    return {
      getDimensions() {
        return { width, height }
      },
      getCells() {
        return nodeList.map(node => {
          const c = positions[node] || { x: 0, y: 0 }
          return { key: node, center: c, cellType: 'node', element: 'circle', attrs: { cx: c.x, cy: c.y, r: nodeRadius } }
        })
      },
      getLines() {
        return getEdges().map(([from, to]) => ({
          from: positions[from] || { x: 0, y: 0 },
          to: positions[to] || { x: 0, y: 0 },
        }))
      },
      defaults: {
        cells: { node: { fill: '#333' } },
        lines: { stroke: '#333', 'stroke-width': 1.5 },
      },
    }
  }

  // Written `node:symbol`, the notation the corpus and the renderer use. These
  // two once wrote `node=symbol`, which nothing else read or wrote.
  function serializePosition(cellStates, vocabulary) {
    const symbolMap = buildGraphSymbolMap(vocabulary)
    const parts = []
    for (const node of getNodes()) {
      const cell = cellStates[node] || (cellStates.get ? cellStates.get(node) : null)
      if (cell !== null && cell !== undefined) {
        parts.push(`${node}:${symbolMap.toSymbol(cell)}`)
      }
    }
    return parts.join(',')
  }

  function parsePosition(notation, vocabulary) {
    const symbolMap = buildGraphSymbolMap(vocabulary)
    const cellStates = {}
    if (!notation) return cellStates
    for (const part of notation.split(',')) {
      // An entry ends at whitespace: what follows the last one is a field of
      // the position, as after a FEN (a race game's stacks and reserve).
      const [node, symbol] = part.trim().split(/\s+/)[0].split(':')
      if (node && symbol) {
        const piece = symbolMap.fromSymbol(symbol.trim())
        if (piece) cellStates[node.trim()] = piece
      }
    }
    return cellStates
  }

  function buildGraphSymbolMap(vocabulary) {
    const toSym = new Map()
    const fromSym = new Map()

    if (!vocabulary) {
      return {
        toSymbol: (cell) => cell.symbol || '?',
        fromSymbol: (ch) => ({ symbol: ch }),
      }
    }

    for (const [type, def] of Object.entries(vocabulary)) {
      if (def.symbols && !def.symbols.count) {
        for (const [owner, symbol] of Object.entries(def.symbols)) {
          const ownerKey = /^\d+$/.test(owner) ? parseInt(owner, 10) : owner
          toSym.set(`${type}.${ownerKey}`, symbol)
          fromSym.set(symbol, { type, owner: ownerKey })
        }
      }
    }

    return {
      toSymbol(cell) {
        if (typeof cell === 'string') return cell
        return toSym.get(`${cell.type}.${cell.owner}`) || '?'
      },
      fromSymbol(ch) {
        return fromSym.get(ch) || null
      },
    }
  }

  // Renders explicit nodes/edges, or delegates to the op pipeline. It does NOT
  // generate structures from `params` — named structures (concentric-rings,
  // perimeter-cross, grid-cross, star) are built once, parametrically, in
  // packages/schema/src/produce-layout.js and arrive here as ops. A second
  // generator here drifted from that one (star lost its rim and board
  // furniture, grid-cross ignored extraNodes/fortressExtraRow, perimeter-cross
  // numbered its diagonal nodes differently) while being unreachable; #130
  // deleted it. Add structure geometry to produce-layout, never here.
  function renderLayout(config = {}) {
    if (config.ops) return renderGraphLayout(config)
    const {
      nodes: inputNodes,
      edges: inputEdges,
      width: inputWidth = 320,
      height: inputHeight = 320,
      backgrounds = [],
      zones: inputZones = [],
      structures: inputStructures = [],
      edgeStyle = { stroke: '#333', strokeWidth: 2.5, linecap: 'round' },
      nodeRadius = 7,
      nodeColor = '#333',
      nodeScale = {},
      nodeColorMap = {},
      labels: inputLabels = [],
      defs = [],
    } = config

    const nodeList = inputNodes || []
    const edgeList = inputEdges || []
    const width = inputWidth
    const height = inputHeight
    const zones = inputZones
    const structures = inputStructures
    const labels = inputLabels

    const elements = []

    // 1. Backgrounds
    for (const bg of backgrounds) {
      const attrs = { ...bg }
      if (attrs.x === undefined) attrs.x = 0
      if (attrs.y === undefined) attrs.y = 0
      if (attrs.width === undefined) attrs.width = width
      if (attrs.height === undefined) attrs.height = height
      elements.push({ tag: 'rect', attrs })
    }

    // 2. Zone fills
    for (const zone of zones) {
      elements.push({ tag: zone.type || 'rect', attrs: zone.attrs })
    }

    // 3. Structure shapes (ring rects, star outlines, fortress borders)
    for (const s of structures) {
      elements.push(s)
    }

    // Build position lookup
    const posMap = {}
    for (const n of nodeList) {
      posMap[n.id] = { x: n.x, y: n.y }
    }

    // 4. Edges
    for (const e of edgeList) {
      const fromId = typeof e.from === 'string' ? e.from : nodeList[e.from]?.id
      const toId = typeof e.to === 'string' ? e.to : nodeList[e.to]?.id
      const fromPos = posMap[fromId]
      const toPos = posMap[toId]
      if (!fromPos || !toPos) continue
      elements.push({ tag: 'line', attrs: {
        x1: fromPos.x, y1: fromPos.y,
        x2: toPos.x, y2: toPos.y,
        stroke: edgeStyle.stroke,
        'stroke-width': edgeStyle.strokeWidth,
        'stroke-linecap': edgeStyle.linecap || 'round',
      }})
    }

    // 5. Node dots
    for (const n of nodeList) {
      const scale = nodeScale[n.type] || 1
      const fill = nodeColorMap[n.type] || nodeColor
      elements.push({ tag: 'circle', attrs: {
        cx: n.x, cy: n.y, r: nodeRadius * scale, fill,
      }})
    }

    // 6. Hit targets
    const cells = []
    for (const n of nodeList) {
      const attrs = {
        cx: n.x, cy: n.y, r: nodeRadius * 2,
        fill: 'transparent', 'data-sq': n.id, class: 'board-cell',
        'data-type': 'node',
      }
      if (n.type) attrs['data-type'] = n.type
      if (n.arm) attrs['data-arm'] = n.arm
      cells.push({
        id: n.id, x: n.x, y: n.y,
        element: { tag: 'circle', attrs },
      })
    }

    // 8. Labels
    const labelElements = []
    for (const lbl of labels) {
      labelElements.push({ tag: 'text', attrs: {
        x: lbl.x, y: lbl.y,
        'text-anchor': lbl.anchor || 'middle',
        'font-size': lbl.fontSize || 10,
        fill: lbl.fill || 'rgba(255,255,255,0.5)',
        'font-family': lbl.fontFamily || 'sans-serif',
        'pointer-events': 'none',
      }, text: lbl.text })
    }

    return { width, height, elements, cells, labels: labelElements, defs, tileSize: nodeRadius * 3.5 }
  }

  return {
    size: nodeSet.size,
    directed,
    isValid,
    neighbours,
    distance,
    shortestPath,
    getNodes,
    getEdges,
    degree,
    hasEdge,
    toJSON,
    fromJSON,
    jumpPairs,
    adjacentPairs,
    rays,
    toRC,
    getLayout,
    renderLayout,
    serializePosition,
    parsePosition,
    getMills,
  }
}

// ─── Graph render pipeline — ONE parametric renderer for every graph board (#18) ───
//
// The notation is an ordered list of drawing ops. The pipeline walks the list
// once and emits structured SVG elements. It never branches on game, variant,
// or board style — needing a new branch here means the consolidation has
// failed; extend the op vocabulary parametrically instead.
//
// Graph ops work in ABSOLUTE coordinates (nodes carry x/y — structure
// generators are data factories living at the bridge/frontmatter layer):
//   rect      — raw rect, attrs in given (insertion) order
//   element   — raw element (polygon, defs, text, ...), children supported
//   elements  — list of raw elements
//   group     — <g attrs>children</g> (empty attrs → bare <g>)
//   edges     — <g attrs> with one line per node-index pair
//   nodes     — per node: dot circle (+ optional interleaved hit-target
//               circle with id/data-type/extra attrs), optionally grouped
//
// Attribute order is insertion order — part of the byte-identity contract
// (snapshot suite must stay byte-identical). Game data (station positions,
// ring geometry, fortress shapes, arm polygons) NEVER lives here — it
// arrives inside ops from the bridge today, from frontmatter via produce()
// later.

export function renderGraphLayout(config = {}) {
  return runLayoutOps(config, GRAPH_OP_HANDLERS)
}

const GRAPH_OP_HANDLERS = {

  rect(op, elements) {
    elements.push({ tag: 'rect', attrs: op.attrs })
  },

  element(op, elements) {
    elements.push({ tag: op.tag, attrs: op.attrs, text: op.text, children: op.children })
  },

  elements(op, elements) {
    for (const el of op.items) elements.push(el)
  },

  group(op, elements) {
    elements.push({ tag: 'g', attrs: op.attrs, children: op.children })
  },

  edges(op, elements) {
    const children = []
    for (const [a, b] of op.pairs) {
      children.push({ tag: 'line', attrs: { x1: op.nodes[a].x, y1: op.nodes[a].y, x2: op.nodes[b].x, y2: op.nodes[b].y } })
    }
    elements.push({ tag: 'g', attrs: op.attrs, children })
  },

  nodes(op, elements, cells) {
    const resolve = (v, node, i) => typeof v === 'function' ? v(node, i) : v
    const children = []
    for (let i = 0; i < op.items.length; i++) {
      const node = op.items[i]
      const dotAttrs = { cx: node.x, cy: node.y, r: resolve(op.dot.radius, node, i) }
      if (op.dot.fill !== undefined) dotAttrs.fill = resolve(op.dot.fill, node, i)
      children.push({ tag: 'circle', attrs: dotAttrs })
      if (op.hit) {
        const sq = resolve(op.hit.id, node, i)
        const attrs = { cx: node.x, cy: node.y, r: resolve(op.hit.radius, node, i), fill: 'transparent', class: 'board-cell', 'data-sq': sq, 'data-type': resolve(op.hit.dataType, node, i) }
        if (op.hit.extraAttrs) {
          const extra = resolve(op.hit.extraAttrs, node, i)
          if (extra) Object.assign(attrs, extra)
        }
        children.push({ tag: 'circle', attrs })
        cells.push({ id: sq, x: node.x, y: node.y })
      }
    }
    if (op.group) {
      elements.push({ tag: 'g', attrs: op.group, children })
    } else {
      for (const el of children) elements.push(el)
    }
  },
}

function circularLayout(nodes, width, height) {
  const positions = {}
  const cx = width / 2, cy = height / 2
  const r = Math.min(width, height) * 0.4
  const n = nodes.length
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2
    positions[nodes[i]] = {
      x: Math.round(cx + r * Math.cos(angle)),
      y: Math.round(cy + r * Math.sin(angle)),
    }
  }
  return positions
}
