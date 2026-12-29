import {
  CONTENT_W, HEADING_SIZE, BODY_SIZE, SMALL_SIZE, LABEL_SIZE, LINE_H, el, text, rect, line,
} from './draw.js'
import { buildStatsMap, evaluateFormula } from '../chargen.js'

// The sheet sections most systems share: header, abilities, tracks,
// inventory, lists, progress tracks, skills, notes, asset cards and choices.
// Each draws itself at height y and says how tall it came out:
// (section, values, y, ctx) -> { elements, height }.

function renderHeader(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const fieldY = y + HEADING_SIZE + 2

  svg.push(el('rect', { x: 0, y, width: CONTENT_W, height: HEADING_SIZE + 1, fill: accent, rx: 1 }))
  svg.push(text(ctx, 3, y + HEADING_SIZE - 0.5, values._title || 'Character Sheet', { size: HEADING_SIZE - 1, fill: '#fff', weight: 'bold' }))

  const startY = fieldY + 2
  const fields = section.fields || []
  const totalWidth = fields.reduce((sum, f) => sum + (f.width || 1), 0)
  const unitW = CONTENT_W / totalWidth
  let x = 0

  for (const field of fields) {
    const w = (field.width || 1) * unitW - 2
    svg.push(text(ctx, x + 1, startY, field.label, { size: LABEL_SIZE, fill: palette.label }))
    // The value sits on its own line under the label: at startY + 2.5 it printed over it
    svg.push(line(ctx, x, startY + 5.5, x + w, startY + 5.5))
    const val = values[field.id] || field.default || ''
    if (val) svg.push(text(ctx, x + 1, startY + 4.8, val, { size: BODY_SIZE }))
    x += (field.width || 1) * unitW
  }

  return { elements: svg, height: startY - y + 8.5 }
}

