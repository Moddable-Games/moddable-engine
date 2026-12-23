import { searchEntities, filterByCategory, paginateResults, getCategoryDataType, resolveDisplay, normalizeOracleEntries } from '../src/entity-search.js'
import { rollOracle, rollRecipe, getOracleEntries, rollTable, rowRange } from '../src/oracle-roll.js'
import { createRng } from '../../core/index.js'
import { getCardData, getCardFields, interpolate, getField, TRANSFORMS } from '../src/card-data.js'
import { resolveLink } from '../src/link-resolver.js'
import { resolveDataUrl, loadCategoryData, loadManifest } from '../src/manifest.js'

const MOCK_MANIFEST = {
  label: 'Test RPG',
  dataPath: 'games/test/data/',
  // b5208f4 moved rules.moddable.games off dist/ and updated the assertions
  // below but not this fixture, so the two halves of the test disagreed.
  rulesUrl: 'test/',
  categories: [
    { id: 'spells', label: 'Spells', file: 'spells.json', searchFields: ['name', 'school'], color: '#7b5ea7' },
    { id: 'monsters', label: 'Monsters', file: 'monsters.json', searchFields: ['name'], color: '#c62828',
      tag: { field: 'cr', prefix: 'CR ' },
      linkPath: 'monsters/{name|kebabCase}' },
    { id: 'oracles', label: 'Oracles', file: 'oracles.json', dataType: 'oracle', displayField: 'result', color: '#f59e0b' },
  ],
  cardFields: {
    spells: { title: '{name}', meta: ['Level {level} {school}'], description: 'desc' },
    monsters: { title: '{name}', meta: ['CR {cr}'], stats: 'HP {hp}, AC {ac}', tags: 'traits' },
  },
}

const MOCK_DATA = {
  spells: [
    { name: 'Fireball', level: 3, school: 'evocation', desc: 'A bright streak flashes...' },
    { name: 'Shield', level: 1, school: 'abjuration', desc: 'An invisible barrier...' },
    { name: 'Fire Bolt', level: 0, school: 'evocation', desc: 'A mote of fire...' },
  ],
  monsters: [
    { name: 'Dragon', cr: 15, hp: 256, ac: 19, traits: ['flying', 'breath weapon'] },
    { name: 'Goblin', cr: 0.25, hp: 7, ac: 15, traits: ['nimble escape'] },
  ],
  oracles: [
    { name: 'Action', entries: [
      { result: 'Advance', min: 1, max: 25 },
      { result: 'Bolster', min: 26, max: 50 },
      { result: 'Create', min: 51, max: 75 },
      { result: 'Destroy', min: 76, max: 100 },
    ]},
  ],
}

function createMockRng(values) {
  let idx = 0
  return { nextInt: (min, max) => values[idx++ % values.length] }
}

describe('entity-search', () => {
  test('searchEntities finds by name', () => {
    const result = searchEntities(MOCK_MANIFEST, MOCK_DATA, { query: 'fire' })
    expect(result.total).toBe(2)
    expect(result.results.map(r => r.item.name)).toContain('Fireball')
    expect(result.results.map(r => r.item.name)).toContain('Fire Bolt')
  })

  test('searchEntities filters by category', () => {
    const result = searchEntities(MOCK_MANIFEST, MOCK_DATA, { query: 'fire', category: 'spells' })
    expect(result.total).toBe(2)
  })

  test('searchEntities with no query returns category contents', () => {
    const result = searchEntities(MOCK_MANIFEST, MOCK_DATA, { category: 'monsters' })
    expect(result.total).toBe(2)
  })

  test('searchEntities paginates', () => {
    const result = searchEntities(MOCK_MANIFEST, MOCK_DATA, { category: 'spells', page: 1, pageSize: 2 })
    expect(result.results.length).toBe(2)
    expect(result.pages).toBe(2)
    expect(result.total).toBe(3)
  })

  test('searchEntities searches oracle tables', () => {
    const result = searchEntities(MOCK_MANIFEST, MOCK_DATA, { query: 'destroy' })
    expect(result.total).toBe(1)
    expect(result.results[0].item.result).toBe('Destroy')
  })

  test('filterByCategory returns all items', () => {
    const items = filterByCategory(MOCK_MANIFEST, MOCK_DATA, 'spells')
    expect(items.length).toBe(3)
  })

  test('filterByCategory returns oracle entries normalized', () => {
    const items = filterByCategory(MOCK_MANIFEST, MOCK_DATA, 'oracles')
    expect(items.length).toBe(4)
    expect(items[0].min).toBe(1)
    expect(items[0].result).toBe('Advance')
  })

  test('paginateResults handles edge cases', () => {
    const result = paginateResults([], 1, 10)
    expect(result.total).toBe(0)
    expect(result.pages).toBe(0)
  })
})

