// The play page's entry point: which of its two apps a URL opens.
//
// A hex map game (Nukes, Twilight, Colony, Talisman, Planet Mongo, Endless
// Skies) is a generated map, drawn by js/play.js with its generator controls.
// Everything else is a game to play, in js/game-play.js. The hex games used to
// reach js/play.js only when embedded, so `/play/?game=nukes` opened chess
// (engine#209). Which games are hex maps is the generator registry's to say.
import { getRegisteredGames } from '../packages/hex-generators/index.js'
import { RPG_TOOL_VARIANTS } from './play-shared.js'

// Whether a play page URL opens a hex map, embedded or not. An RPG tool asked
// for by name wins: `mausritter` is a hex map and an RPG, and its character
// sheet links must not open the hexcrawl.
export function opensHexMap(search) {
  const game = new URLSearchParams(search).get('game')
  return Boolean(game) && getRegisteredGames().includes(game) && !opensRpgTool(search)
}

// Whether a play page URL opens an RPG's character sheet or reference tools.
// The rules corpus names those entries `character-sheet` (rpg-chargen) and
// `reference` (rpg-provider) for every RPG, and no board game uses either name.
// They live in play.js; sent to the board-game player instead, every "interactive
// character generator" link on the rules site failed with "Unknown game family".
export function opensRpgTool(search) {
  const params = new URLSearchParams(search)
  return Boolean(params.get('game')) && RPG_TOOL_VARIANTS.includes(params.get('variant'))
}

const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
const isEmbed = params.has('embed')
const isHexMap = typeof location !== 'undefined' && opensHexMap(location.search)
const isRpgTool = typeof location !== 'undefined' && opensRpgTool(location.search)

if (isEmbed) {
  document.body.classList.add('embed-mode')
  const bg = params.get('bg')
  if (bg) {
    const colour = bg.startsWith('#') ? bg : '#' + bg
    document.body.style.background = colour
    document.documentElement.style.background = colour
  }
}

function startGamePlay() {
  // Set here rather than with `hidden`, which the stylesheet's display wins over.
  document.querySelector('.boards-hero').style.display = 'none'
  document.querySelector('.boards-app').style.display = 'none'
  const root = document.createElement('div')
  root.id = 'game-play-root'
  root.className = 'game-play'
  document.querySelector('.boards-app').before(root)
  import('./game-play.js?v=1.0.57').then(m => m.initGamePlay(root)).catch(e => {
    console.error('[game-play] load failed:', e)
    root.textContent = 'Failed to load: ' + e.message
  })
}

// A generator is reached from Generate, so that is the section the nav shows.
function markGenerateActive() {
  const nav = document.querySelector('.header-nav')
  const generate = nav && nav.querySelector('a[href$="generate/"]')
  if (!generate) return
  nav.querySelectorAll('.nav-link--active').forEach(a => a.classList.remove('nav-link--active'))
  generate.classList.add('nav-link--active')
}

if (typeof document === 'undefined') {
  // Imported outside a page (the tests): nothing to start.
} else if (isHexMap || isRpgTool) {
  markGenerateActive()
  // Which RPG tool is open, for the stylesheet (css/boards.css).
  if (isRpgTool) document.body.classList.add('rpg-tool', `rpg-tool--${params.get('variant')}`)
  import('./play.js?v=1.0.57')
} else if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startGamePlay)
} else {
  startGamePlay()
}
