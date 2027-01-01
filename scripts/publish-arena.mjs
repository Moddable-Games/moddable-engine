#!/usr/bin/env node
// Publishes an arena run (scripts/arena.mjs) as api/arena/index.json: for
// every variant measured, how the AI did against random movers.
//
//   node scripts/publish-arena.mjs <arena-out-dir> [--difficulty easy] [--budget 90] [--random <random-seat-dir>]
//
// The directory holds arena.json, or arena-<shard>.json from a sharded run.
// `clearlyAhead` says whether the AI's share of wins is well above what a
// random seat would win: at least chance + 0.25, and never below 0.6.
import fs from 'fs'
import { join } from 'path'
import { withRandomSeat } from './lib/arena-result.mjs'

const args = process.argv.slice(2)
const dir = args.find(arg => !arg.startsWith('--'))
if (!dir) {
  console.error('usage: node scripts/publish-arena.mjs <arena-out-dir> [--difficulty easy] [--budget 90] [--random <random-seat-dir>]')
  process.exit(1)
}
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : fallback
}

function readRun(dir) {
  const results = {}
  for (const file of fs.readdirSync(dir).filter(name => /^arena(-\d+)?\.json$/.test(name)).sort()) {
    Object.assign(results, JSON.parse(fs.readFileSync(join(dir, file), 'utf8')))
  }
  return results
}

const results = readRun(dir)

const clearlyAhead = (entry) => {
  if (!entry.games) return false
  const chance = entry.chance || 0.5
  return entry.win / entry.games >= Math.max(0.6, chance + 0.25)
}

const variants = {}
for (const key of Object.keys(results).sort()) {
  const entry = results[key]
  variants[key] = { ...entry, clearlyAhead: clearlyAhead(entry) }
}

// `--random <dir>`: a run with the AI's seat also moving at random
// (arena --seat random). For a game against a house or the dice, what no
// strategy scores in the seat is the yardstick, not chance among the seats.
const randomDir = flag('random', null)
const published = randomDir ? withRandomSeat(variants, readRun(randomDir)) : variants

const out = {
  generated: new Date().toISOString().slice(0, 10),
  method: 'One AI seat (with its partners, where the game has sides) against random movers, seats alternating, seeded games; unfinished means the game had not ended at the ply cap or when the time budget ran out. A variant too long for the default limits is played under its own (scripts/arena-budgets.json), recorded on its entry as budget (seconds) and plies. randomSeat, where present, is the same seat played at random on the same seeds: the yardstick for a game against a house or the dice.',
  difficulty: flag('difficulty', 'easy'),
  budgetSeconds: Number(flag('budget', 90)),
  measured: Object.keys(published).length,
  clearlyAhead: Object.values(published).filter(entry => entry.clearlyAhead).length,
  variants: published,
}
fs.mkdirSync('api/arena', { recursive: true })
fs.writeFileSync('api/arena/index.json', JSON.stringify(out, null, 2) + '\n')
console.log(`api/arena/index.json: ${out.measured} variants, ${out.clearlyAhead} clearly ahead of random`)