describe('oracle-roll', () => {
  test('rollOracle returns entry matching roll', () => {
    const rng = createMockRng([50])
    const result = rollOracle(MOCK_DATA, 'oracles', rng)
    expect(result.result).toBe('Bolster')
    expect(result.roll).toBe(50)
  })

  test('rollOracle returns null for empty category', () => {
    const rng = createMockRng([1])
    const result = rollOracle(MOCK_DATA, 'nonexistent', rng)
    expect(result).toBeNull()
  })

  test('getOracleEntries normalizes entries', () => {
    const entries = getOracleEntries(MOCK_DATA, 'oracles')
    expect(entries.length).toBe(4)
    expect(entries[0]._tableName).toBe('Action')
  })

  test('each entry says which table it came from, by name and by id', () => {
    const data = { oracles: [{ id: 'act', name: 'Action', entries: ['Advance'] }, { id: 'theme', entries: ['Hope'] }] }
    expect(getOracleEntries(data, 'oracles')).toEqual([
      { result: 'Advance', min: 1, max: 1, _tableName: 'Action', _tableId: 'act' },
      { result: 'Hope', min: 1, max: 1, _tableId: 'theme' },
    ])
  })

  test('rollRecipe rolls multiple tables', () => {
    const multiData = {
      action: [{ name: 'Action', entries: [{ result: 'Advance', min: 1, max: 100 }] }],
      theme: [{ name: 'Theme', entries: [{ result: 'Hope', min: 1, max: 100 }] }],
    }
    const recipe = { name: 'Scene', description: 'A scene', tables: ['action', 'theme'] }
    const rng = createMockRng([50, 50])
    const result = rollRecipe(recipe, multiData, rng)
    expect(result.recipe).toBe('Scene')
    expect(result.results.action.result).toBe('Advance')
    expect(result.results.theme.result).toBe('Hope')
  })
})

describe('card-data', () => {
  test('getCardData builds structured card', () => {
    const card = getCardData(MOCK_DATA.spells[0], MOCK_MANIFEST.categories[0], MOCK_MANIFEST)
    expect(card.title).toBe('Fireball')
    expect(card.meta).toContain('Level 3 evocation')
    expect(card.description).toBe('A bright streak flashes...')
  })

  test('getCardData with stats and tags', () => {
    const card = getCardData(MOCK_DATA.monsters[0], MOCK_MANIFEST.categories[1], MOCK_MANIFEST)
    expect(card.title).toBe('Dragon')
    expect(card.stats).toBe('HP 256, AC 19')
    expect(card.tags).toEqual(['flying', 'breath weapon'])
  })

  test('interpolate resolves template fields', () => {
    expect(interpolate('{name} lvl {level}', { name: 'Zap', level: 5 })).toBe('Zap lvl 5')
  })

  test('interpolate applies transforms', () => {
    expect(interpolate('{name|kebabCase}', { name: 'Fire Ball' })).toBe('fire-ball')
    expect(interpolate('{name|lowercase}', { name: 'HELLO' })).toBe('hello')
    expect(interpolate('{level|levelSlug}', { level: 0 })).toBe('cantrips')
    expect(interpolate('{level|levelSlug}', { level: 3 })).toBe('level-3')
  })

  test('getField handles nested paths', () => {
    expect(getField({ a: { b: { c: 42 } } }, 'a.b.c')).toBe(42)
  })

  test('getField handles array bracket notation', () => {
    expect(getField({ items: [{ name: 'first' }] }, 'items[0].name')).toBe('first')
  })

  test('TRANSFORMS alphaGroup', () => {
    expect(TRANSFORMS.alphaGroup('Aardvark')).toBe('a-c')
    expect(TRANSFORMS.alphaGroup('Zebra')).toBe('v-z')
    expect(TRANSFORMS.alphaGroup('Magic')).toBe('m-o')
  })
})

