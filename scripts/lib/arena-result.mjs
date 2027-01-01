// Which seats a game's result says won: a seat, a seat's name, partners, or
// none for a draw. A seat that wins for a team (Chaupar's partner who brings
// the last piece home) wins for every seat of it: the arena had scored such
// a game as lost for the AI whenever its partner finished, and a random seat
// of Chaupar "won" 28 games in 100.
export function winners(result, names, teams = null) {
  let won = []
  if (result === null || result === undefined || result === 'draw') return []
  if (typeof result === 'number') won = [result]
  else if (typeof result === 'string') won = names.includes(result) ? [names.indexOf(result)] : []
  else if (Array.isArray(result.team)) won = result.team
  else if (typeof result.winner === 'number') won = [result.winner]
  if (!Array.isArray(teams)) return won
  const all = new Set(won)
  for (const seat of won) for (const member of teams.find(team => team.includes(seat)) || []) all.add(member)
  return [...all]
}

// The teams a game's plugins declare, or null.
export function teamsOf(game) {
  for (const plugin of game.raw.registry.getPlugins()) {
    if (Array.isArray(plugin.config?.teams) && plugin.config.teams.length) return plugin.config.teams
    if (Array.isArray(plugin.teams) && plugin.teams.length) return plugin.teams
  }
  return null
}
