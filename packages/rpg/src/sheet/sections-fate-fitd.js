import { CONTENT_W, HEADING_SIZE, BODY_SIZE, SMALL_SIZE, LABEL_SIZE, LINE_H, el, text, rect, line } from './draw.js'

// Fate and Forged in the Dark sections.
// Before these existed, a section of an unknown type was skipped without a word,
// so Fate Core's published sheet had no aspects, skills, stress or consequences.

function sectionHeading(label, y, accent, ctx) {
  return text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent })
}

function dashedRect(x, y, w, h, stroke) {
  return el('rect', { x, y, width: w, height: h, fill: 'none', stroke, 'stroke-width': 0.3, 'stroke-dasharray': '0.8 0.6', rx: 0.5 })
}

// One labelled write-in line per field: Fate's high concept, trouble and other aspects
function renderAspects(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Aspects', y, accent, ctx)]
  let curY = y + HEADING_SIZE + 3
  for (const field of (section.fields || [])) {
    svg.push(text(ctx, 1, curY + LABEL_SIZE, field.label, { size: LABEL_SIZE, fill: palette.label }))
    svg.push(line(ctx, 1, curY + LABEL_SIZE + 4, CONTENT_W - 2, curY + LABEL_SIZE + 4))
    const val = values[field.id]
    if (val) svg.push(text(ctx, 2, curY + LABEL_SIZE + 3.4, val, { size: BODY_SIZE }))
    curY += LABEL_SIZE + 6
  }
  return { elements: svg, height: curY - y + 1 }
}

// Rows of a ladder, each with its number of skill slots: Fate's skill pyramid
function renderPyramid(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Skills', y, accent, ctx)]
  let curY = y + HEADING_SIZE + 3
  const ladder = section.ladder || []
  const widest = Math.max(1, ...ladder.map(r => r.slots || 1))
  const labelW = 26
  const cellW = (CONTENT_W - labelW - 2) / widest
  for (const rung of ladder) {
    const sign = rung.rating >= 0 ? '+' : ''
    svg.push(text(ctx, 1, curY + BODY_SIZE, `${rung.adjective} (${sign}${rung.rating})`, { size: BODY_SIZE, weight: 'bold' }))
    for (let i = 0; i < (rung.slots || 1); i++) {
      svg.push(rect(ctx, labelW + i * cellW, curY, cellW - 1.5, 4.5, { strokeWidth: 0.25 }))
      const skill = values[`skill-${rung.rating}-${i}`]
      if (skill) svg.push(text(ctx, labelW + i * cellW + 1.5, curY + 3.3, skill, { size: BODY_SIZE }))
    }
    curY += 6
  }
  return { elements: svg, height: curY - y + 1 }
}

// Stress tracks. Boxes past track.boxes (up to track.boxes + track.bonusBoxes) are
// dashed: earned from a skill. Box labels are their values: escalating (1, 2, 3...)
// when section.boxValues is 'escalating', otherwise track.boxValue if given.
function renderStress(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Stress', y, accent, ctx)]
  let curY = y + HEADING_SIZE + 3
  const size = 5
  const gap = 1.5
  const startX = 24
  for (const track of (section.tracks || [])) {
    svg.push(text(ctx, 1, curY + 3.6, track.label, { size: BODY_SIZE, weight: 'bold' }))
    const base = track.boxes || 0
    const total = base + (track.bonusBoxes || 0)
    for (let i = 0; i < total; i++) {
      const bx = startX + i * (size + gap)
      svg.push(i < base
        ? rect(ctx, bx, curY, size, size, { stroke: accent, strokeWidth: 0.35 })
        : dashedRect(bx, curY, size, size, accent))
      const label = section.boxValues === 'escalating' ? i + 1 : track.boxValue
      if (label !== undefined) svg.push(text(ctx, bx + size / 2, curY + size - 1.3, String(label), { size: SMALL_SIZE, anchor: 'middle', fill: palette.muted }))
    }
    const note = track.note || track.bonusRules
    if (note) svg.push(text(ctx, startX + total * (size + gap) + 2, curY + 3.6, note, { size: SMALL_SIZE, fill: palette.label }))
    curY += size + 2.5
  }
  return { elements: svg, height: curY - y + 1 }
}

