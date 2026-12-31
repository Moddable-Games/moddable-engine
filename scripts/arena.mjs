#!/usr/bin/env node
/**
 * How well does the AI play? Pits it against a player that picks a legal move
 * at random, for every playable variant or the ones named, and counts the
 * results.
 *
 * An AI that cannot beat a random mover is not playing the game, whatever it
 * spends deciding. Each variant is played until --games games or --budget
 * seconds, whichever comes first (at least two, so the AI sits in more than
 * one seat). The AI takes each seat in turn; every other seat moves at random.
 *
 * A game reaching --plies, or running longer than --budget on its own,
 * without a result is counted unfinished.
 *
 * Writes arena.json to --out: per variant, games, AI wins, draws, losses,
 * unfinished, the share of decided games the AI won, what chance alone would
 * give (one in the number of seats, or of teams), and the median game length. A game that
 * keeps a score per seat also gets aheadShare: how often the AI ended above
 * the other seats' average.
 *
 * Usage:
 *   node scripts/arena.mjs [family[/variant] ...] [--difficulty easy]
 *     [--games 10] [--budget 60] [--plies 2000] [--seed 1] [--out arena]
 *     [--shard k/n]
 */
import fs from 'fs'
import { join } from 'path'

const R = process.cwd() + '/'
process.env.MODDABLE_RULES_DIR ||= '../moddable-rules/games'
await import(join(R, 'packages/play/test-helpers/setup-rules-reader.js'))
const { createGameForFamily } = await import(R + 'packages/play/src/play.js')
const { createAI } = await import(R + 'packages/play/src/sdk.js')
const { createRng } = await import(R + 'packages/core/index.js')

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[++i]
    else positional.push(argv[i])
  }
  return { positional, flags }
}

const { positional, flags } = parseArgs(process.argv.slice(2))
const difficulty = flags.difficulty || 'easy'
const maxGames = Number(flags.games || 10)
const budgetMs = Number(flags.budget || 60) * 1000
const maxPlies = Number(flags.plies || 2000)
const seed = Number(flags.seed || 1)
const out = flags.out || 'arena'
const [shard, shards] = (flags.shard || '0/1').split('/').map(Number)

const manifest = JSON.parse(fs.readFileSync(R + 'play/playability-manifest.json', 'utf8')).filter(entry => entry.playable)
const wanted = (entry) => !positional.length || positional.some(name => name === entry.family || name === `${entry.family}/${entry.variant}`)
const variants = manifest.filter(wanted).filter((_, index) => index % shards === shard)

// Which seats a result says won: a seat, a seat's name, partners, or none
// for a draw.
function winners(result, names) {
  if (result === null || result === undefined || result === 'draw') return []
  if (typeof result === 'number') return [result]
  if (typeof result === 'string') return names.includes(result) ? [names.indexOf(result)] : []
  if (Array.isArray(result.team)) return result.team
  if (typeof result.winner === 'number') return [result.winner]
  return []
}

function scoreOf(game) {
  const plugin = game.raw.registry.getPlugins().find(p => typeof p.score === 'function')
  if (!plugin) return 'draw'
  const counted = plugin.score(game.getState().slice)
  return counted && counted.winner !== undefined && counted.winner !== null ? counted.winner : 'draw'
}

// Whether the AI ended with more than the other seats' average, for a game
// that keeps a score per seat; null for one that does not. With more than two
// seats only one can come top, and a seat that never risks anything ties
// with the others it defends beside: winning less often than chance can
// still be scoring more.
function aheadOfTheField(game, aiSeat) {
  const scores = game.getState().slice?.scores
  if (!Array.isArray(scores) || scores.length < 2 || !scores.every(v => typeof v === 'number')) return null
  const others = scores.filter((_, seat) => seat !== aiSeat)
  return scores[aiSeat] > others.reduce((a, b) => a + b, 0) / others.length
}

