document.addEventListener('DOMContentLoaded', () => {
  const tabs = document.querySelectorAll('.dev-tab')
  const panels = document.querySelectorAll('.dev-panel')

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'))
      panels.forEach(p => p.classList.remove('active'))
      tab.classList.add('active')
      document.getElementById('dev-panel-' + tab.dataset.tab).classList.add('active')
    })
  })

  fetch('https://tools.moddable.games/api/stats?project=rules')
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if (!data) return
      const fill = (attr, val) => {
        if (val == null) return
        document.querySelectorAll(`[data-stat="${attr}"]`).forEach(el => { el.textContent = val })
      }
      const games = data.games || {}
      const byType = games.byType || {}
      fill('rules-games', games.total)
      // The rules site's headline count: rule variants plus component games.
      fill('rules-variants', data.content?.variantsAndGames ?? data.content?.variants)
      fill('rules-classic', byType.classic)
      fill('rules-component', byType.component)
      fill('rules-rpg', byType.rpg)
      // Everything that is not a classic game, component system or RPG.
      if (games.total != null) fill('rules-other', games.total - (byType.classic || 0) - (byType.component || 0) - (byType.rpg || 0))
    })
    .catch(() => {})
})