describe('link-resolver', () => {
  test('resolveLink with linkPath template', () => {
    const link = resolveLink(
      MOCK_DATA.monsters[0],
      MOCK_MANIFEST.categories[1],
      MOCK_MANIFEST
    )
    expect(link).toBe('https://rules.moddable.games/test/monsters/dragon')
  })

  test('resolveLink falls back to rulesUrl', () => {
    const link = resolveLink(
      MOCK_DATA.spells[0],
      MOCK_MANIFEST.categories[0],
      MOCK_MANIFEST
    )
    expect(link).toBe('https://rules.moddable.games/test/')
  })

  test('resolveLink with custom base', () => {
    const link = resolveLink(
      MOCK_DATA.monsters[0],
      MOCK_MANIFEST.categories[1],
      MOCK_MANIFEST,
      'http://localhost:8080'
    )
    expect(link).toBe('http://localhost:8080/test/monsters/dragon')
  })
})

describe('manifest', () => {
  test('resolveDataUrl builds correct URL', () => {
    const url = resolveDataUrl(MOCK_MANIFEST, MOCK_MANIFEST.categories[0])
    expect(url).toBe('https://rules.moddable.games/games/test/data/spells.json')
  })

  test('resolveDataUrl with custom base', () => {
    const url = resolveDataUrl(MOCK_MANIFEST, MOCK_MANIFEST.categories[0], 'http://localhost')
    expect(url).toBe('http://localhost/games/test/data/spells.json')
  })
})

// ─── Contract for js/rpg-*.js view layers (issue #136 step 6) ──────────────
// These symbols were shadow copies in js/rpg-*.js. They are exported so the
// browser view layers can import them instead of re-declaring them.

describe('view-layer contract', () => {
  test('getCategoryDataType falls back category -> manifest -> entity', () => {
    expect(getCategoryDataType({ dataType: 'oracle' }, {})).toBe('oracle')
    expect(getCategoryDataType({}, { dataType: 'table' })).toBe('table')
    expect(getCategoryDataType({}, {})).toBe('entity')
  })

  test('resolveDisplay applies pipe transforms in templates', () => {
    const item = { name: 'Fire Ball', level: 0 }
    expect(resolveDisplay(item, '{name|kebabCase}')).toBe('fire-ball')
    expect(resolveDisplay(item, '{level|levelSlug}')).toBe('cantrips')
  })

  test('resolveDisplay keeps falsy-but-present values', () => {
    expect(resolveDisplay({ level: 0 }, '{level}')).toBe('0')
  })

  test('resolveDisplay handles plain paths and no displayField', () => {
    expect(resolveDisplay({ name: 'Zap' }, 'name')).toBe('Zap')
    expect(resolveDisplay({ result: 'Advance' }, null)).toBe('Advance')
  })

  test('normalizeOracleEntries falls back to table id for _tableName', () => {
    const entries = normalizeOracleEntries([{ id: 'dungeon-purpose', entries: [{ result: 'Vault' }] }])
    expect(entries[0]._tableName).toBe('dungeon-purpose')
  })

  test('getCardFields resolves category, per-category and flat manifest shapes', () => {
    expect(getCardFields({ cardFields: { title: 'a' } }, {})).toEqual({ title: 'a' })
    expect(getCardFields({ id: 'spells' }, { cardFields: { spells: { title: 'b' } } })).toEqual({ title: 'b' })
    expect(getCardFields({ id: 'x' }, { cardFields: { title: 'c' } })).toEqual({ title: 'c' })
    expect(getCardFields({ id: 'x' }, {})).toBeNull()
  })
})