// One game: the AI in `aiSeat`, every other seat moving at random.
function playGame(family, variant, aiSeat, gameSeed, deadline) {
  const game = createGameForFamily(family, { variant, rngSeed: gameSeed })
  const ai = createAI(family, variant, { difficulty, rngSeed: gameSeed })
  const rng = createRng(gameSeed * 7919 + 1)
  const names = game.raw.definition?.players?.names || []
  const seatOf = (seat) => (typeof seat === 'number' ? seat : names.indexOf(seat))
  for (let ply = 0; ply < maxPlies; ply++) {
    if (Date.now() > deadline) return { outcome: 'unfinished', plies: ply }
    const seat = seatOf(game.raw.currentPlayer())
    const legal = game.getLegalMoves()
    if (!legal.length) return { outcome: 'stuck', plies: ply }
    const move = seat === aiSeat
      ? ai.pickMove(game.getState().slice, seat)
      : legal[Math.floor(rng.next() * legal.length)]
    const applied = game.applyMove(move)
    let result = applied && applied.winner !== null && applied.winner !== undefined ? applied.winner : game.checkWin(seat)
    if (result === null || result === undefined) continue
    // A game that ends by counting the board (Go) says 'scoring'; the
    // count is the plugin's, as the play page asks for it.
    if (result === 'scoring') result = scoreOf(game)
    const ahead = aheadOfTheField(game, aiSeat)
    if (result === 'draw') return { outcome: 'draw', plies: ply + 1, ahead }
    const won = winners(result, names)
    if (!won.length) return { outcome: 'draw', plies: ply + 1, result, ahead }
    return { outcome: won.includes(aiSeat) ? 'win' : 'loss', plies: ply + 1, ahead }
  }
  return { outcome: 'unfinished', plies: maxPlies }
}

fs.mkdirSync(out, { recursive: true })
const file = join(out, shards > 1 ? `arena-${shard}.json` : 'arena.json')
const results = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

for (const entry of variants) {
  const key = `${entry.family}/${entry.variant}`
  if (results[key]) continue
  const tally = { games: 0, win: 0, draw: 0, loss: 0, unfinished: 0, stuck: 0, plies: [], seats: 0, error: null, scored: 0, ahead: 0 }
  const started = Date.now()
  try {
    const probe = createGameForFamily(entry.family, { variant: entry.variant, rngSeed: seed })
    const seats = probe.raw.definition?.players?.names?.length || 2
    tally.seats = seats
    // Partners win together, so chance is one in the number of teams.
    const teams = probe.raw.registry.getPlugins().find(p => Array.isArray(p.config?.teams))?.config.teams
    tally.sides = teams && teams.length ? teams.length : seats
    for (let g = 0; g < maxGames; g++) {
      if (g >= 2 && Date.now() - started > budgetMs) break
      const { outcome, plies, ahead } = playGame(entry.family, entry.variant, g % seats, seed + g, Date.now() + budgetMs)
      if (ahead !== null && ahead !== undefined) { tally.scored++; if (ahead) tally.ahead++ }
      tally.games++
      tally[outcome]++
      tally.plies.push(plies)
    }
  } catch (error) {
    tally.error = error.message.slice(0, 200)
  }
  const decided = tally.win + tally.loss
  const sorted = tally.plies.slice().sort((a, b) => a - b)
  results[key] = {
    games: tally.games, win: tally.win, draw: tally.draw, loss: tally.loss, unfinished: tally.unfinished, stuck: tally.stuck,
    winShare: decided ? Math.round((tally.win / decided) * 100) / 100 : null,
    chance: tally.sides ? Math.round((1 / tally.sides) * 100) / 100 : null,
    ...(tally.scored && { aheadShare: Math.round((tally.ahead / tally.scored) * 100) / 100 }),
    medianPlies: sorted.length ? sorted[sorted.length >> 1] : null,
    seconds: Math.round((Date.now() - started) / 1000),
    ...(tally.error && { error: tally.error }),
  }
  fs.writeFileSync(file, JSON.stringify(results, null, 1) + '\n')
  console.log(key, JSON.stringify(results[key]))
}
