import '../../play/test-helpers/setup-rules-reader.js'
import { renderFromEngine } from '../src/render-engine.js'
import { resolveFromDisk } from '../../play/src/play.js'

// engine#181. A stacked board declares its voids once, for the plane, and the
// topology repeats them on every level for moves. The compositor drew each
// level from a bare grid, so a cross-shaped stack played as a cross and was
// drawn as full squares, corners included.

const inner = svg => svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'))

// Each level's markup, with the level suffix taken off its square ids.
function levels(svg) {
  return [...svg.matchAll(/<g transform="[^"]+" data-layer="(\d+)">\n([\s\S]*?)\n<\/g>\n(?=<text|<\/svg>)/g)]
    .map(m => m[2].replace(/data-sq="([^"]+)-\d+"/g, 'data-sq="$1"'))
}

describe('voids on a stacked board (engine#181)', () => {
  const cross = resolveFromDisk('chess', 'vierschach')
  const empty = cross.setup.replace(/[^/]+/g, '14')

  it('draws every level with the voids the single board has', () => {
    const single = renderFromEngine({ ...cross, setup: empty }, {})
    const full = renderFromEngine({ ...cross, setup: empty, topology: { ...cross.topology, voids: undefined }, render: { ...cross.render, zones: undefined } }, {})
    expect(inner(single)).not.toEqual(inner(full))

    const stacked = renderFromEngine({ ...cross, topology: { ...cross.topology, layers: 3 }, setup: [empty, empty, empty] }, {})
    const drawn = levels(stacked)
    expect(drawn).toHaveLength(3)
    for (const level of drawn) expect(level).toEqual(inner(single))
  })
})