describe('manifest loading', () => {
  const okFetcher = (payload) => async () => ({ ok: true, json: async () => payload })

  test('loadCategoryData tolerates a category with no arrayKey', async () => {
    const manifest = { dataPath: 'games/test/data/', categories: [{ id: 'spells', file: 'spells.json' }] }
    const data = await loadCategoryData(manifest, {
      rulesBase: 'https://example.test',
      fetcher: okFetcher({ data: [{ name: 'Fireball' }] }),
    })
    expect(data.spells).toEqual([{ name: 'Fireball' }])
  })

  test('loadCategoryData extracts through arrayKey when present', async () => {
    const manifest = { dataPath: 'd/', categories: [{ id: 'spells', file: 's.json', arrayKey: 'tables[0].entries' }] }
    const data = await loadCategoryData(manifest, {
      rulesBase: 'https://example.test',
      fetcher: okFetcher({ tables: [{ entries: [{ name: 'Fireball' }] }] }),
    })
    expect(data.spells).toEqual([{ name: 'Fireball' }])
  })

  test('loadCategoryData lists records a file keys by id', async () => {
    const manifest = { dataPath: 'd/', categories: [{ id: 'moves', file: 'm.json', arrayKey: 'moves' }] }
    const data = await loadCategoryData(manifest, {
      rulesBase: 'https://example.test',
      fetcher: okFetcher({ moves: { face_danger: { name: 'Face Danger' }, endure_harm: { name: 'Endure Harm' } } }),
    })
    expect(data.moves).toEqual([{ name: 'Face Danger' }, { name: 'Endure Harm' }])
  })

  test('loadManifest builds the rules URL and returns null on a bad response', async () => {
    const seen = []
    const manifest = await loadManifest('cairn', {
      rulesBase: 'https://rules.example',
      fetcher: async (url) => { seen.push(url); return { ok: true, json: async () => ({ label: 'Cairn' }) } },
    })
    expect(seen[0]).toBe('https://rules.example/games/cairn/rpg-manifest.json')
    expect(manifest.label).toBe('Cairn')

    const missing = await loadManifest('nope', { fetcher: async () => ({ ok: false }) })
    expect(missing).toBeNull()
  })
})