function renderStats(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const stats = section.stats || []
  const layout = section.layout || 'row'

  svg.push(text(ctx, 0, y + HEADING_SIZE, 'Abilities', { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  const startY = y + HEADING_SIZE + 3

  if (layout === 'row') {
    const boxW = Math.min(CONTENT_W / stats.length, 28)
    const boxH = 14
    let x = (CONTENT_W - boxW * stats.length) / 2

    for (let i = 0; i < stats.length; i++) {
      const stat = stats[i]
      const val = values._stats ? values._stats[i] : ''
      svg.push(rect(ctx, x, startY, boxW - 1, boxH, { stroke: accent, strokeWidth: 0.4 }))
      svg.push(text(ctx, x + (boxW - 1) / 2, startY + 3.5, stat.label, { size: LABEL_SIZE, anchor: 'middle', fill: palette.label, weight: 'bold' }))
      if (val !== '' && val !== undefined) {
        svg.push(text(ctx, x + (boxW - 1) / 2, startY + 9, String(val), { size: 6, anchor: 'middle', weight: 'bold' }))
      } else {
        svg.push(text(ctx, x + (boxW - 1) / 2, startY + 9, stat.range || '___', { size: SMALL_SIZE, anchor: 'middle', fill: palette.muted }))
      }
      if (stat.modifier) {
        const mod = val ? Math.floor((val - 10) / 2) : ''
        const modStr = mod !== '' ? (mod >= 0 ? `+${mod}` : String(mod)) : ''
        svg.push(text(ctx, x + (boxW - 1) / 2, startY + 12.5, modStr || 'mod', { size: SMALL_SIZE, anchor: 'middle', fill: palette.label }))
      }
      if (stat.secondaryLabel) {
        const sec = val && stat.secondaryFormula ? val + parseInt(stat.secondaryFormula) : ''
        svg.push(text(ctx, x + (boxW - 1) / 2, startY + 12.5, sec ? `${stat.secondaryLabel}: ${sec}` : stat.secondaryLabel, { size: SMALL_SIZE, anchor: 'middle', fill: palette.label }))
      }
      x += boxW
    }
    let height = boxH + HEADING_SIZE + 5
    // Figures worked out from the scores (AC, Initiative...) sit in a row of
    // labelled boxes under them. They were drawn only in the grid layout, so
    // every row-layout sheet left them off
    if (section.derived?.length) {
      const statsMap = buildStatsMap(section, values)
      const cellW = CONTENT_W / section.derived.length
      const rowY = startY + boxH + 3
      section.derived.forEach((d, i) => {
        const cx = i * cellW + cellW / 2
        const w = Math.min(cellW - 3, 30)
        svg.push(text(ctx, cx, rowY + LABEL_SIZE, d.label, { size: LABEL_SIZE, anchor: 'middle', fill: palette.label, weight: 'bold' }))
        svg.push(rect(ctx, cx - w / 2, rowY + 3.5, w, 6.5, { stroke: accent, strokeWidth: 0.3 }))
        const computed = values._stats ? evaluateFormula(d.formula, statsMap) : ''
        if (computed) svg.push(text(ctx, cx, rowY + 8, computed + (d.suffix || ''), { size: BODY_SIZE, anchor: 'middle' }))
      })
      height += 13
    }
    return { elements: svg, height }
  }

  // Grid layout
  const colW = CONTENT_W / 2
  let curY = startY
  for (let i = 0; i < stats.length; i++) {
    const stat = stats[i]
    const col = i % 2
    const row = Math.floor(i / 2)
    const sx = col * colW
    const sy = startY + row * 7
    svg.push(text(ctx, sx + 1, sy + 3, stat.label, { size: BODY_SIZE, weight: 'bold' }))
    svg.push(rect(ctx, sx + 20, sy, 12, 5.5))
    const val = values._stats ? values._stats[i] : ''
    if (val) svg.push(text(ctx, sx + 26, sy + 4, String(val), { size: BODY_SIZE, anchor: 'middle' }))
    curY = sy + 7
  }

  if (section.derived) {
    const statsMap = buildStatsMap(section, values)
    curY += 3
    svg.push(text(ctx, 0, curY + BODY_SIZE, 'Derived', { size: LABEL_SIZE, fill: palette.label, weight: 'bold' }))
    curY += LINE_H
    for (const d of section.derived) {
      const computed = evaluateFormula(d.formula, statsMap)
      const suffix = d.suffix || ''
      svg.push(text(ctx, 1, curY + 3, d.label + ':', { size: BODY_SIZE, fill: palette.text }))
      svg.push(rect(ctx, 35, curY, 15, 5))
      if (computed) {
        svg.push(text(ctx, 42.5, curY + 3.8, computed + suffix, { size: BODY_SIZE, anchor: 'middle' }))
      }
      curY += 6
    }
  }

  return { elements: svg, height: curY - y + 2 }
}

function renderTrack(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Track'
  const max = typeof section.max === 'number' ? section.max : 10
  const style = section.style || 'boxes'
  const filled = values._trackValue || 0

  svg.push(text(ctx, 0, y + BODY_SIZE + 0.5, label, { size: BODY_SIZE, weight: 'bold' }))

  // Boxes start past the label: a fixed 30mm ran "Death Saving Throws" into them
  // (bold body text sets about 0.6 of its size per character)
  const startX = Math.max(30, label.length * BODY_SIZE * 0.6 + 3)
  const boxSize = 4
  const gap = 1.2

  if (style === 'boxes' || style === 'pips') {
    // Several tracks of the same length (Death Saves: successes and failures)
    // each get a row, with their label in front
    const tracks = section.tracks || 1
    const labels = section.labels || []
    const labelW = labels.length ? Math.max(...labels.map(l => l.length)) * SMALL_SIZE * 0.55 + 3 : 0
    const boxX = startX + labelW
    // A track longer than the row (or than section.perRow) wraps onto further rows
    const fits = Math.floor((CONTENT_W - boxX) / (boxSize + gap))
    const perRow = Math.min(section.perRow || fits, fits)
    const rows = Math.max(1, Math.ceil(max / perRow))
    for (let t = 0; t < tracks; t++) {
      const ty = y + t * rows * (boxSize + gap)
      if (labels[t]) svg.push(text(ctx, startX, ty + BODY_SIZE + 0.5, labels[t], { size: SMALL_SIZE, fill: palette.label }))
      for (let i = 0; i < max; i++) {
        const bx = boxX + (i % perRow) * (boxSize + gap)
        const by = ty + Math.floor(i / perRow) * (boxSize + gap)
        const on = t === 0 && i < filled
        if (style === 'pips') {
          const cx = bx + boxSize / 2
          const cy = by + boxSize / 2 + 0.5
          svg.push(el('circle', { cx, cy, r: boxSize / 2 - 0.3, fill: on ? accent : 'none', stroke: accent, 'stroke-width': 0.3 }))
        } else {
          svg.push(rect(ctx, bx, by + 0.5, boxSize, boxSize, { fill: on ? accent : 'none', stroke: accent, strokeWidth: 0.3 }))
        }
      }
    }
    return { elements: svg, height: tracks * rows * (boxSize + gap) - gap + 3 }
  }

  // Numbered style
  const min = section.min || 0
  const range = max - min
  const numW = Math.min((CONTENT_W - startX) / (range + 1), 5.5)
  // A blank sheet circles nothing: with no value the track used to fall back
  // to 0 and circle it. section.signed prints +1, +2 (Masks Labels run -2 to +3)
  const hasValue = values._trackValue !== undefined && values._trackValue !== ''
  for (let i = min; i <= max; i++) {
    const nx = startX + (i - min) * numW
    const shown = section.signed && i > 0 ? `+${i}` : String(i)
    const isCurrent = hasValue && i === filled
    if (isCurrent) {
      svg.push(el('circle', { cx: nx + numW / 2, cy: y + 3, r: 2.5, fill: accent }))
      svg.push(text(ctx, nx + numW / 2, y + 4, shown, { size: SMALL_SIZE, anchor: 'middle', fill: '#fff', weight: 'bold' }))
    } else {
      svg.push(text(ctx, nx + numW / 2, y + 4, shown, { size: SMALL_SIZE, anchor: 'middle', fill: palette.muted }))
    }
  }
  return { elements: svg, height: 7 }
}

function renderInventory(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Inventory'
  const slots = typeof section.slots === 'number' ? section.slots : 10
  const model = section.model || 'slots'

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  if (model === 'location' && section.sections) {
    for (const sub of section.sections) {
      svg.push(text(ctx, 1, curY + BODY_SIZE, sub.label, { size: BODY_SIZE, weight: 'bold', fill: palette.label }))
      curY += LINE_H
      const count = sub.slots || 2
      for (let i = 0; i < count; i++) {
        svg.push(line(ctx, 8, curY + 3, CONTENT_W - 2, curY + 3))
        const item = values._inventory?.[sub.label]?.[i]
        if (item) svg.push(text(ctx, 9, curY + 2.5, item, { size: BODY_SIZE }))
        curY += LINE_H
      }
    }
  } else if (model === 'abstract') {
    const lines = section.lines || 8
    for (let i = 0; i < lines; i++) {
      svg.push(line(ctx, 1, curY + 3.5, CONTENT_W - 2, curY + 3.5))
      curY += LINE_H
    }
  } else {
    const displaySlots = Math.min(slots, 20)
    const columns = section.columns || ['Item']
    const hasWeight = columns.includes('Weight') || columns.includes('Slots')
    for (let i = 0; i < displaySlots; i++) {
      svg.push(text(ctx, 1, curY + BODY_SIZE, `${i + 1}.`, { size: SMALL_SIZE, fill: palette.muted }))
      svg.push(line(ctx, 6, curY + 3.5, hasWeight ? CONTENT_W - 18 : CONTENT_W - 2, curY + 3.5))
      if (hasWeight) svg.push(rect(ctx, CONTENT_W - 15, curY + 0.5, 13, 4))
      const item = values._inventory?.items?.[i]
      if (item) svg.push(text(ctx, 7, curY + BODY_SIZE, item, { size: BODY_SIZE }))
      curY += LINE_H
    }
  }

  return { elements: svg, height: curY - y + 1 }
}

function renderList(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'List'
  const count = section.count || 6
  const style = section.style || 'lined'

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  if (section.columns && Array.isArray(section.columns)) {
    const cols = section.columns
    const perRow = Math.min(cols.length, 4)
    const colW = CONTENT_W / perRow
    const rows = Math.ceil(cols.length / perRow)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < perRow; col++) {
        const idx = row * perRow + col
        if (idx >= cols.length) break
        const cx = col * colW
        svg.push(text(ctx, cx + 1, curY + LABEL_SIZE, cols[idx], { size: LABEL_SIZE, fill: palette.label }))
        const val = values._list?.[cols[idx]]
        if (val) svg.push(text(ctx, cx + 1, curY + LABEL_SIZE + BODY_SIZE + 1.5, val, { size: BODY_SIZE }))
        svg.push(line(ctx, cx + 1, curY + LABEL_SIZE + BODY_SIZE + 3, cx + colW - 2, curY + LABEL_SIZE + BODY_SIZE + 3))
      }
      curY += LABEL_SIZE + BODY_SIZE + 5
    }
    return { elements: svg, height: curY - y + 1 }
  }

  if (section.items && Array.isArray(section.items)) {
    const checked = values._checked || []
    // style 'plain' prints the items as reference lines, with nothing to tick
    const plain = section.style === 'plain'
    for (let i = 0; i < section.items.length; i++) {
      const isChecked = checked.includes(i)
      if (!plain) svg.push(rect(ctx, 1, curY + 0.5, 3.5, 3.5, { fill: isChecked ? accent : 'none', strokeWidth: 0.25 }))
      svg.push(text(ctx, plain ? 1 : 6, curY + BODY_SIZE, section.items[i], { size: BODY_SIZE }))
      curY += LINE_H
    }
    return { elements: svg, height: curY - y + 1 }
  }

  for (let i = 0; i < count; i++) {
    if (style === 'checkbox') {
      svg.push(rect(ctx, 1, curY + 0.5, 3.5, 3.5, { strokeWidth: 0.25 }))
      svg.push(line(ctx, 6, curY + 3.5, CONTENT_W - 2, curY + 3.5))
    } else if (style === 'numbered') {
      svg.push(text(ctx, 1, curY + BODY_SIZE, `${i + 1}.`, { size: SMALL_SIZE, fill: palette.muted }))
      svg.push(line(ctx, 6, curY + 3.5, CONTENT_W - 2, curY + 3.5))
    } else {
      svg.push(line(ctx, 1, curY + 3.5, CONTENT_W - 2, curY + 3.5))
    }
    const val = values._listItems?.[i]
    if (val) svg.push(text(ctx, style === 'checkbox' || style === 'numbered' ? 6 : 2, curY + BODY_SIZE, val, { size: BODY_SIZE }))
    curY += LINE_H
  }

  return { elements: svg, height: curY - y + 1 }
}

function renderProgress(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Progress'
  const tracks = section.tracks || 1
  const boxes = section.boxes || 10
  const ticks = section.ticks || 4

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  for (let t = 0; t < tracks; t++) {
    const trackData = values._progress?.[t]
    if (section.fields?.includes('title')) {
      svg.push(text(ctx, 1, curY + BODY_SIZE, 'Title:', { size: LABEL_SIZE, fill: palette.label }))
      svg.push(line(ctx, 12, curY + 3.5, CONTENT_W * 0.6, curY + 3.5))
      if (trackData?.title) svg.push(text(ctx, 13, curY + 2.8, trackData.title, { size: BODY_SIZE }))
      if (section.ranks) {
        svg.push(text(ctx, CONTENT_W * 0.62, curY + BODY_SIZE, 'Rank:', { size: LABEL_SIZE, fill: palette.label }))
        svg.push(line(ctx, CONTENT_W * 0.72, curY + 3.5, CONTENT_W - 2, curY + 3.5))
        if (trackData?.rank) svg.push(text(ctx, CONTENT_W * 0.73, curY + 2.8, trackData.rank, { size: BODY_SIZE }))
      }
      curY += LINE_H + 1
    }

    const filledTicks = parseInt(trackData?.ticks) || 0
    const boxW = Math.min((CONTENT_W - 4) / boxes, 16)
    const boxH = boxW * 0.6
    for (let b = 0; b < boxes; b++) {
      const bx = 1 + b * (boxW + 0.5)
      const boxStartTick = b * ticks
      const boxFilledTicks = Math.min(Math.max(filledTicks - boxStartTick, 0), ticks)
      if (boxFilledTicks === ticks) {
        svg.push(rect(ctx, bx, curY, boxW, boxH, { fill: accent, strokeWidth: 0.25 }))
      } else {
        svg.push(rect(ctx, bx, curY, boxW, boxH, { strokeWidth: 0.25 }))
        if (boxFilledTicks > 0) {
          const fillW = (boxW / ticks) * boxFilledTicks
          svg.push(rect(ctx, bx, curY, fillW, boxH, { fill: accent + '66', strokeWidth: 0 }))
        }
      }
      if (ticks > 1) {
        for (let tk = 1; tk < ticks; tk++) {
          const tx = bx + (boxW / ticks) * tk
          svg.push(line(ctx, tx, curY, tx, curY + boxH, { stroke: palette.lineFaint, strokeWidth: 0.15 }))
        }
      }
    }
    curY += boxH + 3
  }

  return { elements: svg, height: curY - y + 1 }
}

function renderSkills(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Skills'
  const skills = section.skills || []
  const model = section.model || 'proficiency'

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  const rowH = 4.2
  const colW = CONTENT_W / 2

  // section.boxLabels names the two boxes of the ranks model (GUMSHOE: Rating, Pool)
  if (model !== 'proficiency' && section.boxLabels) {
    for (const col of [0, 1]) {
      section.boxLabels.slice(0, 2).forEach((boxLabel, b) => {
        svg.push(text(ctx, col * colW + colW - 14.5 + b * 8, curY + LABEL_SIZE, boxLabel, { size: LABEL_SIZE, anchor: 'middle', fill: palette.label }))
      })
    }
    curY += LABEL_SIZE + 1.5
  }

  for (let i = 0; i < skills.length; i++) {
    const skill = skills[i]
    const col = i % 2
    const row = Math.floor(i / 2)
    const sx = col * colW
    const sy = curY + row * rowH

    const skillVal = values._skillValues?.[i] || ''
    if (model === 'proficiency') {
      const filled = skillVal ? accent : 'none'
      svg.push(el('circle', { cx: sx + 2, cy: sy + 2, r: 1.3, fill: filled, stroke: palette.stroke, 'stroke-width': 0.25 }))
      svg.push(text(ctx, sx + 5, sy + BODY_SIZE, skill.stat ? `${skill.name} (${skill.stat})` : skill.name, { size: SMALL_SIZE }))
      if (skillVal) svg.push(text(ctx, sx + colW - 8, sy + BODY_SIZE, skillVal, { size: SMALL_SIZE, anchor: 'end' }))
    } else {
      // A skill with no name is a write-in row, for systems that leave the list to the game
      if (skill.name) svg.push(text(ctx, sx + 1, sy + BODY_SIZE, skill.name, { size: SMALL_SIZE }))
      else svg.push(line(ctx, sx + 1, sy + 3.6, sx + colW - 20, sy + 3.6))
      svg.push(rect(ctx, sx + colW - 18, sy, 7, 3.8, { strokeWidth: 0.2 }))
      if (skillVal) svg.push(text(ctx, sx + colW - 14.5, sy + 3, skillVal, { size: SMALL_SIZE, anchor: 'middle' }))
      svg.push(rect(ctx, sx + colW - 10, sy, 7, 3.8, { strokeWidth: 0.2 }))
    }
  }

  const totalRows = Math.ceil(skills.length / 2)
  return { elements: svg, height: curY - y + totalRows * rowH + 2 }
}

function wrapText(text, maxChars) {
  if (!text) return []
  const wrapped = []
  for (const line of text.split('\n')) {
    if (line.length <= maxChars) { wrapped.push(line); continue }
    const words = line.split(' ')
    let current = ''
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars) {
        if (current) wrapped.push(current)
        current = word
      } else {
        current = (current + ' ' + word).trim()
      }
    }
    if (current) wrapped.push(current)
  }
  return wrapped
}

