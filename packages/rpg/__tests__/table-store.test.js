import { rulesDataStore, resolveTableRef, loadCategoryData, loadChargenTables } from '../index.js'

// engine#255: every RPG tool reads a game's tables through one store, and a
// table reference names its file by category, shared table or source.

const FILES = {
  'games/demo/data/character.json': { tables: [{ name: 'Birthsign', roll: 'd6', entries: [{ roll: '1-6', result: 'Star' }] }] },
  'games/demo/data/features.json': { features: [{ name: 'Darkvision' }] },
  'games/_shared/tables.json': { tables: { names: { file: 'names.json', arrayKey: 'tables[0].entries' } } },
  'games/_shared/names.json': { tables: [{ name: 'First Names', entries: ['Ada', 'Bram'] }] },
}
const MANIFEST = {
  dataPath: 'games/demo/data/',
  categories: [{ id: 'character-tables', file: 'character.json', arrayKey: 'tables', dataType: 'table' }],
}

// A fetcher that counts what it is asked for. Each test makes its own, so
// each gets its own store.
function counting(files = FILES) {
  const asked = []
  const fetcher = async url => {
    const path = url.replace('https://rules.test/', '')
    asked.push(path)
    return path in files ? { ok: true, json: async () => files[path] } : { ok: false, status: 404 }
  }
  return { asked, opts: { rulesBase: 'https://rules.test', fetcher } }
}

describe('table references', () => {
  test('a category, a shared table and a source each find their file', async () => {
    const { opts } = counting()
    const store = rulesDataStore(opts)
    expect(await resolveTableRef(store, 'demo', MANIFEST, { category: 'character-tables' }))
      .toEqual({ path: 'games/demo/data/character.json', arrayKey: 'tables' })
    expect(await resolveTableRef(store, 'demo', MANIFEST, { shared: 'names' }))
      .toEqual({ path: 'games/_shared/names.json', arrayKey: 'tables[0].entries' })
    expect(await resolveTableRef(store, 'demo', MANIFEST, { source: '../_shared/names.json', arrayKey: 'tables' }))
      .toEqual({ path: 'games/_shared/names.json', arrayKey: 'tables' })
  })

  test('a reference to a category the manifest lacks says which', async () => {
    const { opts } = counting()
    await expect(resolveTableRef(rulesDataStore(opts), 'demo', MANIFEST, { category: 'nope' })).rejects.toThrow(/demo: no category "nope"/)
  })

  test('chargen tables read through categories, shared tables and sources', async () => {
    const { opts } = counting()
    const tables = {
      birthsign: { category: 'character-tables', pickMethod: 'rollPerTable', tables: ['Birthsign'] },
      names: { shared: 'names', pickMethod: 'random' },
      features: { source: 'data/features.json', arrayKey: 'features', pickMethod: 'random' },
    }
    const loaded = await loadChargenTables('demo', tables, { ...opts, manifest: MANIFEST })
    expect(loaded.birthsign[0].name).toBe('Birthsign')
    expect(loaded.names).toEqual(['Ada', 'Bram'])
    expect(loaded.features).toEqual([{ name: 'Darkvision' }])
  })
})

describe('one store per page', () => {
  test('a file the reference browser read is not fetched again for chargen', async () => {
    const { asked, opts } = counting()
    await loadCategoryData(MANIFEST, opts)
    await loadChargenTables('demo', { birthsign: { category: 'character-tables', pickMethod: 'random' } }, { ...opts, manifest: MANIFEST })
    expect(asked.filter(p => p === 'games/demo/data/character.json')).toHaveLength(1)
  })

  test('a failed fetch is tried again next time', async () => {
    const files = {}
    const { asked, opts } = counting(files)
    const store = rulesDataStore(opts)
    await expect(store.json('games/demo/late.json')).rejects.toThrow(/HTTP 404 from https:\/\/rules.test\/games\/demo\/late.json/)
    files['games/demo/late.json'] = { ok: true }
    await expect(store.json('games/demo/late.json')).resolves.toEqual({ ok: true })
    expect(asked).toEqual(['games/demo/late.json', 'games/demo/late.json'])
  })
})
