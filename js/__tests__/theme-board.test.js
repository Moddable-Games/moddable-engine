import '../../packages/play/test-helpers/setup-rules-reader.js'
import { resolveFromDisk } from '../../packages/play/src/play.js'
import { renderFromEngine } from '../../packages/render/src/render-engine.js'
import { BOARD_THEMES, themeBoard } from '../play-shared.js'

// engine#210. A theme recoloured only checkered cells, so shogi and xiangqi
// kept their own wood whatever was chosen, and Go's lines stayed dark brown on a
// navy board. `classic` is each board's own look.

const ops = (board) => board.render.ops
const cosmic = BOARD_THEMES.cosmic

describe('themeBoard (engine#210)', () => {
  it.each(['shogi', 'xiangqi'])('colours a %s board: cells, lines and lettering', (family) => {
    const own = resolveFromDisk(family, 'standard')
    const themed = themeBoard(own, 'cosmic')
    expect(ops(themed).find(op => op.op === 'cells').fill).toBe(cosmic.light)
    expect(ops(themed).filter(op => op.op === 'grid-lines' || op.op === 'lines').every(op => op.color === cosmic.line)).toBe(true)
    expect(themed.surface.colors.stroke).toBe(cosmic.line)
    const svg = renderFromEngine(themed, {})
    expect(svg).toContain(`fill="${cosmic.light}"`)
    expect(svg).not.toContain(own.render.ops.find(op => op.op === 'cells').fill)
  })

  it('colours the lines and star points of a Go board', () => {
    const themed = themeBoard(resolveFromDisk('go', 'standard'), 'cosmic')
    expect(ops(themed).find(op => op.op === 'grid-lines').color).toBe(cosmic.line)
    expect(ops(themed).find(op => op.op === 'markers').fill).toBe(cosmic.line)
  })

  it('leaves every board as it is under classic', () => {
    for (const family of ['shogi', 'xiangqi', 'go', 'chess']) {
      const own = resolveFromDisk(family, 'standard')
      expect(themeBoard(own, 'classic')).toBe(own)
    }
  })

  it('recolours a checkered board as before, and not the faint edge of its squares', () => {
    const own = resolveFromDisk('chess', 'standard')
    const themed = themeBoard(own, 'cosmic')
    expect(ops(themed).find(op => op.op === 'cells')).toMatchObject({ light: cosmic.light, dark: cosmic.dark })
    expect(themed.surface.colors.stroke).toBe(own.surface.colors.stroke)
  })
})