function renderNotes(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Notes'
  const lines = section.lines || 4

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  const noteText = values._notes || ''
  const maxCharsPerLine = Math.floor(CONTENT_W / (BODY_SIZE * 0.55))
  const noteLines = wrapText(noteText, maxCharsPerLine)

  for (let i = 0; i < lines; i++) {
    svg.push(line(ctx, 1, curY + 3.5, CONTENT_W - 2, curY + 3.5))
    if (noteLines[i]) {
      svg.push(text(ctx, 2, curY + 2.8, noteLines[i], { size: BODY_SIZE }))
    }
    curY += LINE_H
  }

  return { elements: svg, height: curY - y + 1 }
}

function renderAssets(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Assets'
  const count = section.count || 3
  const abilitiesPerAsset = section.abilities_per_asset || 3

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  const cardW = (CONTENT_W - (count - 1) * 2) / count
  const cardH = 8 + abilitiesPerAsset * 5

  for (let i = 0; i < count; i++) {
    const cx = i * (cardW + 2)
    svg.push(rect(ctx, cx, curY, cardW, cardH, { stroke: accent, strokeWidth: 0.3 }))
    const assetName = values._assetNames?.[i]
    const catLabel = section.categories?.[i] || `Asset ${i + 1}`
    svg.push(text(ctx, cx + 2, curY + 3.5, assetName || catLabel, { size: LABEL_SIZE, fill: assetName ? palette.text : palette.label, weight: assetName ? 'bold' : 'normal' }))
    svg.push(line(ctx, cx + 1, curY + 5, cx + cardW - 1, curY + 5, { stroke: palette.lineFaint }))
    for (let a = 0; a < abilitiesPerAsset; a++) {
      const ay = curY + 6 + a * 5
      svg.push(rect(ctx, cx + 2, ay + 0.5, 3, 3, { strokeWidth: 0.2 }))
      svg.push(line(ctx, cx + 6, ay + 3, cx + cardW - 2, ay + 3, { stroke: palette.lineLight }))
    }
  }

  return { elements: svg, height: cardH + HEADING_SIZE + 5 }
}

