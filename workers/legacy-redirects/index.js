// Retires the two pre-engine sites. chess.moddable.games was the Moddable
// Chess Engine (moddable-chess) and hex.moddable.games the hex map generator
// (moddable-hexmaps); both are now part of the engine. Every address on
// either host answers with a permanent redirect to its closest engine page,
// so bookmarks, search results and old embeds land on the same game, and
// search engines move the old pages' standing to the new ones.

import { MCE_VARIANTS } from './mce-variants.js'

const ENGINE = 'https://engine.moddable.games'
const HEX_GAMES = new Set(['nukes', 'twilight', 'colony', 'talisman', 'mongo', 'endless'])

// Docs pages: old path -> engine page. Anything unlisted goes to the docs index.
const CHESS_DOCS = {
  'variants.html': '/docs/chess.html',
  'pieces.html': '/docs/pieces.html',
  'api.html': '/docs/sdk.html',
  'sdk-demo.html': '/docs/sdk.html',
  'board-generation.html': '/docs/topologies.html',
}
const HEX_DOCS = {
  '': '/docs/hexmaps.html',
  'guide.html': '/docs/hexmaps.html',
  'api.html': '/docs/hexmaps.html',
  'sdk-demo.html': '/docs/sdk.html',
}

/** Where an old chess.moddable.games address now lives. */
export function chessTarget(url) {
  const path = url.pathname
  if (path.startsWith('/play')) {
    const target = new URL('/play/', ENGINE)
    target.searchParams.set('family', 'chess')
    const variant = MCE_VARIANTS[url.searchParams.get('variant')]
    if (variant && variant !== 'standard') target.searchParams.set('variant', variant)
    for (const keep of ['embed', 'bg']) if (url.searchParams.has(keep)) target.searchParams.set(keep, url.searchParams.get(keep))
    return target.href
  }
  if (path.startsWith('/docs')) {
    const page = path.replace(/^\/docs\/?/, '')
    if (/^guide/.test(page)) return ENGINE + '/docs/chess.html'
    return ENGINE + (CHESS_DOCS[page] || '/docs/')
  }
  return ENGINE + '/'
}

/** Where an old hex.moddable.games address now lives. */
export function hexTarget(url) {
  const path = url.pathname
  if (path.startsWith('/docs')) return ENGINE + (HEX_DOCS[path.replace(/^\/docs\/?/, '')] || '/docs/hexmaps.html')
  const game = url.searchParams.get('game')
  const target = new URL('/play/', ENGINE)
  target.searchParams.set('game', HEX_GAMES.has(game) ? game : 'nukes')
  for (const keep of ['seed', 'size', 'players', 'style', 'layout', 'bg']) {
    if (url.searchParams.has(keep)) target.searchParams.set(keep, url.searchParams.get(keep))
  }
  // The old generator's frameless board for iframes is the engine's embed mode.
  if (url.searchParams.get('boardonly') === '1' || url.searchParams.has('embed')) target.searchParams.set('embed', '1')
  return target.href
}

export default {
  fetch(request) {
    const url = new URL(request.url)
    const target = url.hostname.startsWith('hex.') ? hexTarget(url) : chessTarget(url)
    // Temporary (302) while the final home is chosen: the engine play page or
    // a branded play page on moddable.games. Search engines keep the old
    // addresses until then; switch to 301 once the destination is settled.
    return new Response(null, {
      status: 302,
      headers: { Location: target, 'Cache-Control': 'public, max-age=300' },
    })
  },
}
