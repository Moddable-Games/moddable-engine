// Reading a value out of a rules data file by the path a manifest gives it
// (`arrayKey`). One reader for every caller: oracle categories, entity
// categories and character generation tables.
//
//   tables              data.tables
//   tables[0].entries   the first table's entries
//   skills[*].stunts    every skill's stunts, as one list
//   "" or nothing       the whole file
//
// A step that finds nothing ends the walk with undefined.

const STEP = /^([^[\]]*)((?:\[(?:\d+|\*)\])*)$/

function readStep(value, name, indexes) {
  let out = name ? value?.[name] : value
  for (const index of indexes) {
    if (out == null) return undefined
    if (index === '*') continue
    out = Array.isArray(out) ? out[Number(index)] : undefined
  }
  return out
}

export function readPath(data, path) {
  if (!path) return data
  const steps = String(path).split('.')
  let values = [data]
  let spread = false
  for (const step of steps) {
    const m = STEP.exec(step)
    if (!m) return undefined
    const indexes = [...m[2].matchAll(/\[(\d+|\*)\]/g)].map(i => i[1])
    const next = []
    for (const value of values) {
      const out = readStep(value, m[1], indexes)
      if (indexes.includes('*')) {
        spread = true
        if (Array.isArray(out)) next.push(...out)
      } else if (out !== undefined) {
        next.push(out)
      }
    }
    values = next
    if (!values.length) return spread ? [] : undefined
  }
  if (!spread) return values[0]
  return values.flatMap(v => (Array.isArray(v) ? v : [v]))
}
