// The filter menus the galleries share: one option per family, with how many
// of the items belong to it, and one per set, with how many pieces or tiles
// it holds. The piece and tile galleries and the board gallery each once
// built their own.

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1)

function addOption(select, value, text) {
  const opt = document.createElement('option')
  opt.value = value
  opt.textContent = text
  select.appendChild(opt)
}

export function addFamilyOptions(select, items, label = capitalise) {
  const families = [...new Set(items.map(item => item.family))].sort()
  for (const family of families) {
    const count = items.filter(item => item.family === family).length
    addOption(select, family, `${label(family)} (${count})`)
  }
}

export function addSetOptions(select, sets, countOf) {
  for (const set of sets) addOption(select, set.id, `${set.name} (${countOf(set)})`)
}
