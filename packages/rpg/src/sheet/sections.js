import { CORE_SECTIONS } from './sections-core.js'
import { FATE_FITD_SECTIONS } from './sections-fate-fitd.js'

// Every kind of sheet section, by the `type` a chargen block gives it. A
// system with a section of its own registers it here instead of editing the
// sections that ship:
//
//   registerSection('clocks', (section, values, y, ctx) => ({ elements, height }))
//
// `elements` are element records ({ tag, attrs, text, children }); draw.js
// has the page geometry, palette and helpers the shipped sections use.

const SECTIONS = new Map()

export function registerSection(type, draw) {
  if (typeof type !== 'string' || !type) throw new Error('registerSection: a section needs a type')
  if (typeof draw !== 'function') throw new Error(`registerSection: section "${type}" needs a draw function`)
  SECTIONS.set(type, draw)
}

export function sheetSection(type) {
  return SECTIONS.get(type) || null
}

export function sheetSectionTypes() {
  return [...SECTIONS.keys()]
}

for (const [type, draw] of Object.entries({ ...CORE_SECTIONS, ...FATE_FITD_SECTIONS })) registerSection(type, draw)
