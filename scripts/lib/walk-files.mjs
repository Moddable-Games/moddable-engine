// Every file under a directory, for the repo checks: directories named in
// `skip` are not entered, and a file is kept when `keep(name)` says so.
import { readdirSync, existsSync } from 'fs'
import { join } from 'path'

export function walkFiles(dir, { skip = ['node_modules', '.git'], keep = () => true } = {}) {
  const results = []
  const walk = (d) => {
    if (!existsSync(d)) return
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (skip.includes(entry.name)) continue
      const full = join(d, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (keep(entry.name)) results.push(full)
    }
  }
  walk(dir)
  return results
}
