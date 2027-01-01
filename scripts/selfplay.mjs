#!/usr/bin/env node
/**
 * Plays a variant with the engine's AI in every seat and measures the game.
 *
 * Every AI change is judged by running the same game again: did it finish,
 * how long did it take, how far ahead did each move look. A run writes, into
 * its output directory:
 *
 *   log.json      one entry per ply: seat, move, time, positions searched,
 *                 depth completed and started, root moves and how many were
 *                 scored, how the move was chosen, legal moves, pieces left,
 *                 pieces taken, seats eliminated
 *   summary.json  plies, time, result, captures, the longest stretch without
 *                 one, distinct moves over the last plies, medians of time,
 *                 positions and depth, and how many moves were never scored
 *   board-*.svg   the board every N plies and at the end, drawn the way the
 *                 play page draws it
 *
 * A time budget gives whatever the machine had time for, so a run repeats
 * only with --deterministic, where each search stops on its difficulty's node
 * budget and every random choice comes from --seed.
 *
 * Usage:
 *   node scripts/selfplay.mjs <family> <variant> [--difficulty easy]
 *     [--plies 4000] [--out selfplay/<variant>-<difficulty>]
 *     [--snapshot-every 0] [--deterministic] [--seed 1]
 *
 * Example:
 *   npm run selfplay -- chess gygax-four-player --plies 4000 --snapshot-every 200
 */
import fs from 'fs'
import { join } from 'path'

const R = process.cwd() + '/'
process.env.MODDABLE_RULES_DIR ||= '../moddable-rules/games'
await import(join(R, 'packages/play/test-helpers/setup-rules-reader.js'))
const { createGameForFamily, resolveFromDisk } = await import(R + 'packages/play/src/play.js')
const { createAI } = await import(R + 'packages/play/src/sdk.js')
const { boardToSetup, findFamilyPlugin } = await import(R + 'packages/play/index.js')
const { createRng } = await import(R + 'packages/core/index.js')
const { endsGame } = await import(R + 'scripts/lib/arena-result.mjs')
const { renderFromEngine, attachPieceImages } = await import(R + 'packages/render/src/render-engine.js')

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) { positional.push(arg); continue }
    const name = arg.slice(2)
    if (name === 'deterministic') { flags.deterministic = true; continue }
    flags[name] = argv[++i]
  }
  return { positional, flags }
}

const { positional: [family, variant], flags } = parseArgs(process.argv.slice(2))
if (!family || !variant) {
  console.error('Usage: node scripts/selfplay.mjs <family> <variant> [--difficulty easy] [--plies 4000] [--out dir] [--snapshot-every N] [--deterministic] [--seed 1]')
  process.exit(1)
}
const difficulty = flags.difficulty || 'easy'
const maxPlies = Number(flags.plies || 4000)
const snapshotEvery = Number(flags['snapshot-every'] || 0)
const seed = Number(flags.seed || 1)
const deterministic = !!flags.deterministic
const out = flags.out || `selfplay/${variant}-${difficulty}`
// How many of the last plies the repetition measure looks at.
const TAIL = 400

fs.mkdirSync(out, { recursive: true })
const gallery = JSON.parse(fs.readFileSync(R + 'pieces/gallery-index.json', 'utf8'))
const game = createGameForFamily(family, { variant, rngSeed: seed })
const searchRng = createRng(seed)
const ai = createAI(family, variant, {
  difficulty,
  rngSeed: seed,
  searchOpts: deterministic ? { deterministic: true, random: () => searchRng.next() } : {},
})
const names = game.raw.definition?.players?.names || []
const seatIndex = (seat) => (typeof seat === 'number' ? seat : names.indexOf(seat))
const resolved = resolveFromDisk(family, variant)
const plugin = findFamilyPlugin(game.raw.registry.getPlugins(), family) || {}

// The live board as a setup, drawn the way the play page draws it.
function snapshot(tag) {
  // A game with no board to draw (cards, tiles) is measured all the same.
  try { drawBoard(tag) } catch (error) { if (tag === 'final') console.warn(`no board drawn: ${error.message}`) }
}

