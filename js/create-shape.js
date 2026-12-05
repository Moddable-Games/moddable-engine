// The rules of a game played at a table, on the create page (engine#195).
//
// A card, tile or dice game is the tableau plugin configured by frontmatter,
// and `game:` names its shape of play: trick-taking, climbing, patience and
// the rest. Each shape declares the settings it reads (`settings` beside its
// code in packages/plugins/tableau/src/mechanics), and this draws a control
// for each. A control reads and writes the plugin block's own key, so what it
// shows is what the exported file says; a blank value leaves the key out and
// the shape plays its default. Everything else the block says stays in
// "Other settings" as YAML.
//
// A setting:
//   key, label, hint      the frontmatter key and how it is shown. A dotted
//                         key (`chips.start`) is one field of a block whose
//                         other fields stay under Other settings
//   type                  select | suit | number | boolean | text | multi
//   values                select and suit: [{ value, label }]; multi: names
//   min, max              number
//   words                 number: words it also takes (`rounds: open`)
//   default               what the shape plays when the key is left out

// The values a setting may hold, for the deck in use. A suit setting offers
// its own values first, then each of the deck's suits.
export function settingOptions(setting, suits = []) {
  const own = (setting.values || []).map(v => (typeof v === 'object' ? v : { value: v, label: v }))
  if (setting.type !== 'suit') return own
  return [...own, ...suits.map(s => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))]
}

// The value at a key, dotted keys reading into nested blocks.
export function valueAt(block, key) {
  let at = block
  for (const part of key.split('.')) {
    if (!at || typeof at !== 'object' || !(part in at)) return undefined
    at = at[part]
  }
  return at
}

// A copy of the block with the key set, or left out when `value` is
// undefined. A nested block emptied that way goes too.
export function withValue(block, key, value) {
  const [head, ...rest] = key.split('.')
  const next = { ...(block || {}) }
  const inner = rest.length ? withValue(next[head] && typeof next[head] === 'object' ? next[head] : {}, rest.join('.'), value) : value
  if (inner === undefined || (rest.length && !Object.keys(inner).length)) delete next[head]
  else next[head] = inner
  return next
}

// What the control shows: the declared value, or the shape's default.
function shown(setting, values) {
  const value = valueAt(values, setting.key)
  return value === undefined ? setting.default : value
}

function row(setting) {
  const wrap = document.createElement('div')
  wrap.className = 'rule-row'
  if (setting.type !== 'boolean') {
    const label = document.createElement('label')
    label.className = 'control-label'
    label.textContent = setting.label
    wrap.appendChild(label)
  }
  return wrap
}

function hint(wrap, text) {
  if (!text) return
  const el = document.createElement('div')
  el.className = 'rule-hint'
  el.textContent = text
  wrap.appendChild(el)
}

// One control. `onChange(key, value)` sets the key; `value === undefined`
// leaves it out.
function control(setting, value, suits, onChange) {
  const wrap = row(setting)

  if (setting.type === 'boolean') {
    const label = document.createElement('label')
    label.className = 'def-check'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = value === true
    // Ticking back to the shape's default leaves the key out; the other way
    // is written, false included where the default is true.
    box.addEventListener('change', () => onChange(setting.key, box.checked === (setting.default === true) ? undefined : box.checked))
    label.append(box, ` ${setting.label}`)
    wrap.appendChild(label)
  } else if (setting.type === 'multi') {
    const chosen = new Set(Array.isArray(value) ? value : [])
    const group = document.createElement('div')
    group.className = 'shape-multi'
    for (const option of settingOptions(setting)) {
      const label = document.createElement('label')
      label.className = 'def-check'
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.checked = chosen.has(option.value)
      box.addEventListener('change', () => {
        // Kept in the order the shape lists them, which for five-card hands
        // is their order of rank.
        const next = settingOptions(setting).map(o => o.value).filter(v => (v === option.value ? box.checked : chosen.has(v)))
        onChange(setting.key, next)
      })
      label.append(box, ` ${option.label}`)
      group.appendChild(label)
    }
    wrap.appendChild(group)
  } else if (setting.type === 'select' || setting.type === 'suit') {
    const sel = document.createElement('select')
    sel.className = 'def-select'
    const options = settingOptions(setting, suits)
    const current = value === undefined || value === null ? '' : String(value)
    // A value the file declares that no option names is still shown.
    if (!options.some(o => String(o.value) === current)) options.push({ value: current, label: current || '(not set)' })
    for (const option of options) {
      const o = document.createElement('option')
      o.value = String(option.value)
      o.textContent = option.label
      sel.appendChild(o)
    }
    sel.value = current
    // Written as the option declares it, so a rank of 8 stays a number.
    sel.addEventListener('change', () => {
      const option = options.find(o => String(o.value) === sel.value)
      onChange(setting.key, sel.value === '' ? undefined : (option ? option.value : sel.value))
    })
    wrap.appendChild(sel)
  } else {
    const input = document.createElement('input')
    input.className = 'def-input'
    // A number that may also be a word is typed as text.
    input.type = setting.type === 'number' && !setting.words ? 'number' : 'text'
    if (setting.min !== undefined) input.min = String(setting.min)
    if (setting.max !== undefined) input.max = String(setting.max)
    if (setting.placeholder) input.placeholder = setting.placeholder
    input.value = value === undefined || value === null ? '' : String(value)
    input.addEventListener('change', () => {
      const text = input.value.trim()
      if (text === '') { onChange(setting.key, undefined); return }
      if (setting.type !== 'number' || (setting.words || []).includes(text)) { input.classList.remove('is-invalid'); onChange(setting.key, text); return }
      const n = Number(text)
      if (!Number.isFinite(n) || (setting.min !== undefined && n < setting.min) || (setting.max !== undefined && n > setting.max)) {
        input.classList.add('is-invalid')
        return
      }
      input.classList.remove('is-invalid')
      onChange(setting.key, n)
    })
    wrap.appendChild(input)
  }

  hint(wrap, setting.hint)
  return wrap
}

// `values` is the plugin block; `suits` the deck's, for suit settings.
export function buildShapePanel(container, { settings, values, suits }, onChange) {
  container.innerHTML = ''
  for (const setting of settings || []) {
    container.appendChild(control(setting, shown(setting, values || {}), suits || [], onChange))
  }
}
