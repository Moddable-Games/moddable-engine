// The partnerships a game's frontmatter names, each seat given by number or
// by player name:
//
//     partnerships: [[0, 2], [1, 3]]
//
// They are played only when every seat they name is at the table and every
// seat at the table is in one, so a four-handed partnership is dropped when
// two or three play. Without them each player is a side of their own.
// `fallback` is the shape's own default when the frontmatter names none.
export function partnerships(ctx, fallback = []) {
  const seatOf = (n) => (typeof n === 'number' ? n : ctx.names.indexOf(n))
  const named = (ctx.config.partnerships || fallback).map(team => team.map(seatOf))
  const seats = named.flat()
  const whole = named.length > 0 && seats.every(i => i >= 0 && i < ctx.seats) && new Set(seats).size === ctx.seats
  const teams = whole ? named : []
  return {
    teams,
    sides: teams.length || ctx.seats,
    sideOf: (seat) => (teams.length ? teams.findIndex(t => t.includes(seat)) : seat),
  }
}
