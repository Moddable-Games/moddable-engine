import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { startGame, applyMove, seatView, hashView } from '../../../play/src/session.js'
import { campaignDefinition } from '../index.js'
import { renderSheet } from '../../../rpg/index.js'

// engine#256, the proof of #31: one session in which a hexcrawl map is shared
// and each seat sees only its own character sheet. Mausritter declares both
// (generators.hexcrawl and chargen) in its manifest; nothing here, and nothing
// in the campaign plugin, knows it is Mausritter.
const RULES_ROOT = process.env.MODDABLE_RULES_DIR || join(process.cwd(), '..', 'moddable-rules', 'games')
const fetcher = async url => {
  const file = join(RULES_ROOT, url.replace(/^.*?\/games\//, ''))
  return existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false, status: 404 }
}
const GAME = 'mausritter'
const SEATS = 3
let definition
beforeAll(async () => {
  definition = await campaignDefinition(GAME, { seats: SEATS, fetcher, rulesBase: 'https://rules.test' })
})
const start = () => startGame(GAME, null, { definition, rngSeed: 11 })
const campaignOf = view => view.state.campaign

describe('a campaign session: a shared map, private sheets', () => {
  test('every seat sees the same map, as far as the party has gone', () => {
    const snapshot = start()
    const views = [0, 1, 2].map(seat => campaignOf(seatView(snapshot, seat, { definition })))
    expect(views[0].hexes).toHaveLength(25)
    expect(views[1].hexes).toEqual(views[0].hexes)
    expect(views[2].hexes).toEqual(views[0].hexes)
    // The party starts in the centre settlement; every other hex is unrolled to the table
    const known = views[0].hexes.filter(h => h.type !== 'unknown')
    expect(known.map(h => h.id)).toEqual([views[0].party])
    expect(known[0].settlement.name).toBeTruthy()
  })

  test('each seat sees its own character and no one else\'s', () => {
    const snapshot = start()
    const full = snapshot.store.campaign.characters
    expect(full).toHaveLength(SEATS)
    expect(full.every(c => c && c.sections.length > 0)).toBe(true)
    for (let seat = 0; seat < SEATS; seat++) {
      const view = seatView(snapshot, seat, { definition })
      const { characters } = campaignOf(view)
      expect(characters[seat]).toEqual(full[seat])
      characters.forEach((c, i) => { if (i !== seat) expect(c).toBeNull() })
      // Nothing of another seat's sheet travels in this seat's view
      const sent = JSON.stringify(view)
      for (let other = 0; other < SEATS; other++) {
        if (other !== seat) expect(sent).not.toContain(JSON.stringify(full[other].sections))
      }
    }
  })

  test('a seat\'s sheet is drawn from its state, and the three sheets differ', () => {
    const snapshot = start()
    const sheets = [0, 1, 2].map(seat => {
      const own = campaignOf(seatView(snapshot, seat, { definition })).characters[seat]
      return renderSheet(definition.plugins[GAME].chargen.block, { character: own }).join('\n')
    })
    expect(sheets[0]).toMatch(/^<svg/)
    expect(new Set(sheets).size).toBe(SEATS)
  })

  test('the party travels on its turn, and the table learns the hex it reaches', () => {
    const snapshot = start()
    const offered = seatView(snapshot, 0, { definition }).legalMoves
    expect(offered.length).toBeGreaterThan(0)
    expect(seatView(snapshot, 1, { definition }).legalMoves).toEqual([])
    expect(applyMove(GAME, null, snapshot, offered[0], { seat: 1, definition }).code).toBe('NOT_YOUR_TURN')

    const moved = applyMove(GAME, null, snapshot, offered[0], { seat: 0, definition })
    expect(moved.ok).toBe(true)
    expect(moved.status).toMatchObject({ over: false, toMove: 1 })
    for (let seat = 0; seat < SEATS; seat++) {
      const view = seatView(moved.snapshot, seat, { definition })
      const reached = campaignOf(view).hexes.find(h => h.id === offered[0].to)
      expect(reached.type).not.toBe('unknown')
      expect(reached.landmark || reached.settlement).toBeTruthy()
      expect(view.log).toEqual([{ ply: 1, seat: 0, move: offered[0] }])
    }
  })

  test('the same seed makes the same campaign, and a view hashes the same after a reload', () => {
    const a = start()
    expect(start()).toEqual(a)
    const reloaded = JSON.parse(JSON.stringify(a))
    expect(hashView(seatView(reloaded, 2, { definition }))).toBe(hashView(seatView(a, 2, { definition })))
  })

  test('tables changed under a running campaign stop it', () => {
    const snapshot = start()
    const changed = JSON.parse(JSON.stringify(definition))
    changed.plugins[GAME].hexcrawl.recipe.size = 4
    expect(() => seatView(snapshot, 0, { definition: changed })).toThrow(/rules of mausritter/)
  })
})