function renderChoices(section, values, y, ctx) {
  const { theme, palette } = ctx
  const svg = []
  const accent = theme.accent || '#8d2e2e'
  const label = section.label || 'Choice'

  svg.push(text(ctx, 0, y + HEADING_SIZE, label, { size: HEADING_SIZE - 1, weight: 'bold', fill: accent }))
  let curY = y + HEADING_SIZE + 3

  const options = section.options || []
  const chosen = values._choice || null

  for (const opt of options) {
    const optLabel = opt.label || opt
    const isChosen = chosen && (chosen.label === optLabel || chosen === optLabel)
    svg.push(el('circle', { cx: 3, cy: curY + 2, r: 1.5, fill: isChosen ? accent : 'none', stroke: accent, 'stroke-width': 0.3 }))
    svg.push(text(ctx, 6, curY + BODY_SIZE, optLabel, { size: BODY_SIZE, weight: isChosen ? 'bold' : 'normal' }))
    curY += LINE_H
  }

  return { elements: svg, height: curY - y + 1 }
}

export const CORE_SECTIONS = {
  header: renderHeader,
  stats: renderStats,
  track: renderTrack,
  inventory: renderInventory,
  list: renderList,
  progress: renderProgress,
  skills: renderSkills,
  notes: renderNotes,
  assets: renderAssets,
  choices: renderChoices,
  extras: renderNotes,
}
