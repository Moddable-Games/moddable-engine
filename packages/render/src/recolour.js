// Browser consumers: js/game-play.js, js/play.js, js/gallery.js, scripts/export-boards.mjs, scripts/build-board-index.mjs
export const OWNER_PREFIXES = { r: 'red', b: 'blue', y: 'yellow', g: 'green', w: 'white' }
export { OWNER_PREFIXES as FEN4_OWNERS }

// Which owner a piece id's first letter names in a recolourable set. A set may
// name its own: Chaturaji's armies are red, black, yellow and green, and `b`
// is black there rather than blue.
export function ownerForPrefix(setDef, prefix) {
  return ((setDef && setDef.prefixes) || OWNER_PREFIXES)[prefix]
}

export function recolourSvgText(svgText, matchColor, fillColor) {
  return svgText.replaceAll(matchColor, fillColor)
}

const recolourCache = {}

/**
 * A recolourable set's armies, each drawn in its owner's colour: the base
 * set's art with `recolourMatch` swapped for the owner's fill, as data URIs
 * keyed by the set's own piece ids (`rK`, `yQ`). Null for a set that is not
 * recoloured.
 *
 * The base art is fetched relative to the page (`../pieces/sets/`) unless
 * `assetBase` says where the engine's files are: a server draws from
 * 'https://engine.moddable.games/', or from disk through its own fetchFn.
 * Without this a server-side drawing showed every army in the base colour,
 * four white armies on a four-player board.
 *
 * @param {string} pieceSetId
 * @param {object[]} gallery   pieces/gallery-index.json
 * @param {Function} [fetchFn] fetch, or anything answering { text() } for a URL
 * @param {{ assetBase?: string }} [opts]
 */
export async function recolourPieceSet(pieceSetId, gallery, fetchFn = fetch, opts = {}) {
  const setDef = gallery?.find(s => s.id === pieceSetId)
  if (!setDef || !setDef.owners || !setDef.baseSet) return null

  const base = opts.assetBase ? (opts.assetBase.endsWith('/') ? opts.assetBase : opts.assetBase + '/') : '../'
  const basePath = `${base}pieces/sets/${setDef.baseSet}/`
  const images = {}
  const owners = setDef.owners
  const matchColor = setDef.recolourMatch || '#fff'

  const fetches = []
  for (const [pieceId, filename] of Object.entries(setDef.pieces || {})) {
    const ownerName = ownerForPrefix(setDef, pieceId[0])
    const ownerColors = owners[ownerName]
    if (!ownerColors) continue

    const cacheKey = `${basePath}${filename}:${matchColor}:${ownerColors.fill}`
    if (recolourCache[cacheKey]) {
      images[pieceId] = recolourCache[cacheKey]
      continue
    }

    fetches.push(
      // A fragment names the owner in the gallery, not a part of the file.
      fetchFn(basePath + String(filename).split('#')[0]).then(r => r.text()).then(svg => {
        const tinted = recolourSvgText(svg, matchColor, ownerColors.fill)
        const dataUri = 'data:image/svg+xml,' + encodeURIComponent(tinted)
        recolourCache[cacheKey] = dataUri
        images[pieceId] = dataUri
      }).catch(() => {})
    )
  }

  await Promise.all(fetches)
  return Object.keys(images).length > 0 ? images : null
}

export function getOwnerFromPrefix(pieceType) {
  if (pieceType.length >= 2) return OWNER_PREFIXES[pieceType[0]] || 'white'
  return pieceType === pieceType.toUpperCase() ? 'white' : 'black'
}

export { getOwnerFromPrefix as fen4GetOwner }
