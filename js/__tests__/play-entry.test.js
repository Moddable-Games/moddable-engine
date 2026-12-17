import { opensHexMap, opensRpgTool } from '../play-entry.js'

// engine#209. The hex map games reached their generator page only when
// embedded, so /play/?game=nukes opened chess and there was no page to link to.
describe('the play page opens a hex map game as a map (engine#209)', () => {
  it.each(['nukes', 'twilight', 'colony', 'talisman', 'mongo', 'endless'])('?game=%s, not embedded', (game) => {
    expect(opensHexMap(`?game=${game}`)).toBe(true)
  })

  it('and still when embedded', () => {
    expect(opensHexMap('?embed=1&game=twilight&layout=hyper')).toBe(true)
  })

  it.each(['?game=chess', '?family=go&variant=standard', '?game=talisman-worlds', ''])('but %s is a game to play', (search) => {
    expect(opensHexMap(search)).toBe(false)
  })
})

// The rules site links every character sheet to ?game={rpg}&variant=character-sheet.
// Routed to the board-game player, each failed with "Unknown game family".
describe('the play page opens an RPG character sheet or reference in play.js', () => {
  it.each(['?game=fate-core&variant=character-sheet', '?game=dnd-5e&variant=reference'])('%s', (search) => {
    expect(opensRpgTool(search)).toBe(true)
  })

  it.each(['?game=chess&variant=standard', '?variant=character-sheet', ''])('but not %s', (search) => {
    expect(opensRpgTool(search)).toBe(false)
  })
})

// `mausritter` is a hex map generator and an RPG. The rules site links its
// character sheet and reference as ?game=mausritter&variant=..., and those
// opened the hexcrawl map once the generator was registered.
describe('an RPG tool asked for by name wins over a hex map of the same name', () => {
  it.each(['?game=mausritter&variant=character-sheet', '?game=mausritter&variant=reference', '?embed=1&game=mausritter&variant=reference'])('%s opens the RPG tool', (search) => {
    expect(opensRpgTool(search)).toBe(true)
    expect(opensHexMap(search)).toBe(false)
  })

  it('and ?game=mausritter alone is the map', () => {
    expect(opensHexMap('?game=mausritter')).toBe(true)
    expect(opensRpgTool('?game=mausritter')).toBe(false)
  })
})
