import { readPath } from './data-path.js'
import { rulesDataStore, categoryPath } from './table-store.js'

export function resolveDataUrl(manifest, category, rulesBase = 'https://rules.moddable.games') {
  if (!category.file) return null
  return `${rulesBase}/${categoryPath(manifest, category)}`
}

export async function loadManifest(gameKey, opts = {}) {
  const { rulesBase = 'https://rules.moddable.games', fetcher = globalThis.fetch } = opts
  const url = `${rulesBase}/games/${gameKey}/rpg-manifest.json`
  const resp = await fetcher(url)
  if (!resp.ok) return null
  return resp.json()
}

// Every category's records, read through the rules data store, so a file
// character generation also reads is fetched once.
export async function loadCategoryData(manifest, opts = {}) {
  const { store = rulesDataStore(opts) } = opts
  const data = {}

  const loads = manifest.categories.map(async cat => {
    try {
      const json = await store.json(categoryPath(manifest, cat))
      const dataType = cat.dataType || manifest.dataType || 'entity'

      if (dataType === 'oracle' || dataType === 'table') {
        const raw = cat.arrayKey ? readPath(json, cat.arrayKey) : null
        const tables = raw
          ? (Array.isArray(raw) && raw[0] && raw[0].entries ? raw : [{ entries: raw }])
          : json.tables || [json]
        data[cat.id] = tables.map(t => ({
          ...t,
          entries: (t.entries || []).map((e, i) => {
            if (typeof e === 'string') return { result: e, min: i + 1, max: i + 1 }
            if (e.min == null) return { ...e, min: i + 1, max: i + 1 }
            return e
          }),
        }))
      } else {
        const extracted = cat.arrayKey ? readPath(json, cat.arrayKey) : null
        // Some files key their records by id ({ face_danger: {...} }) rather than listing them
        const records = extracted && !Array.isArray(extracted) && typeof extracted === 'object'
          ? Object.values(extracted)
          : extracted
        data[cat.id] = records || (Array.isArray(json) ? json : json.data || json.entries || [])
      }
    } catch {
      data[cat.id] = []
    }
  })

  await Promise.all(loads)
  return data
}