// Consequence slots: the shifts each absorbs, its severity and a line for the aspect.
// Bonus slots (needing a skill rating) are dashed and say what earns them.
function renderConsequences(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Consequences', y, accent, ctx)]
  let curY = y + HEADING_SIZE + 3
  const row = (slot, bonus) => {
    const out = [bonus ? dashedRect(1, curY, 5, 5, accent) : rect(ctx, 1, curY, 5, 5, { stroke: accent, strokeWidth: 0.35 })]
    out.push(text(ctx, 3.5, curY + 3.7, String(slot.shift), { size: BODY_SIZE, anchor: 'middle', weight: 'bold' }))
    out.push(text(ctx, 8, curY + 3.6, slot.severity, { size: BODY_SIZE, weight: 'bold' }))
    const need = slot.note || (slot.requireSkill ? `needs ${slot.requireSkill} +${slot.requireRating}` : '')
    if (need) out.push(text(ctx, 8, curY + 6.6, need, { size: LABEL_SIZE, fill: palette.label }))
    out.push(line(ctx, 62, curY + 4.5, CONTENT_W - 2, curY + 4.5))
    const aspect = values[`consequence-${slot.severity}`]
    if (aspect) out.push(text(ctx, 63, curY + 3.8, aspect, { size: BODY_SIZE }))
    curY += need ? 9 : 7
    return out
  }
  for (const slot of (section.slots || [])) svg.push(...row(slot, false))
  for (const slot of (section.bonusSlots || [])) svg.push(...row(slot, true))
  return { elements: svg, height: curY - y + 1 }
}

// Named ratings in columns, one column per group: Forged in the Dark's actions
// under their attributes (pips, section.max of them), Fate Accelerated's
// approaches (a box to write the bonus in when section.style is 'box').
function renderRatings(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Ratings', y, accent, ctx)]
  const top = y + HEADING_SIZE + 3
  const groups = section.groups || [{ items: section.items || [] }]
  const colW = CONTENT_W / groups.length
  const pips = section.max || 4
  let bottom = top
  groups.forEach((group, g) => {
    const x = g * colW
    let curY = top
    if (group.label) {
      svg.push(text(ctx, x + 1, curY + BODY_SIZE, group.label, { size: BODY_SIZE, weight: 'bold', fill: accent }))
      if (group.note) svg.push(text(ctx, x + colW - 3, curY + BODY_SIZE, group.note, { size: LABEL_SIZE, anchor: 'end', fill: palette.label }))
      curY += LINE_H + 1
    }
    for (const item of group.items) {
      const rating = values[`rating-${item}`]
      if (section.style === 'box') {
        svg.push(rect(ctx, x + 1, curY, 8, 4.5, { stroke: accent, strokeWidth: 0.3 }))
        if (rating) svg.push(text(ctx, x + 5, curY + 3.4, rating, { size: BODY_SIZE, anchor: 'middle', weight: 'bold' }))
        svg.push(text(ctx, x + 11, curY + 3.4, item, { size: BODY_SIZE }))
      } else {
        const dots = parseInt(rating) || 0
        for (let p = 0; p < pips; p++) {
          svg.push(el('circle', { cx: x + 2.5 + p * 4, cy: curY + 2.2, r: 1.5, fill: p < dots ? accent : 'none', stroke: accent, 'stroke-width': 0.3 }))
        }
        svg.push(text(ctx, x + 3 + pips * 4, curY + 3.2, item, { size: BODY_SIZE }))
      }
      curY += 6
    }
    bottom = Math.max(bottom, curY)
  })
  return { elements: svg, height: bottom - y + 1 }
}

// Harm rows, worst first: level, write-in space (section.slots cells per row if
// given, one line otherwise) and the penalty that row imposes.
function renderHarm(section, values, y, ctx) {
  const { theme, palette } = ctx
  const accent = theme.accent || '#8d2e2e'
  const svg = [sectionHeading(section.label || 'Harm', y, accent, ctx)]
  let curY = y + HEADING_SIZE + 3
  const penaltyW = 30
  for (const row of (section.rows || [])) {
    svg.push(rect(ctx, 1, curY, 5, 6, { stroke: accent, strokeWidth: 0.35 }))
    svg.push(text(ctx, 3.5, curY + 4.3, String(row.level), { size: BODY_SIZE, anchor: 'middle', weight: 'bold' }))
    const left = 8
    const right = CONTENT_W - penaltyW - 2
    const cells = row.slots || 1
    const cellW = (right - left) / cells
    for (let c = 0; c < cells; c++) {
      svg.push(rect(ctx, left + c * cellW, curY, cellW - (cells > 1 ? 1 : 0), 6, { strokeWidth: 0.25 }))
    }
    if (row.label) svg.push(text(ctx, left + 1, curY + 2.4, row.label, { size: LABEL_SIZE, fill: palette.muted }))
    svg.push(text(ctx, CONTENT_W - 2, curY + 4, row.penalty || '', { size: SMALL_SIZE, anchor: 'end', fill: palette.label }))
    curY += 7.5
  }
  return { elements: svg, height: curY - y + 1 }
}

export const FATE_FITD_SECTIONS = {
  aspects: renderAspects,
  pyramid: renderPyramid,
  stress: renderStress,
  consequences: renderConsequences,
  ratings: renderRatings,
  harm: renderHarm,
}
