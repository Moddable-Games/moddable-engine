// The shared rules a variant can switch on, read from the registry: what each
// does, the settings it takes, and the games that play it, found by building
// every playable variant. build-discovery writes them into the frontmatter
// docs, so the list cannot fall behind the rules.
import '../../packages/play/test-helpers/setup-rules-reader.js'
import { WIRED_RULES, createGameForFamily } from '../../packages/play/index.js'
import { escapeXml as esc } from '../../packages/render/src/svg-escape.js'

export function sharedRules(manifest) {
  const playedBy = {}
  for (const v of manifest.filter(entry => entry.playable)) {
    let game
    try { game = createGameForFamily(v.family, { variant: v.key, rngSeed: 1 }) } catch { continue }
    for (const plugin of game.raw.registry.getPlugins()) {
      for (const rule of plugin._rules || []) (playedBy[rule.id] ||= []).push(v)
    }
  }
  return Object.entries(WIRED_RULES).map(([id, factory]) => {
    const rule = factory({})
    const schema = rule.configSchema || {}
    return {
      id,
      description: rule.description || '',
      settings: Object.keys(schema).filter(key => !String(schema[key].type).startsWith('function')),
      supplied: Object.keys(schema).filter(key => String(schema[key].type).startsWith('function')),
      playedBy: playedBy[id] || [],
    }
  })
}

const code = (s) => `<code>${esc(s)}</code>`

export function sharedRulesTable(rules) {
  const rows = rules.map(rule => {
    const games = rule.playedBy.map(v => esc(v.label || v.key))
    const shown = games.length > 8 ? `${games.slice(0, 8).join(', ')} and ${games.length - 8} more` : games.join(', ')
    return [
      '      <tr>',
      `        <td>${code(rule.id)}</td>`,
      `        <td>${esc(rule.description)}</td>`,
      `        <td>${rule.settings.map(code).join(', ') || '&ndash;'}</td>`,
      `        <td>${rule.supplied.map(code).join(', ') || '&ndash;'}</td>`,
      `        <td>${rule.playedBy.length ? `${rule.playedBy.length}: ${shown}` : 'none yet'}</td>`,
      '      </tr>',
    ].join('\n')
  })
  return [
    '  <table class="docs-table">',
    '    <thead><tr><th>Rule</th><th>What it does</th><th>Settings</th><th>The game supplies</th><th>Played by</th></tr></thead>',
    '    <tbody>',
    ...rows,
    '    </tbody>',
    '  </table>',
  ].join('\n')
}
