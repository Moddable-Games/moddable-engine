// Drawing a character sheet: the page, the type sizes, the palette a theme
// gives, and element records in the shape topologies draw with
// ({ tag, attrs, text, children }), so the render package serialises a sheet
// the way it serialises a board.

// A4 portrait, in millimetres
export const PAGE_W = 210
export const PAGE_H = 297
export const MARGIN = 12
export const CONTENT_W = PAGE_W - MARGIN * 2
export const CONTENT_H = PAGE_H - MARGIN * 2

export const FONT = 'Rajdhani, system-ui, sans-serif'
export const HEADING_SIZE = 5
export const BODY_SIZE = 3.2
export const SMALL_SIZE = 2.6
export const LABEL_SIZE = 2.4
export const LINE_H = 4.5

// What a sheet looks like when its chargen block names no theme
export const DEFAULT_THEME = { accent: '#8d2e2e', background: '#faf6f0', borderStyle: 'ornate' }

export function sheetTheme(chargen) {
  return chargen?.theme && typeof chargen.theme === 'object' ? chargen.theme : DEFAULT_THEME
}

function isDarkBackground(hex) {
  const c = hex.replace('#', '')
  const r = parseInt(c.slice(0, 2), 16)
  const g = parseInt(c.slice(2, 4), 16)
  const b = parseInt(c.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 < 128
}

// Text and line colours that read on the theme's background
export function sheetPalette(theme) {
  const dark = isDarkBackground(theme.background || '#faf6f0')
  return {
    text: dark ? '#e8e8e8' : '#1a1a1a',
    label: dark ? '#aaa' : '#666',
    muted: dark ? '#777' : '#999',
    stroke: dark ? '#555' : '#333',
    line: dark ? '#444' : '#ccc',
    lineFaint: dark ? '#333' : '#ddd',
    lineLight: dark ? '#2a2a3e' : '#eee',
  }
}

export const el = (tag, attrs, content) => (content == null ? { tag, attrs } : { tag, attrs, text: content })

// `ctx` is the sheet being drawn: { theme, palette }. Its palette fills in
// whatever colour a call leaves out.
export function text(ctx, x, y, content, opts = {}) {
  return el('text', {
    x, y,
    'font-family': opts.font || FONT,
    'font-size': opts.size || BODY_SIZE,
    fill: opts.fill || ctx.palette.text,
    'text-anchor': opts.anchor || 'start',
    'font-weight': opts.weight || 'normal',
  }, content ?? '')
}

export function rect(ctx, x, y, w, h, opts = {}) {
  return el('rect', {
    x, y, width: w, height: h,
    fill: opts.fill || 'none',
    stroke: opts.stroke || ctx.palette.stroke,
    'stroke-width': opts.strokeWidth || 0.3,
    rx: opts.rx || 0.5,
  })
}

export function line(ctx, x1, y1, x2, y2, opts = {}) {
  return el('line', {
    x1, y1, x2, y2,
    stroke: opts.stroke || ctx.palette.line,
    'stroke-width': opts.strokeWidth || 0.2,
  })
}