// engine#236. Rows below are copied from the Mausritter hub's data
// (moddable-rules games/mausritter/data, CC BY 4.0).
describe('oracle tables roll their own dice', () => {
  const REACTIONS = {
    id: 'reactions', name: 'Reactions', roll: '2d6',
    entries: [
      { roll: '2', result: 'Hostile. How have the mice angered them?' },
      { roll: '3-5', result: 'Unfriendly. How can they be appeased?' },
      { roll: '6-8', result: 'Unsure. What would win their trust?' },
      { roll: '9-11', result: 'Talkative. What can they trade?' },
      { roll: '12', result: 'Helpful. How can they help the mice?' },
    ],
  }
  const rolls = (values) => { let i = 0; return { nextInt: () => values[i++] } }

  test('a row reads "n", "a-b", "a+" and nothing for "-"', () => {
    expect(rowRange('6')).toEqual({ min: 6, max: 6 })
    expect(rowRange('6-8')).toEqual({ min: 6, max: 8 })
    expect(rowRange('10–11')).toEqual({ min: 10, max: 11 })
    expect(rowRange('12+')).toEqual({ min: 12, max: Infinity })
    expect(rowRange('-')).toBeNull()
  })

  test('2d6 is summed and read off the row ranges', () => {
    const r = rollTable(REACTIONS, rolls([3, 4]))
    expect(r.roll).toBe(7)
    expect(r.rolls).toEqual([7])
    expect(r.result).toBe('Unsure. What would win their trust?')
    expect(rollTable(REACTIONS, rolls([1, 1])).result).toMatch(/^Hostile/)
  })

  test('a 2d6 table comes out on its curve, not flat', () => {
    const rng = createRng(12345)
    const n = 6000
    let middle = 0, ends = 0
    for (let i = 0; i < n; i++) {
      const r = rollOracle({ reactions: [REACTIONS] }, 'reactions', rng)
      if (r.result.startsWith('Unsure')) middle++
      if (r.result.startsWith('Hostile') || r.result.startsWith('Helpful')) ends++
    }
    // 6-8 is 16 rolls in 36 (0.44); 2 or 12 is 2 in 36 (0.06). Flat would be 0.2 and 0.4.
    expect(middle / n).toBeGreaterThan(0.4)
    expect(middle / n).toBeLessThan(0.49)
    expect(ends / n).toBeLessThan(0.08)
  })

  test('d66 is a die for tens and a die for units', () => {
    const table = { roll: 'd66', entries: [{ roll: '11', creature: 'Fishermouse' }, { roll: '35', creature: 'Toad' }, { roll: '66', creature: 'Owl' }] }
    const r = rollTable(table, rolls([3, 5]))
    expect(r.roll).toBe(35)
    expect(r.result).toBe('Toad')
  })

  test('d6+d8: the d6 picks a row, and the d8 a sub-row only where there are sub-rows', () => {
    const DETAILS = {
      id: 'landmark-details', roll: 'd6+d8',
      entries: [
        { roll: '1', roll_d8: '-', result: 'Mouse settlement...' },
        { roll: '2', roll_d8: '1', result: 'Small mouse farm (What threatens their crops?)' },
        { roll: '2', roll_d8: '2', result: 'Noblemouse’s castle (What does it defend against?)' },
        { roll: '3', roll_d8: '3', result: 'Rat bandit hideout (Who do they prey on?)' },
      ],
    }
    const settlement = rollTable(DETAILS, rolls([1, 8]))
    expect(settlement.result).toBe('Mouse settlement...')
    expect(settlement.rolls).toEqual([1])
    const castle = rollTable(DETAILS, rolls([2, 2]))
    expect(castle.result).toMatch(/^Noblemouse/)
    expect(castle.rolls).toEqual([2, 2])
  })

  test('d6+ adds what the caller brings, and a total off the table reads its nearest row', () => {
    const GOVERNANCE = {
      roll: 'd6+',
      entries: [
        { roll: '2-3', result: 'Guided by village elders' },
        { roll: '4-5', result: 'Administered by a knight or lower-caste lord' },
        { roll: '12', result: 'Seat of baronial power' },
      ],
    }
    expect(rollTable(GOVERNANCE, rolls([6]), { modifier: 6 }).result).toBe('Seat of baronial power')
    expect(rollTable(GOVERNANCE, rolls([1]), { modifier: 2 }).result).toMatch(/^Guided/)
    // A d6 of 1 with nothing added is below the first row: it reads that row.
    expect(rollTable(GOVERNANCE, rolls([1])).result).toMatch(/^Guided/)
  })

  test('a procedure may roll other dice against a table: 2d6, keep the lowest', () => {
    const SIZE = { roll: 'd6', entries: [1, 2, 3, 4, 5, 6].map(n => ({ roll: String(n), result: `size ${n}` })) }
    const r = rollTable(SIZE, rolls([5, 2]), { dice: '2d6kl1' })
    expect(r.roll).toBe(2)
    expect(r.result).toBe('size 2')
  })

  test('a row of columns reads as its cells joined, or as the column asked for', () => {
    const LANDMARKS = { id: 'landmarks', roll: 'd20', entries: [{ roll: '1', countryside: 'Anthill', forest: 'Abandoned shack', river: 'Canal lock', human_town: 'Abandoned car' }] }
    expect(rollTable(LANDMARKS, rolls([1])).result).toBe('Anthill / Abandoned shack / Canal lock / Abandoned car')
    expect(rollTable(LANDMARKS, rolls([1]), { column: 'forest' }).result).toBe('Abandoned shack')
  })

  test('a hub data file is read by table id, and a table with no dice keeps the uniform pick', () => {
    const file = { tables: [REACTIONS] }
    expect(rollOracle(file, 'reactions', rolls([6, 6])).result).toMatch(/^Helpful/)
    const flat = { list: [{ name: 'List', entries: ['a', 'b', 'c'] }] }
    expect(rollOracle(flat, 'list', rolls([2])).result).toBe('b')
  })
})
