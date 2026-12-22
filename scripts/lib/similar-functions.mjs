// Finds functions written more than once: in different files, with the same
// shape, whatever their names and variable names.
//
// The named checks in check-duplication.mjs each guard one thing that was
// consolidated once. They cannot see a copy of anything nobody listed, which
// is how six functions deciding who wins a trick accumulated in tableau
// without a single check failing. This reads every top-level function,
// replaces each identifier, string and number with a placeholder, and compares
// what is left as sets of four-token runs. Two functions whose runs overlap by
// at least the threshold (Jaccard) are the same algorithm written twice.
//
// Functions whose shape is linked, directly or through others, form a
// cluster. A cluster of n functions is n - 1 copies: one is the original, the
// rest should have called it.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const KEYWORDS = new Set(
  ('const let var if else for while do return of in new function async await yield ' +
   'true false null undefined continue break typeof instanceof switch case default ' +
   'throw try catch finally delete void class extends this super').split(' ')
)

const TOKEN = /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|===|!==|=>|&&|\|\||\?\?|\?\.|\.\.\.|[^\s\w]/g

const DEFAULTS = {
  threshold: 0.6, // Jaccard overlap of four-token runs that counts as a copy
  gram: 4,
  minLines: 5,    // shorter functions are too generic to compare usefully
}

function sourceFiles(root, dirs) {
  const files = []
  const walk = (dir) => {
    let entries
    try { entries = readdirSync(dir) } catch { return }
    for (const name of entries) {
      if (name === 'node_modules' || name === '__tests__' || name.startsWith('.')) continue
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.m?js$/.test(name)) files.push(full)
    }
  }
  for (const d of dirs) walk(join(root, d))
  return files.sort()
}

// Top-level functions only: a declaration at column 0 runs to the first line
// that is a lone closing brace.
function functionsIn(text) {
  const lines = text.split('\n')
  const found = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z0-9_$]+)/)
    if (!m) continue
    let end = i + 1
    while (end < lines.length && lines[end] !== '}') end++
    found.push({ name: m[1], line: i + 1, body: lines.slice(i + 1, end).join('\n') })
    i = end
  }
  return found
}

export function shapeOf(body, gram = DEFAULTS.gram) {
  const code = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
  const lines = code.split('\n').filter(l => l.trim().length > 2).length
  const tokens = (code.match(TOKEN) || []).map(t => {
    if (/^['"`]/.test(t)) return 'S'
    if (/^\d/.test(t)) return 'N'
    if (/^[A-Za-z_$]/.test(t) && !KEYWORDS.has(t)) return 'I'
    return t
  })
  const grams = new Set()
  for (let k = 0; k + gram <= tokens.length; k++) grams.add(tokens.slice(k, k + gram).join(' '))
  return { lines, grams }
}

export function similarity(a, b) {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a]
  if (!small.size) return 0
  let shared = 0
  for (const g of small) if (big.has(g)) shared++
  return shared / (a.size + b.size - shared)
}

// Returns { functions, clusters, copies }. Each cluster lists its members as
// { file, line, name }, and copies is the sum of (cluster size - 1).
export function findSimilarFunctions(root, dirs, options = {}) {
  const { threshold, gram, minLines } = { ...DEFAULTS, ...options }
  const fns = []
  for (const file of sourceFiles(root, dirs)) {
    const rel = relative(root, file)
    for (const fn of functionsIn(readFileSync(file, 'utf8'))) {
      const { lines, grams } = shapeOf(fn.body, gram)
      if (lines >= minLines) fns.push({ file: rel, line: fn.line, name: fn.name, grams })
    }
  }

  const parent = fns.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let a = 0; a < fns.length; a++) {
    for (let b = a + 1; b < fns.length; b++) {
      if (fns[a].file === fns[b].file) continue
      const sa = fns[a].grams.size, sb = fns[b].grams.size
      if (Math.min(sa, sb) / Math.max(sa, sb) < threshold) continue // Jaccard cannot reach it
      if (similarity(fns[a].grams, fns[b].grams) >= threshold) parent[find(a)] = find(b)
    }
  }

  const groups = new Map()
  fns.forEach((fn, i) => {
    const r = find(i)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push({ file: fn.file, line: fn.line, name: fn.name })
  })
  const clusters = [...groups.values()]
    .filter(g => g.length > 1)
    .sort((x, y) => y.length - x.length || x[0].file.localeCompare(y[0].file))
  const copies = clusters.reduce((n, g) => n + g.length - 1, 0)
  return { functions: fns.length, clusters, copies }
}
