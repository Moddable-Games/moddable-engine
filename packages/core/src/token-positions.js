/**
 * One reader and one writer for token positions on a track.
 *
 * A track game with one token per seat keeps those tokens in a list of
 * positions, not in cells, and writes them as `pos-11:p0,pos-1:p1`: the square
 * each seat stands on. The serialiser wrote that string and the renderer read
 * it, but the plugin that plays the game never did, so a game created from a
 * written position put every token back on the start square (engine#202).
 *
 * A square may also hold things a seat owns there: the houses of the
 * Landlord's Game. They follow the tokens as `pos-6:h1x2`, seat 1 holding two
 * on square 6, and are drawn from the set's `h<seat>` piece.
 */

const TOKEN = /^pos-(\d+):p(\d+)$/
const HOLDING = /^pos-(\d+):h(\d+)x(\d+)$/

// `holdings` is `[{ pos, seat, count }]`, written in square order.
export function writeTokenPositions(positions, holdings = []) {
  const tokens = positions.map((pos, seat) => `pos-${pos}:p${seat}`)
  const held = [...holdings].filter(h => h.count > 0).sort((a, b) => a.pos - b.pos || a.seat - b.seat)
    .map(({ pos, seat, count }) => `pos-${pos}:h${seat}x${count}`)
  return [...tokens, ...held].join(',')
}

// Whether a setup string is written in this notation at all.
export function isTokenPositions(setup) {
  return typeof setup === 'string' && TOKEN.test(setup.split(',')[0].trim())
}

// `[{ square: 'pos-11', pos: 11, seat: 0 }, ...]`, in the order written.
// Entries that are not tokens are skipped.
export function readTokenPositions(setup) {
  if (typeof setup !== 'string') return []
  const tokens = []
  for (const entry of setup.split(',')) {
    const match = TOKEN.exec(entry.trim())
    if (match) tokens.push({ square: `pos-${match[1]}`, pos: Number(match[1]), seat: Number(match[2]) })
  }
  return tokens
}

// `[{ square: 'pos-6', pos: 6, seat: 1, count: 2 }, ...]`: what each seat
// holds on a square. Entries that are not holdings are skipped.
export function readTrackHoldings(setup) {
  if (typeof setup !== 'string') return []
  const held = []
  for (const entry of setup.split(',')) {
    const match = HOLDING.exec(entry.trim())
    if (match) held.push({ square: `pos-${match[1]}`, pos: Number(match[1]), seat: Number(match[2]), count: Number(match[3]) })
  }
  return held
}
