// Browser consumers: packages/render/src/render-engine.js, packages/schema/src/produce-layout.js
export function buildCrossMap(rows, cols, castles, armHalf = 1) {
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null))
  const midR = Math.floor(rows / 2), midC = Math.floor(cols / 2), half = armHalf
  for (let r = 0; r < midR - half; r++) for (let c = midC - half; c <= midC + half; c++) grid[r][c] = 'floor'
  for (let r = midR + half + 1; r < rows; r++) for (let c = midC - half; c <= midC + half; c++) grid[r][c] = 'floor'
  for (let c = 0; c < midC - half; c++) for (let r = midR - half; r <= midR + half; r++) grid[r][c] = 'floor'
  for (let c = midC + half + 1; c < cols; c++) for (let r = midR - half; r <= midR + half; r++) grid[r][c] = 'floor'
  for (let r = midR - half; r <= midR + half; r++) for (let c = midC - half; c <= midC + half; c++) grid[r][c] = 'home'
  for (const [r, c] of castles) {
    if (r >= 0 && r < rows && c >= 0 && c < cols) grid[r][c] = 'castle'
  }
  return grid
}

// A board's cells as its `zones` declare them: every cell `fill`, then the
// voids taken out, then the cells named one by one, then a character map
// ('.' leaves a cell as it is). A `cross` generator draws the cross instead.
export function zoneCellMap(zones, rows, cols, fill) {
  if (zones && zones.generator === 'cross') return buildCrossMap(rows, cols, zones.castles || [], zones.armHalf)
  const map = Array.from({ length: rows }, () => Array(cols).fill(fill))
  if (!zones) return map
  if (zones.voids) {
    for (const [r, c] of zones.voids) {
      if (r >= 0 && r < rows && c >= 0 && c < cols) map[r][c] = null
    }
  }
  if (zones.cells) {
    for (const def of zones.cells) {
      const positions = Array.isArray(def.at[0]) ? def.at : [def.at]
      for (const [r, c] of positions) {
        if (r >= 0 && r < rows && c >= 0 && c < cols) map[r][c] = def.type
      }
    }
  }
  if (zones.map) {
    const lines = zones.map.trim().split('\n')
    for (let r = 0; r < lines.length && r < rows; r++) {
      for (let c = 0; c < lines[r].length && c < cols; c++) {
        if (lines[r][c] !== '.') map[r][c] = lines[r][c]
      }
    }
  }
  return map
}