function drawBoard(tag) {
  const setup = boardToSetup(game.getState().slice, resolved.topology, plugin.vocabulary || {}, { players: names, plugin })
  const rendered = { ...resolved, setup }
  const art = attachPieceImages(rendered, gallery)
  const svg = renderFromEngine(rendered, { pieceImages: art.images || {}, pieceSurfaceMap: art.surfaceMap || {}, pieceSurface: art.surface || null })
  if (svg) fs.writeFileSync(join(out, `board-${tag}.svg`), svg)
}

function piecesOnBoard() {
  const board = game.getState().slice?.board
  return Array.isArray(board) ? board.filter(Boolean).length : null
}

const log = []
const started = Date.now()
let result = null
for (let ply = 0; ply < maxPlies; ply++) {
  const seat = game.raw.currentPlayer()
  const legal = game.getLegalMoves()
  if (!legal.length) { result = { reason: 'no legal moves', seat, ply }; break }

  const before = piecesOnBoard()
  const t = Date.now()
  const move = ai.pickMove(game.getState().slice, seatIndex(seat), game.getState().players)
  const ms = Date.now() - t
  const stats = ai.stats?.() || {}
  const applied = game.applyMove(move)
  const state = game.getState()
  const after = piecesOnBoard()

  log.push({
    ply, seat, ms,
    nodes: stats.nodesSearched ?? stats.iterations ?? null,
    depthCompleted: stats.depthCompleted ?? null,
    depthStarted: stats.depthStarted ?? null,
    rootMoves: stats.rootMoves ?? null,
    rootScored: stats.rootScored ?? null,
    chosenBy: stats.chosenBy ?? null,
    legal: legal.length,
    from: move.from, to: move.to,
    // The whole move, so the game replays exactly: from and to alone do not
    // say which promotion was chosen, or which square an area move passed.
    move,
    pieces: after,
    taken: before !== null && after !== null ? before - after : null,
    eliminated: state.players?.eliminated || [],
  })

  if (snapshotEvery && ply % snapshotEvery === 0) snapshot(String(ply).padStart(5, '0'))
  // The move's own verdict first: the pipeline names the last seat standing
  // when an elimination leaves one, which asking checkWin afterwards cannot
  // see (the seats are already out).
  const win = applied && applied.winner !== null && applied.winner !== undefined ? applied.winner : game.checkWin(seatIndex(seat))
  if (endsGame(win)) { result = { reason: 'result', outcome: win, winner: names[win] ?? win, ply }; break }
  if (ply % 50 === 0) {
    const secs = ((Date.now() - started) / 1000).toFixed(0)
    fs.writeFileSync(join(out, 'progress.txt'), `ply ${ply} ${secs}s pieces ${after} eliminated ${JSON.stringify(log.at(-1).eliminated)}\n`)
  }
}
snapshot('final')

function median(values) {
  const known = values.filter(v => v !== null && v !== undefined).sort((a, b) => a - b)
  return known.length ? known[known.length >> 1] : null
}

// Captures, and the longest run of plies between them (or since the last).
const captures = log.filter(entry => entry.taken > 0).map(entry => entry.ply)
let longestQuiet = 0
let previous = -1
for (const ply of [...captures, log.length]) {
  longestQuiet = Math.max(longestQuiet, ply - previous - 1)
  previous = ply
}

// A game going nowhere plays the same few moves over and over.
const tail = log.slice(-TAIL)
const distinctTail = new Set(tail.map(entry => `${entry.seat} ${JSON.stringify(entry.from)} ${JSON.stringify(entry.to)}`)).size

const summary = {
  family, variant, difficulty, deterministic, seed,
  plies: log.length,
  seconds: (Date.now() - started) / 1000,
  result,
  medianMs: median(log.map(entry => entry.ms)),
  maxMs: Math.max(...log.map(entry => entry.ms)),
  medianNodes: median(log.map(entry => entry.nodes)),
  medianDepthCompleted: median(log.map(entry => entry.depthCompleted)),
  unscoredMoves: log.filter(entry => entry.chosenBy === 'unscored').length,
  captures: captures.length,
  lastCapture: captures.at(-1) ?? null,
  longestWithoutCapture: longestQuiet,
  distinctMovesInLastPlies: { plies: tail.length, distinct: distinctTail },
  startPieces: log.length ? log[0].pieces + log[0].taken : null,
  endPieces: log.at(-1)?.pieces ?? null,
  eliminated: log.at(-1)?.eliminated || [],
}
fs.writeFileSync(join(out, 'log.json'), JSON.stringify(log))
fs.writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify(summary, null, 2))
