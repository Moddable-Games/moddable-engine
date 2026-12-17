// What an embedded game draws. An embed (`?embed=1`) leaves both sidebars out,
// so anything a move needs has to sit with the board instead. Twice something
// lived only in a sidebar and every game that needed it could not be played
// embedded: the hand of a drop game (engine#211), then the buttons that roll,
// bet, bid, pass and draw (engine#232, 76 variants in 19 families).
//
// js/game-play.js places these panels with the board from this list, and
// js/__tests__/embed-playable.test.js reads it to decide which moves an
// embedded player can make. Take a panel out of this list and that test names
// every variant that can no longer be played.
export const EMBED_PANELS = Object.freeze(['hand', 'actions'])

// Buttons the full page adds to every game that an embed leaves out. The page
// hosting the embed starts, undoes and resigns games through the bridge, and
// three buttons under every chess board would cost the board its room.
const OMITTED = new Set(['resign'])

// The actions an embed shows, from those the page would show.
export function embedActions(actions) {
  return actions.filter(action => !OMITTED.has(String(action).split(' ')[0]))
}
