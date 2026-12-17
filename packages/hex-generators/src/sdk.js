import '../index.js'
import { getGameConfig, getRegisteredGames, getAllGames } from './game-registry.js'
import { generateMap } from './generate-map.js'
import { HexSvg } from './hex-svg.js'
import { HexMath } from '../../topologies/hex/index.js'
import { createSeededRng } from '../../core/index.js'
import { computeFov } from './hex-fov.js'
import { pathfind } from './hex-pathfind.js'

export function listGames() {
  return getRegisteredGames().map(key => {
    const config = getGameConfig(key)
    return {
      key,
      label: config.label || key,
      description: config.description || null,
      defaultSize: config.defaultSize || 5,
      defaultPlayers: config.defaultPlayers || 2,
      orientation: config.orientation || 'pointy',
      styles: config.styles || ['classic'],
      sizes: config.sizes || null,
      layouts: config.layouts || null,
      defaultLayout: config.defaultLayout || null,
      playerCounts: config.playerCounts ? config.playerCounts(config.defaultSize, config.defaultLayout) : null,
      // The credit a game's licence asks to be shown with its maps.
      attribution: config.attribution || null,
      needsPrepare: typeof config.load === 'function',
    }
  })
}

// Some generators roll on tables fetched from elsewhere. Await this once before
// generating: it loads what the game needs, and resolves at once for a game
// that needs nothing. `opts` may name `rulesBase` or pass a `fetch`.
export async function prepare(game, opts = {}) {
  const config = getGameConfig(game)
  if (!config) throw new Error(`Unknown hex game: ${game}`)
  if (config.load && !(config.isLoaded && config.isLoaded())) await config.load(opts)
}

export function generate(game, opts = {}) {
  const config = getGameConfig(game)
  if (!config) throw new Error(`Unknown hex game: ${game}`)
  const size = opts.size || config.defaultSize || 5
  const players = opts.players || config.defaultPlayers || 2
  // A generator that rolls on fetched tables would otherwise return a blank
  // placeholder map, which looks like a result and is not one.
  if (config.isLoaded && !config.isLoaded()) {
    const why = config.loadError && config.loadError()
    throw new Error(why
      ? `The ${game} tables could not be loaded (${why})`
      : `The ${game} tables are not loaded: await prepare('${game}') first`)
  }
  const seed = opts.seed || String(Math.floor(Math.random() * 9999999999))
  // The fourth argument is the layout (twilight, colony). Generators seed
  // themselves from `seed`.
  const layout = opts.layout || config.defaultLayout || null
  const result = config.generate(size, players, seed, layout)
  const hexes = result.hexes || result
  const annotations = result.annotations || null
  const hook = result.hook || null
  return { hexes, annotations, hook, seed, game, size, players, layout }
}

export function renderSvg(game, opts = {}) {
  const config = getGameConfig(game)
  if (!config) throw new Error(`Unknown hex game: ${game}`)
  const result = generate(game, opts)
  const style = opts.style || (config.styles && config.styles[0]) || 'classic'
  const colors = config.getColors ? config.getColors(style) : {}
  const svgOpts = {
    size: opts.hexSize || 30,
    orientation: config.orientation || 'pointy',
    bgColor: opts.bgColor || '#1a1a2e',
    colors,
  }
  const svg = result.annotations
    ? HexSvg.toAnnotatedSVG(result.hexes, result.annotations, svgOpts)
    : HexSvg.toSVG(result.hexes, svgOpts)
  return { svg, ...result }
}

export function getHexInfo(hexes, q, r) {
  const hex = hexes.find(h => h.q === q && h.r === r)
  if (!hex) return null
  const neighbourCoords = HexMath.getNeighbors(q, r)
  const neighbours = neighbourCoords
    .map(n => hexes.find(h => h.q === n.q && h.r === n.r))
    .filter(Boolean)
  return { hex, neighbours, distance: HexMath.axialDistance({ q: 0, r: 0 }, { q, r }) }
}

export function exportGameData(game, opts = {}) {
  const config = getGameConfig(game)
  if (!config) throw new Error(`Unknown hex game: ${game}`)
  const result = generate(game, opts)
  const hexes = result.hexes
  if (config.exportForParent) {
    return { game, format: game, data: config.exportForParent(hexes, { seed: result.seed, size: result.size, players: result.players }), seed: result.seed }
  }
  return { game, format: 'hex', data: { hexes, seed: result.seed, size: result.size, players: result.players } }
}

export function editHex(game, hexes, q, r) {
  const config = getGameConfig(game)
  if (!config || !config.onHexClick) return null
  const hex = hexes.find(h => h.q === q && h.r === r)
  if (!hex) return null
  config.onHexClick(hex)
  return hex
}

export {
  getGameConfig,
  getRegisteredGames,
  getAllGames,
  generateMap,
  HexSvg,
  HexMath,
  createSeededRng,
  computeFov,
  pathfind,
}
