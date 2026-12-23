// The shared rules panel: the rules a family can play, switched on and set
// for this variant, written to `engine.rules`.
//
// Nothing here knows a rule. The list comes from the registry through
// availableRules (packages/play/src/rules.js): each rule's id, description and
// settings, offered only to a family that explains how its board reads for
// it. A rule added to the registry, and explained by a family, appears here
// with no change to this file.

// A setting typed as text, read back as the value it names: a number, true or
// false, a list (comma-separated), or the text itself. Empty is unset.
export function parseSetting(text) {
  const value = String(text).trim()
  if (value === '') return undefined
  if (value.includes(',')) return value.split(',').map(part => parseSetting(part)).filter(part => part !== undefined)
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return value
}

export function formatSetting(value) {
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) return value.map(formatSetting).join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function hintFor(setting) {
  if (setting.enum) return setting.enum.join(' | ')
  if (setting.default !== undefined && setting.default !== null && setting.default !== '') return `default ${formatSetting(setting.default)}`
  return setting.type || ''
}

// `entries` is the variant's [{ id, settings }]; `onChange(entries)` is called
// with the new list after every edit. Entries for rules the family cannot play
// are kept as written and listed, so loading and saving a file loses nothing.
export function buildSharedRulesPanel(container, available, entries, onChange) {
  container.replaceChildren()
  const list = entries.map(entry => ({ id: entry.id, settings: { ...(entry.settings || {}) } }))
  const commit = () => onChange(list.map(entry => ({ id: entry.id, settings: { ...entry.settings } })))

  for (const rule of available) {
    const block = document.createElement('div')
    block.className = 'shared-rule'

    const toggle = document.createElement('label')
    toggle.className = 'def-check'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = list.some(entry => entry.id === rule.id)
    const name = document.createElement('code')
    name.textContent = rule.id
    toggle.append(box, ' ', name)

    const hint = document.createElement('div')
    hint.className = 'rule-hint'
    hint.textContent = rule.description

    const fields = document.createElement('div')
    fields.className = 'shared-rule-settings'
    fields.hidden = !box.checked
    for (const setting of rule.settings) fields.append(settingField(rule, setting, list, commit))

    box.addEventListener('change', () => {
      const at = list.findIndex(entry => entry.id === rule.id)
      if (box.checked && at < 0) list.push({ id: rule.id, settings: {} })
      if (!box.checked && at >= 0) list.splice(at, 1)
      fields.hidden = !box.checked
      commit()
    })

    block.append(toggle, hint, fields)
    container.append(block)
  }

  const offered = new Set(available.map(rule => rule.id))
  const kept = list.filter(entry => !offered.has(entry.id))
  if (kept.length) {
    const note = document.createElement('div')
    note.className = 'rule-hint'
    note.textContent = `Kept as written: ${kept.map(entry => entry.id).join(', ')}`
    container.append(note)
  }
}

function settingField(rule, setting, list, commit) {
  const row = document.createElement('label')
  row.className = 'shared-rule-setting'
  const label = document.createElement('span')
  label.className = 'shared-rule-key'
  label.textContent = setting.key
  const input = document.createElement('input')
  input.type = 'text'
  input.className = 'def-input'
  input.placeholder = hintFor(setting)
  const entry = () => list.find(item => item.id === rule.id)
  input.value = formatSetting(entry()?.settings?.[setting.key])
  input.addEventListener('change', () => {
    const target = entry()
    if (!target) return
    const value = parseSetting(input.value)
    if (value === undefined) delete target.settings[setting.key]
    else target.settings[setting.key] = value
    commit()
  })
  row.append(label, input)
  return row
}
