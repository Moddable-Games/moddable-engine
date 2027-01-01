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

// Whether a game's answer after a move ends it. A seat knocked out of a game
// that goes on (`{ eliminate }`, Chaturaji's King taken with others standing)
// does not: the move pipeline drops the seat and plays on. The arena read it
// as the end, found no winner in it, and scored the game a draw.
export function endsGame(result) {
  if (result === null || result === undefined) return false
  if (typeof result === 'object' && 'eliminate' in result && !Array.isArray(result.team) && result.winner === undefined) return false
  return true
}

// The teams a game's plugins declare, or null.
export function teamsOf(game) {
  for (const plugin of game.raw.registry.getPlugins()) {
    if (Array.isArray(plugin.config?.teams) && plugin.config.teams.length) return plugin.config.teams
    if (Array.isArray(plugin.teams) && plugin.teams.length) return plugin.teams
  }
  return null
}

// The seats the AI plays: its own, and its partners' where the game has
// sides. A side wins or loses as one, and with a random mover for a partner
// a Los Alamos team ended most games drawn however well the AI played.
export function seatsOf(seat, teams) {
  const team = Array.isArray(teams) ? teams.find(t => t.includes(seat)) : null
  return team ? [...team] : [seat]
}

// The limits a variant is played under: its own from the budgets file where
// it has them (budget in seconds, plies), otherwise the run's defaults.
export function limitsFor(overrides, key, defaults) {
  const own = (overrides || {})[key] || {}
  return {
    budgetMs: own.budget ? own.budget * 1000 : defaults.budgetMs,
    maxPlies: own.plies || defaults.maxPlies,
  }
}

// Beside each variant's result, what the same seat scored played at random
// on the same seeds (arena --seat random), where that run measured it.
export function withRandomSeat(variants, randomRun) {
  const out = { ...variants }
  for (const [key, entry] of Object.entries(randomRun || {})) {
    if (out[key]) out[key] = { ...out[key], randomSeat: { games: entry.games, win: entry.win, draw: entry.draw, loss: entry.loss } }
  }
  return out
}
