import { readPath } from './data-path.js'

// Where an RPG's tables come from, in one place. Every tool that reads a
// game's data (the reference browser, character generation, the hexcrawl)
// names a table the same ways and fetches it through the same store, so a
// file two tools use is declared once and fetched once.
//
// A table reference names its file one of three ways:
//
//   { category: 'character-tables' }   a category of the game's manifest:
//                                      its file, and its arrayKey unless the
//                                      reference gives its own
//   { shared: 'names' }                a table every game may use, declared in
//                                      games/_shared/tables.json
//   { source: 'data/features.json' }   a file of the game's own, by path from
//                                      the game's folder
//
// and may add an `arrayKey` for the path to the rows inside that file.

const SHARED_TABLES = 'games/_shared/tables.json'

// One store per rules root and fetcher: a page's tools share their fetches.
const stores = new Map()

export function rulesDataStore({ rulesBase = 'https://rules.moddable.games', fetcher = globalThis.fetch } = {}) {
  let byBase = stores.get(fetcher)
  if (!byBase) stores.set(fetcher, (byBase = new Map()))
  if (byBase.has(rulesBase)) return byBase.get(rulesBase)

  const files = new Map()
  // A rules file by its path from the rules root, fetched once. A failed
  // fetch rejects, naming the URL and status, and is tried again next time.
  function json(path) {
    const url = `${rulesBase}/${path}`
    if (!files.has(url)) {
      const pending = Promise.resolve()
        .then(() => fetcher(url))
        .then(resp => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${url}`)
          return resp.json()
        })
      pending.catch(() => files.delete(url))
      files.set(url, pending)
    }
    return files.get(url)
  }

  const store = { rulesBase, json }
  byBase.set(rulesBase, store)
  return store
}

// The path from the rules root to a category's file.
// A hub's rpg-manifest.json, through the store
export function readManifest(store, gameKey) {
  return store.json(`games/${gameKey}/rpg-manifest.json`)
}

export function categoryPath(manifest, category) {
  return `${manifest.dataPath || ''}${category.file}`
}

function gamePath(gameKey, source) {
  const parts = []
  for (const part of `games/${gameKey}/${source}`.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

// Where a table reference's file is, and the path to its rows in it:
// { path, arrayKey }. Throws, naming the reference, when it points at a
// category or shared table that does not exist.
export async function resolveTableRef(store, gameKey, manifest, ref) {
  if (ref.category) {
    const category = (manifest?.categories || []).find(c => c.id === ref.category)
    if (!category) throw new Error(`${gameKey}: no category "${ref.category}" for a table to read`)
    return { path: categoryPath(manifest, category), arrayKey: ref.arrayKey ?? category.arrayKey }
  }
  if (ref.shared) {
    const shared = (await store.json(SHARED_TABLES))?.tables?.[ref.shared]
    if (!shared) throw new Error(`${gameKey}: no shared table "${ref.shared}" in ${SHARED_TABLES}`)
    return { path: `games/_shared/${shared.file}`, arrayKey: ref.arrayKey ?? shared.arrayKey }
  }
  const source = ref.source || ref.file
  if (!source) throw new Error(`${gameKey}: a table reference names no category, shared table or source`)
  return { path: gamePath(gameKey, source), arrayKey: ref.arrayKey }
}

// A reference's rows (or whatever its arrayKey reaches), or null when its
// file cannot be fetched.
export async function readTableRef(store, gameKey, manifest, ref) {
  const { path, arrayKey } = await resolveTableRef(store, gameKey, manifest, ref)
  const data = await store.json(path).catch(() => null)
  if (data == null) return null
  return arrayKey ? readPath(data, arrayKey) : data
}
