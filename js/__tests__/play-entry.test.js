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
