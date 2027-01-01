import {
  createGameForFamily, definitionFromResolved, createGameController,
  listVariants, getVariantConfig,
  parseUrlFlags, deriveCompatibleFlags, familySupportsFlag, serializeVariantKey,
  createAI, interactionModelFor, clickCellOf,
  createEmbedBridge, parseEmbedParams, normaliseOutcome,
  defaultSeatFor, boardToSetup as serialiseBoard, findFamilyPlugin, getPlugin,
} from '../packages/play/index.js'
import { createCardSession } from './card-table.js'
import { renderFromEngine, attachPieceImages, pieceSetGaps } from '../packages/render/index.js'

import '../packages/play/src/bootstrap-plugins.js'

import { BOARD_THEMES, themeBoard, ANIM_THEME, CAPTURE_BURST_THEME, PIECE_STYLES, loadGalleryIndex, getGalleryIndex, RULES_BASE, loadVariantManifest, getManifestVariants, loadPlayabilityManifest, getPlayableVariants, getAllManifestVariants, getPlayableFamilies, getFamilyLabel, loadRecolouredPieces } from './play-shared.js'
import { createCellAddressing, createDirectAddressing } from './play-cells.js'
import { paintHighlight, paintIndicator, paintFog, paintEffect, createOverlay } from './play-overlays.js'
import { bindBoardInteraction } from './play-interaction.js'
import { renderHandPanel } from './play-hand.js'
import { renderRulesPanel } from './play-rules.js'

// "Full rules" explains the variant and "Piece moves" explains its pieces: one
// pair, and each had its own row down a narrow rail. They are built in
// different places at different moments - the rules panel owns one, the legend
// the other - so whoever finishes last calls this, and it does nothing twice.
function pairSidebarLinks() {
  // Found rather than passed: the two are created in different closures and
  // neither can see the other's variables.
  const open = document.querySelector('.game-play-legend-open')
  const rulesBtn = document.querySelector('.rules-link-btn')
  if (!rulesBtn || !open) return
  const legendContainer = open.parentNode
  if (!legendContainer) return
  legendContainer.classList.add('game-play-links')
  if (rulesBtn.parentNode !== legendContainer) legendContainer.insertBefore(rulesBtn, open)
}
import { buildLegend } from './play-legend.js'
import { EMBED_PANELS, embedActions } from './embed-layout.js'
import { moveToSAN } from '../packages/plugins/chess/index.js'
import { getDraft, resolveDraftId, listDrafts, WORKING_ID } from './create-drafts.js'
import { buildResolvedFromState } from './create-state.js'
import { resolveVariantBoard, loadBoardContent } from './variant-frontmatter.js'

const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert']

// Variant keys that address a create-page draft rather than a rules file.
const DRAFT_PREFIX = 'draft:'

const FAMILY_AI_OPTIONS = {
  chess: [
    { value: 'beginner', label: 'Beginner — random captures' },
    { value: 'easy', label: 'Easy — shallow tactics' },
    { value: 'medium', label: 'Medium — 5-ply search' },
    { value: 'hard', label: 'Hard — deep search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
  go: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — random' },
    { value: 'medium', label: 'Medium — weak MCTS' },
    { value: 'hard', label: 'Hard — MCTS 2k iter' },
    { value: 'expert', label: 'Expert — MCTS 5k iter' },
  ],
  draughts: [
    { value: 'beginner', label: 'Beginner — random captures' },
    { value: 'easy', label: 'Easy — material count' },
    { value: 'medium', label: 'Medium — material count' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — deepest search' },
  ],
  shogi: [
    { value: 'beginner', label: 'Beginner — random captures' },
    { value: 'easy', label: 'Easy — material count' },
    { value: 'medium', label: 'Medium — material count' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — deepest search' },
  ],
  xiangqi: [
    { value: 'beginner', label: 'Beginner — random captures' },
    { value: 'easy', label: 'Easy — material count' },
    { value: 'medium', label: 'Medium — material count' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — deepest search' },
  ],
  reversi: [
    { value: 'beginner', label: 'Beginner — shallow, noisy' },
    { value: 'easy', label: 'Easy — shallow' },
    { value: 'medium', label: 'Medium — 5-ply positional' },
    { value: 'hard', label: 'Hard — 5-ply deterministic' },
    { value: 'expert', label: 'Expert — full depth (3s)' },
  ],
  halma: [
    { value: 'beginner', label: 'Beginner — random hops' },
    { value: 'easy', label: 'Easy — advance bias' },
    { value: 'medium', label: 'Medium — distance eval' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
  mancala: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — seed count' },
    { value: 'medium', label: 'Medium — capture aware' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
  hex: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — MCTS 300 iter' },
    { value: 'medium', label: 'Medium — MCTS 800 iter' },
    { value: 'hard', label: 'Hard — MCTS 2k iter' },
    { value: 'expert', label: 'Expert — MCTS 5k iter' },
  ],
  morris: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — mill count' },
    { value: 'medium', label: 'Medium — mobility' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
  backgammon: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — pip count' },
    { value: 'medium', label: 'Medium — positional' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
  race: [
    { value: 'beginner', label: 'Beginner — random' },
    { value: 'easy', label: 'Easy — advance bias' },
    { value: 'medium', label: 'Medium — position eval' },
    { value: 'hard', label: 'Hard — deeper search' },
    { value: 'expert', label: 'Expert — full strength' },
  ],
}

export function createPlaySession(options = {}) {
  // A game played with cards, tiles or dice has a table, not a board: hands
  // that only their seat may see, and moves made by picking cards (#176).
  if (getPlugin(options.family)?.factory?.interaction === 'cards') return createCardSession(options)

  const {
    family,
    variant,
    container,
    handContainer = null,
    capturedContainer = null,
    legendContainer = null,
    opponent = 'ai',
    difficulty = 'medium',
    theme = 'classic',
    seat = '0',
    pieceSet = 'auto',
    flags = [],
    embed = null,
    labels = true,
    draftId = null,
    onStatus = null,
    onCapture = null,
  } = options

  let game = null
  let ctrl = null
  let ai = null
  let scoring = null
  let deadStones = []
  let currentTheme = theme
  let currentPieceSet = pieceSet
  let captured = {}
  let flipped = !!options.flipped
  let currentAnimStyle = options.animStyle || ANIM_THEME.defaultStyle
  let currentAnimSpeed = options.animSpeed || ANIM_THEME.defaultSpeed
  let currentPieceStyle = options.pieceStyle || 'auto'
  let resolvedBoard = null
  let recolouredImages = null

  // The board as the draw path hands it to the renderer, symbol map included,
  // so asking whether a set can draw it asks about the board that is drawn.
  function piecesAsDrawn() {
    const fenMap = resolvedBoard.plugins?.[family]?.render?.fenMap
    return fenMap ? { ...resolvedBoard, pieces: { ...resolvedBoard.pieces, fenMap } } : resolvedBoard
  }

  function pieceSetGapsFor(setId) {
    return pieceSetGaps(piecesAsDrawn(), setId, getGalleryIndex() || [], { vocabulary: game ? pluginFor()?.vocabulary : undefined })
  }

  // Whether the check can see this board at all. Where the variant's own set
  // fails it, the board is drawn some way the check does not follow (a
  // topology that draws its own pieces), and it says nothing about other sets.
  let pieceCheckSees = null
  function pieceCheckApplies() {
    if (pieceCheckSees === null) {
      const own = resolvedBoard?.pieces?.set
      pieceCheckSees = !!own && pieceSetGapsFor(own).length === 0
    }
    return pieceCheckSees
  }

  // Whether a set draws every piece this variant puts on the board.
  function drawsWith(setId) {
    if (!setId || setId === 'auto') return true
    if (!resolvedBoard) return false
    if (!(getGalleryIndex() || []).some(s => s.id === setId)) return false
    return !pieceCheckApplies() || pieceSetGapsFor(setId).length === 0
  }

  // A set asked for by name (the URL, an embed, the bridge) that cannot draw
  // this variant gives way to the variant's own pieces rather than a board with
  // blanks or one image repeated (engine#212).
  function drawablePieceSet(setId) {
    if (drawsWith(setId)) return setId || 'auto'
    const gaps = pieceSetGapsFor(setId)
    console.warn(`[game-play] Piece set '${setId}' cannot draw ${family}/${variant} (${gaps.slice(0, 3).join(', ')}${gaps.length > 3 ? ', ...' : ''}): using the variant's own pieces`)
    return 'auto'
  }
  let cells = null
  let moveHistory = []
  let boardSnapshot = null
  let sliceSnapshot = null
  let captureHistory = []
  const fogViewSide = parseInt(seat, 10) || 0

  function playerNames() {
    return game?.raw?.definition?.players?.names || []
  }

  function pluginFor() {
    return findFamilyPlugin(game.raw.registry.getPlugins(), family)
  }

  async function start() {
    scoring = null
    deadStones = []
    moveHistory = []
    captured = {}
    boardSnapshot = null
    sliceSnapshot = null
    captureHistory = []

    // The draft is part of the session's configuration, not of the page URL.
    // It used to be read from location.search here, while updateURL() rebuilt
    // the query string from location.search and so carried `draft` forward
    // forever: picking a different variant reloaded the draft and ignored the
    // choice. Reading it from options means restart({ variant }) drops it,
    // because the caller did not pass it.
    const draftState = draftId ? getDraft(draftId)?.state : null

    let frontmatterDef
    if (draftState) {
      // A draft names its board file as the variant did and does not carry the
      // file's contents, so it is fetched here as it is for a variant. Without
      // it a Landlord's Game draft played with no board to play on.
      resolvedBoard = await loadBoardContent(buildResolvedFromState(draftState), RULES_BASE + 'games/')
      frontmatterDef = definitionFromResolved(family, variant, resolvedBoard, {})
    } else {
      const variantCfg = getVariantConfig(family, variant) || {}
      const playable = getPlayableVariants(family)
      const variantEntry = playable.find(e => e.variant === variant)
      const slug = variantEntry?.slug || variant
      // A board game may live under content/games/<game>/ like a card game
      // (the Square Grid hub): the manifest records where, as the card table reads it.
      resolvedBoard = await resolveVariantBoard(family, variantCfg, variant, slug, variantEntry?.path)
      frontmatterDef = definitionFromResolved(family, variant, resolvedBoard, variantCfg)
    }
    // An embed may ask for a bare board (labels=0): the layout then keeps no
    // margin for coordinates either.
    if (labels === false) resolvedBoard = { ...resolvedBoard, render: { ...(resolvedBoard.render || {}), labels: false } }

    const variantKey = flags.length ? serializeVariantKey(variant, flags) : variant
    const rngSeed = Math.floor(Math.random() * 1000000)
    game = createGameForFamily(family, { variant: variantKey, definition: frontmatterDef, rngSeed })
    captured = Object.fromEntries(playerNames().map((_, i) => [i, []]))
    recolouredImages = null
    if (playerNames().length > 2 && resolvedBoard.pieces?.set) {
      const gallery = getGalleryIndex() || []
      recolouredImages = await loadRecolouredPieces(resolvedBoard.pieces.set, gallery)
    }
    const topo = resolvedBoard.topology
    if (topo.type === 'grid' && topo.rows && topo.cols) {
      cells = createCellAddressing({
        rows: topo.rows,
        cols: topo.cols,
        idStyle: resolvedBoard.render?.idStyle || 'algebraic',
        // A layered board draws one grid per layer and its cell ids carry the
        // layer, so the addressing has to know how many there are.
        layers: topo.layers || 1,
      })
    } else if (topo.type === 'grid' && !topo.rows && !topo.cols) {
      // Irregular grids (cells-only, e.g. crazy-38s) — use direct addressing
      cells = createDirectAddressing()
    } else {
      // Non-grid topologies (hex, graph, track, etc.) — use direct addressing
      // Their SVG data-sq values match the move identifiers directly
      cells = createDirectAddressing()
    }
    await loadGalleryIndex()
    pieceCheckSees = null
    currentPieceSet = drawablePieceSet(currentPieceSet)

    ai = opponent === 'ai'
      ? createAI(family, variant, { difficulty, definition: frontmatterDef })
      : null

    if (ai) {
      const aiBoard = ai.simulator.getLegalMoves(game.getState().slice, 0)
      const gameBoard = game.getLegalMoves()
      if (aiBoard.length !== gameBoard.length) {
        console.error(`[AI GUARD] Instance mismatch for ${family}/${variant}: AI sees ${aiBoard.length} moves, game sees ${gameBoard.length}. AI is searching a different board.`)
      }
    }

    const names = playerNames()
    let humanIdx
    if (seat === '0' && names.length > 2) {
      const state = game.getState()
      humanIdx = defaultSeatFor(
        state?.slice?.board || [],
        resolvedBoard.topology?.cols || 0,
        names.length,
        resolvedBoard.defaultSeat,
      )
    } else {
      humanIdx = resolveHumanIndex(seat, names)
    }
    const players = {}
    for (let i = 0; i < names.length; i++) {
      players[names[i]] = (ai && i !== humanIdx) ? 'ai' : 'human'
    }

    ctrl = createGameController(game.raw, {
      family,
      players,
      interactionModel: resolvedBoard.interaction || resolvedBoard.interactionModel,
      aiDifficulty: difficulty,
      aiPickMove: ai
        ? () => {
            const slice = game.getState().slice
            const idx = currentPlayerIndex()
            const move = ai.pickMove(slice, idx, game.getState().players)
            if (!move) return null
            const legalMoves = game.getLegalMoves()
            const isLegal = legalMoves.some(m => {
              if (m.coord !== undefined) return m.coord === move.coord
              if (m.action) return m.action === move.action && m.to === move.to
              return m.from === move.from && m.to === move.to &&
                (!m.promotion || m.promotion === move.promotion)
            })
            if (!isLegal) {
              console.warn(`[AI] illegal move rejected for ${family}/${variant}: ${JSON.stringify(move)}`)
              return null
            }
            return move
          }
        : null,
      onRender: (game, state) => draw(state),
      onTurnChange: (player) => {
        if (onStatus) onStatus({ text: `${capitalize(player)} to move`, gameOver: false })
      },
      onGameEnd: handleGameEnd,
      onChoiceNeeded: showChoiceDialog,
      // A try the referee turns down (Phantom Go, Kriegspiel): the board is
      // unchanged and the same player tries again.
      onIllegal: (move, player) => {
        if (onStatus) onStatus({ text: `Illegal move. ${capitalize(player)} to move`, gameOver: false })
      },
      onBeforeMove: (move, player) => {
        const slice = game.getState().slice
        sliceSnapshot = slice
        boardSnapshot = slice.board
          ? (Array.isArray(slice.board) ? [...slice.board] : { ...slice.board })
          : null
        if (boardSnapshot) boardSnapshot._legalMoves = ctrl ? ctrl.getLegalMoves() : null
      },
      onMove: (move, player) => {
        // A game that hides moves says what the viewing seat is told of this
        // one (engine#224): Phantom Go's referee announces a capture but never
        // the point played.
        const told = toldOfMove(move, player)
        const notation = told ? told.notation : moveToNotation(move, player)
        moveHistory.push({ move, player, notation, seen: told ? told.seen : true })
        const isCapture = move.capture || (move.captures && move.captures.length > 0) || move.enPassant || move.pulled !== undefined
        if (isCapture && boardSnapshot) {
          detectCaptures(move, player, boardSnapshot)
        } else {
          captureHistory.push({ side: playerNames().indexOf(player), pieces: [] })
        }
        boardSnapshot = null
        if (isCapture && onCapture) onCapture(move)
        if (isCapture && move.to !== undefined) captureBurst(move.to)
        if (onStatus) onStatus({ text: `${capitalize(game.currentPlayer())} to move`, gameOver: false, lastMove: notation })
        // A move the viewing seat was not shown goes to the host as it was told.
        if (embed) embed.post('move', { move: told && !told.seen ? { told: notation } : move, state: summarise() })
      },
      onAnimateMove: (move, state, done) => {
        const variantCfg = getVariantConfig(family, variant) || {}
        if (variantCfg.visibility) { done(); return }
        const duration = ANIM_THEME.speeds[currentAnimSpeed] || 0
        if (duration <= 0) { done(); return }
        animateMove(move, duration, done)
      },
      onUndo: () => {
        // Controller undoes 1 or 2 moves; sync our histories to match
        // The controller's undoStack length after undo tells us the move count
        const undoCount = ctrl.getState().undoCount
        while (moveHistory.length > undoCount) moveHistory.pop()
        while (captureHistory.length > undoCount) captureHistory.pop()
        // Rebuild captured state from remaining history
        captured = Object.fromEntries(playerNames().map((_, i) => [i, []]))
        for (const entry of captureHistory) {
          for (const piece of entry.pieces) {
            const capturer = piece._capturer !== undefined ? piece._capturer : entry.side
            const clean = { ...piece }
            delete clean._capturer
            captured[capturer].push(clean)
          }
        }
        renderCaptured()
      },
    })

    if (onStatus) onStatus({ text: `${capitalize(game.currentPlayer())} to move`, gameOver: false })

    if (embed) embed.post('ready', { family, variant, state: summarise() })
    draw()
    // After the first draw: the legend reads the board's own cells to learn
    // which squares exist, and there are none until something has been drawn.
    renderLegend()
    if (capturedContainer) capturedContainer.innerHTML = ''
    return session
  }

  function currentPlayerIndex() {
    return playerNames().indexOf(game.currentPlayer())
  }

  function handleGameEnd(outcome) {
    const result = normaliseOutcome(outcome, playerNames())
    if (result === 'scoring') {
      enterScoringPhase()
      return
    }
    // A partnership is two names and wins together.
    const text = result === 'draw' ? 'Draw'
      : Array.isArray(outcome?.team) ? `${result.split(' & ').map(capitalize).join(' & ')} win!`
      : `${capitalize(result)} wins!`
    report(text, true)
  }

  function enterScoringPhase() {
    const plugin = pluginFor()
    if (!plugin || typeof plugin.score !== 'function') {
      report('scoring', false)
      return
    }
    scoring = plugin.score({ ...game.getState().slice, deadStones })
    const winnerName = normaliseOutcome(scoring.winner, playerNames())
    report(`${capitalize(winnerName)} by ${scoring.margin}`, true)
    draw()
  }

  function toggleDead(cell) {
    const idx = deadStones.indexOf(cell)
    if (idx === -1) deadStones.push(cell)
    else deadStones.splice(idx, 1)
    enterScoringPhase()
  }

  function report(text, gameOver) {
    if (onStatus) onStatus({ text, gameOver, scoring })
    if (embed) embed.post('status', { text, gameOver, family, variant })
  }


  // The status line under the board. The old board renderer had one and the
  // interactive session never wired it up, so a player could see a piece and
  // have no way to learn what it was called, let alone what it does.
  //
  // Everything here is read from the live position and the plugin's own
  // vocabulary. Nothing is written down anywhere: a piece's name is its type,
  // and what it can do is what the engine says it can do.
  const INFO_IDLE = 'Hover over a cell'

  function humanise(type) {
    return String(type || '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  }

  function describeCell(key, label, state = {}) {
    const slice = game.getState().slice
    const piece = Array.isArray(slice.board) ? slice.board[key] : slice.board?.[key]
    const parts = [label]

    if (piece && piece.type) {
      const names = playerNames()
      const owner = names[piece.owner] !== undefined ? capitalize(String(names[piece.owner])) : null
      parts.push(owner ? `${owner} ${humanise(piece.type)}` : humanise(piece.type))
      const depth = piece.under ? piece.under.length : 0
      if (depth) parts.push(`carrying ${depth}`)
    } else {
      parts.push('empty')
    }

    // If something is selected, say what this square is TO it. The board
    // already draws the markers; this says which is which.
    const { selected, legalMoves = [] } = state
    if (selected !== null && selected !== undefined && selected !== key) {
      const move = legalMoves.find(m => clickCellOf(m) === key && m.from === selected)
      if (move) {
        const cellAt = (i) => (Array.isArray(slice.board) ? slice.board[i] : slice.board?.[i])
        if (move.to === move.from) {
          // A capture from afar: the piece stays where it is.
          const victim = cellAt(move.captured)
          parts.push(victim && victim.type ? `capture ${humanise(victim.type)} from afar` : 'capture from afar')
        } else if (move.captured !== undefined && move.captured !== move.to) {
          // A locust capture takes a piece it jumped, not the square it lands
          // on, so the victim has to be named - it is somewhere else.
          const victim = cellAt(move.captured)
          parts.push(victim && victim.type
            ? `capture ${humanise(victim.type)} on ${cells.toId(move.captured)}`
            : 'capture')
        } else if (cellAt(move.to)) {
          parts.push('capture')
        } else {
          parts.push('move here')
        }
        if (move.promotion) parts.push(`promote to ${humanise(move.promotion)}`)
        if (move.castle) parts.push('castling')
      }
    }
    return parts.join(' · ')
  }

  // The line under the board. The board studio's own info bar exists on this
  // page but its canvas is collapsed in play mode, so writing there put the
  // text in an element zero pixels tall - present to a test that reads
  // textContent, invisible to a person. The stage carries its own.
  function stageInfoEl() {
    if (!container || !container.parentElement) return null
    let el = container.parentElement.querySelector('.game-play-hint')
    if (!el) {
      el = document.createElement('p')
      el.className = 'game-play-hint'
      el.textContent = INFO_IDLE
      container.parentElement.appendChild(el)
    }
    return el
  }

  function setInfo(text) {
    const el = stageInfoEl()
    if (el) el.textContent = text
    const legacy = document.getElementById('info-text')
    if (legacy) legacy.textContent = text
  }


  // The legend: every piece a player will meet, and what it can actually do.
  //
  // Rendered once a game rather than every draw, because it does not depend on
  // the position - and it goes through the same renderer the board does, so it
  // is right for a hex or graph board without knowing that either exists.

  // The piece reference, as something you pick up and put down.
  //
  // It lived in the right rail, where eight pieces at three boards each made a
  // column two thousand pixels tall and pushed the board off the screen. The
  // same content across the width of the page is one screenful.
  let legendEls = null

  // A draft from the create page has no variant file, so no metadata. This
  // fell back to a `variantMeta` that was never declared, and the throw it
  // made stopped every "Try in Play" board from drawing at all.
  function variantLabel() {
    const meta = session?.variantMeta
    return (meta && meta.title) || humaniseLabel(variant)
  }

  function humaniseLabel(v) {
    return String(v || '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  }

  function legendOverlay() {
    if (legendEls) return legendEls
    const root = document.createElement('div')
    root.className = 'legend-overlay'
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Piece moves')

    const panel = document.createElement('div')
    panel.className = 'legend-panel'

    const head = document.createElement('div')
    head.className = 'legend-head'
    const title = document.createElement('h2')
    title.className = 'legend-title'
    title.textContent = 'Piece moves'
    const subtitle = document.createElement('p')
    subtitle.className = 'legend-subtitle'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'legend-close'
    close.setAttribute('aria-label', 'Close piece moves')
    close.textContent = 'Close'
    close.addEventListener('click', () => showLegend(false))
    const heads = document.createElement('div')
    heads.appendChild(title)
    heads.appendChild(subtitle)
    head.appendChild(heads)
    head.appendChild(close)

    const grid = document.createElement('div')
    grid.className = 'legend-grid'

    panel.appendChild(head)
    panel.appendChild(grid)
    root.appendChild(panel)
    root.addEventListener('click', (e) => { if (e.target === root) showLegend(false) })
    document.body.appendChild(root)
    legendEls = { root, panel, grid, subtitle, close }
    return legendEls
  }

  function showLegend(open) {
    const els = legendOverlay()
    els.root.hidden = !open
    document.body.classList.toggle('legend-open', open)
    if (open) els.close.focus()
  }

  function onLegendKey(e) {
    if (e.key === 'Escape' && legendEls && !legendEls.root.hidden) showLegend(false)
  }
  document.addEventListener('keydown', onLegendKey)

  function renderLegend() {
    if (!legendContainer || !resolvedBoard) return
    legendContainer.innerHTML = ''
    const overlay = legendOverlay()
    overlay.grid.innerHTML = ''
    const plugin = pluginFor()
    const topo = resolvedBoard.topology || {}
    const rows = topo.rows
    const cols = topo.cols
    if (!plugin || !rows || !cols || !cells || cells.mode !== 'grid') return

    // Which cells exist: a board with voids has holes in it, and standing a
    // piece in one would generate nothing and look broken.
    const playable = new Set()
    for (const el of container.querySelectorAll('[data-sq]')) {
      const i = cells.toIndex(el.getAttribute('data-sq'))
      if (i !== -1 && i !== null && i !== undefined) playable.add(i)
    }

    const slice = game.getState().slice
    const seat = 0
    const entries = buildLegend({
      plugin, slice, rows, cols, playableCells: playable, seat,
      probe: (synthetic) => plugin.getLegalMoves(synthetic, { __players: { currentIndex: seat } }),
    })
    if (!entries.length) return

    // A button in the rail, and the boards themselves in an overlay. Eight
    // pieces of Congo at three boards each is a column two thousand pixels
    // long; the same content laid out across the page is one screen.
    const open = document.createElement('button')
    open.type = 'button'
    open.className = 'btn btn-outline game-play-legend-open'
    open.textContent = 'Piece moves'
    open.addEventListener('click', () => showLegend(true))
    legendContainer.appendChild(open)
    legendContainer.classList.add('game-play-links')
    pairSidebarLinks()
    overlay.subtitle.textContent =
      `${variantLabel()} · what each piece can do, from the position shown`

    const gallery = getGalleryIndex() || []
    const pending = []
    for (const entry of entries) {
      const row = document.createElement('div')
      row.className = 'legend-row'
      if (entry.boards.length > 1) row.classList.add('legend-row--multi')
      if (entry.boards.length > 2) row.classList.add('legend-row--three')
      const name = document.createElement('span')
      name.className = 'legend-name'
      name.textContent = entry.label
      row.appendChild(name)

      const boards = document.createElement('div')
      boards.className = 'legend-boards'
      for (const b of entry.boards) {
        const cell = document.createElement('div')
        cell.className = 'legend-board'
        const synthetic = { ...slice, board: b.board }
        const rendered = themeBoard({ ...resolvedBoard, setup: boardToSetup(synthetic, resolvedBoard.topology) }, currentTheme)
        if (currentPieceSet !== 'auto') rendered.pieces = { ...rendered.pieces, set: currentPieceSet }
        const pieceResult = attachPieceImages(rendered, gallery)
        const svg = renderFromEngine(rendered, {
          pieceImages: pieceResult.images || {},
          pieceSurfaceMap: pieceResult.surfaceMap || {},
          pieceSurface: pieceResult.surface || null,
        })
        if (!svg) continue
        cell.innerHTML = svg
        const svgEl = cell.querySelector('svg')
        if (svgEl) {
          svgEl.setAttribute('width', '100%')
          svgEl.removeAttribute('height')
          // getBBox needs the node laid out, so the dots go on once the whole
          // panel is in the document.
          pending.push([svgEl, b.targets])
        }
        if (b.region) {
          const tag = document.createElement('span')
          tag.className = 'legend-region'
          tag.textContent = b.region.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
          cell.appendChild(tag)
        }
        boards.appendChild(cell)
      }
      row.appendChild(boards)
      if (entry.boards.length > 1) {
        const note = document.createElement('span')
        note.className = 'legend-note'
        note.textContent = 'moves differently depending on where it stands'
        row.appendChild(note)
      }
      overlay.grid.appendChild(row)
    }
    for (const [svgEl, targets] of pending) {
      markTargets(svgEl, targets)
      makeInert(svgEl)
    }
  }

  // A legend board is a picture, not a board. It is rendered by the same
  // renderer as the real one and therefore arrives carrying the same `data-sq`
  // and `pointer-events` attributes - which put eight more e2 squares and
  // several dozen more pieces inside #game-play-root, and broke every selector
  // and piece count that addresses the live board. The attributes are stripped
  // once the dots have been placed, since that is all they were needed for.
  function makeInert(svgEl) {
    for (const el of svgEl.querySelectorAll('[data-sq]')) el.removeAttribute('data-sq')
    for (const el of svgEl.querySelectorAll('[pointer-events]')) el.removeAttribute('pointer-events')
    svgEl.setAttribute('focusable', 'false')
  }

  // A dot on every square the piece can reach.
  //
  // Read from the SVG's own geometry rather than from getBBox, because the
  // legend is built while its overlay is still hidden and a display:none
  // subtree has no layout - every box came back zero and every dot was skipped.
  // The renderer writes real coordinates onto the cells, so they are there to
  // be read whether or not anything has been laid out.
  function cellCentre(el) {
    const num = (name) => Number(el.getAttribute(name))
    if (el.tagName === 'rect') {
      const w = num('width')
      const h = num('height')
      if (!w || !h) return null
      return { x: num('x') + w / 2, y: num('y') + h / 2, size: Math.min(w, h) }
    }
    if (el.tagName === 'circle') {
      const r = num('r')
      if (!r) return null
      return { x: num('cx'), y: num('cy'), size: r * 2 }
    }
    const points = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number)
    if (points.length >= 6) {
      let sx = 0, sy = 0, n = 0
      let minX = Infinity, maxX = -Infinity
      for (let i = 0; i + 1 < points.length; i += 2) {
        sx += points[i]; sy += points[i + 1]; n += 1
        if (points[i] < minX) minX = points[i]
        if (points[i] > maxX) maxX = points[i]
      }
      if (n) return { x: sx / n, y: sy / n, size: maxX - minX }
    }
    return null
  }

  function markTargets(svgEl, targets) {
    const NS = 'http://www.w3.org/2000/svg'
    for (const target of targets) {
      const id = cells.toId(target)
      const el = svgEl.querySelector(`[data-sq="${id}"]`)
      if (!el) continue
      const centre = cellCentre(el)
      if (!centre) continue
      const dot = document.createElementNS(NS, 'circle')
      dot.setAttribute('cx', centre.x)
      dot.setAttribute('cy', centre.y)
      dot.setAttribute('r', Math.max(3, centre.size * 0.22))
      dot.setAttribute('class', 'legend-target')
      dot.setAttribute('pointer-events', 'none')
      svgEl.appendChild(dot)
    }
  }

  // What the page tells a host page about the game. The host is another
  // site, so a game that hides something sends the viewing seat's view and
  // never the master board (engine#177).
  function summarise() {
    const state = game.getState()
    const plugin = pluginFor()
    const slice = game.hasHiddenState() && typeof plugin?.projectForSeat === 'function'
      ? plugin.projectForSeat(state.slice, fogViewSide)
      : state.slice
    return {
      family,
      variant,
      currentPlayer: state.currentPlayer,
      slice,
    }
  }

  function draw(state = {}) {
    if (!container || !ctrl || !resolvedBoard) return

    const { selected, lastMove, legalMoves = [] } = state
    const slice = game.getState().slice
    const visibility = game.getVisibility(fogViewSide)
    let visibleSlice = slice
    if (visibility) {
      const board = slice.board.map((cell, i) => {
        if (!cell) return null
        const k = visibility.get(i)
        if (k === 'unknown') return null
        return cell
      })
      visibleSlice = { ...slice, board }
    } else {
      // A plugin that keeps secrets says what each seat may see (engine#155):
      // L'Attaque's ranks are its owner's alone. The board drawn is the one
      // the viewing seat has, never the whole slice.
      const plugin = pluginFor()
      if (typeof plugin?.projectForSeat === 'function') visibleSlice = plugin.projectForSeat(slice, fogViewSide)
    }
    const setup = boardToSetup(visibleSlice, resolvedBoard.topology)
    const rendered = { ...resolvedBoard, setup }
    // Bashni and Lasca bury captured pieces beneath the piece that took them, so
    // a square can hold a column seven deep and the position string carries only
    // its top - which is who commands it, and not how much is under him. Passed
    // alongside, the way a pit board's seed counts are, because it is a property
    // of the live game rather than of the opening position.
    const depths = columnDepths(visibleSlice, resolvedBoard.topology)
    if (depths) rendered.render = { ...(rendered.render || {}), _columnDepths: depths }
    if (currentPieceSet !== 'auto') {
      rendered.pieces = { ...rendered.pieces, set: currentPieceSet }
    }
    const fenMap = resolvedBoard.plugins?.[family]?.render?.fenMap
    if (fenMap) {
      rendered.pieces = { ...rendered.pieces, fenMap }
    }
    if (resolvedBoard.render?.uniformPieces && rendered.pieces?.vocabulary) {
      const entries = Object.entries(rendered.pieces.vocabulary)
      const [, first] = entries[0]
      rendered.pieces = {
        ...rendered.pieces,
        vocabulary: Object.fromEntries(entries.map(([k]) => [k, first])),
      }
    }
    const boardTheme = BOARD_THEMES[currentTheme] || BOARD_THEMES.classic
    Object.assign(rendered, themeBoard(rendered, currentTheme))
    const gallery = getGalleryIndex() || []
    const pieceResult = attachPieceImages(rendered, gallery)
    const pieceImages = recolouredImages ? { ...pieceResult.images, ...recolouredImages } : (pieceResult.images || {})
    const svg = renderFromEngine(rendered, {
      pieceImages,
      pieceSurfaceMap: pieceResult.surfaceMap || {},
      pieceSurface: pieceResult.surface || null,
      flipped,
    })

    if (!svg) return
    container.innerHTML = svg

    const svgEl = container.querySelector('svg')
    if (svgEl) {
      svgEl.setAttribute('width', '100%')
      svgEl.removeAttribute('height')

      const style = PIECE_STYLES[currentPieceStyle]
      if (style && style.light) {
        applyPieceRecolour(svgEl, style)
      }
      const overlay = createOverlay()

      // A move the viewing seat was not shown is not marked either.
      const unseen = moveHistory.length > 0 && moveHistory[moveHistory.length - 1].seen === false
      if (lastMove && !unseen) {
        if (lastMove.from !== null && lastMove.from !== undefined) paintHighlight(overlay, cells.bbox(lastMove.from, container), boardTheme.lastMove)
        if (lastMove.to !== null && lastMove.to !== undefined) paintHighlight(overlay, cells.bbox(lastMove.to, container), boardTheme.lastMove)
      }

      if (selected !== null && selected !== undefined) {
        paintHighlight(overlay, cells.bbox(selected, container), boardTheme.highlight)
      }

      // The board the viewing seat has: a ring marks a capture, and drawn from
      // the master board it ringed every hidden stone a try would land on.
      const board = visibleSlice.board || []
      const seenTargets = new Set()
      for (const m of legalMoves) {
        const target = clickCellOf(m)
        if (target === undefined || target === null) continue
        // For grid mode, validate numeric bounds; for direct mode, accept any non-null key
        if (typeof target === 'number' && (target < 0 || target >= board.length)) continue
        if (seenTargets.has(target)) continue
        seenTargets.add(target)
        const hasPiece = !!board[target]
        paintIndicator(overlay, cells.bbox(target, container), hasPiece ? boardTheme.ring : boardTheme.dot, hasPiece)
      }

      if (slice.effects && slice.effects.length > 0) {
        for (const effect of slice.effects) {
          const bbox = cells.bbox(effect.sq, container)
          if (bbox) paintEffect(overlay, bbox, effect)
        }
      }

      if (visibility) {
        for (const [pos, knowledge] of visibility) {
          if (knowledge === 'unknown') {
            const bbox = cells.bbox(pos, container)
            if (bbox) paintFog(overlay, bbox)
          }
        }
      }

      // On a multi-board render each board sits in its own <g data-layer>, so
      // the pieces group is a grandchild of the svg rather than a child of it.
      // Inserting relative to the svg then threw "Child to insert before is not
      // a child of this node", which aborted the draw half-finished: Alice
      // Chess showed both boards until the first click and one of them after.
      const allGroups = svgEl.querySelectorAll('g[pointer-events="none"]')
      const piecesGroup = allGroups.length > 0 ? allGroups[allGroups.length - 1] : null
      // The overlay holds highlights for every board, so it belongs to the svg
      // root: put it inside a layer's group and everything it draws inherits
      // that board's translate and lands there. Positions come from
      // cells.bbox, which adds the offset itself.
      const rootPieces = piecesGroup && piecesGroup.parentNode === svgEl ? piecesGroup : null
      if (rootPieces) svgEl.insertBefore(overlay, rootPieces)
      else svgEl.appendChild(overlay)
    }

    bindBoardInteraction(container, cells, {
      onCellClick: (key) => {
        if (scoring) toggleDead(key)
        else ctrl.handleClick(key)
      },
      onCellHover: (key, label) => setInfo(describeCell(key, label, state)),
      onCellOut: () => setInfo(INFO_IDLE),
    })

    // Created with the board so its height is reserved from the start and the
    // board does not shift the first time anyone points at a square.
    stageInfoEl()

    renderHand(slice, state)
  }

  function renderHand(slice, state) {
    if (!handContainer) return
    const hasHands = (slice.hands && slice.hands.some(h => h && h.length > 0)) ||
      (slice.prisons && slice.prisons.some(p => p && p.length > 0))
    const hasPlacement = slice.phase === 'placement' && slice._toPlace && slice._toPlace.some(a => a && a.length > 0)
    if (!hasHands && !hasPlacement) { handContainer.innerHTML = ''; return }
    const names = playerNames()
    const currentIdx = names.indexOf(game.currentPlayer())
    const plugin = pluginFor()
    const vocab = plugin?.vocabulary || {}
    const gallery = getGalleryIndex() || []
    const rendered = { ...resolvedBoard, pieces: { ...resolvedBoard.pieces } }
    if (currentPieceSet !== 'auto') rendered.pieces.set = currentPieceSet
    const pieceResult = attachPieceImages(rendered, gallery)
    const pieceImages = pieceResult.images || {}

    // A row of one seat's own men, offered to that seat to put on the board.
    const rowOf = (source, idx, label) => {
      const counted = {}
      for (const t of source) counted[t] = (counted[t] || 0) + 1
      const pieces = Object.entries(counted).map(([type, count]) => {
        const entry = vocab[type]
        const symbol = entry?.symbols?.[idx]
        const pieceId = symbol ? ownerPrefix(names, idx) + symbol.toUpperCase() : null
        const image = pieceImages[pieceId]
          || pieceImages[symbol]
          || (symbol && pieceImages[symbol.toUpperCase()])
          || null
        return { id: type, label: symbol || type, image, count }
      })
      return { id: names[idx], label, pieces }
    }
    const sides = names.map((name, idx) =>
      rowOf(hasPlacement ? (slice._toPlace[idx] || []) : (slice.hands?.[idx] || []), idx, slice.prisons ? `${name} airfield` : name))
    // Where captured men are held by whoever took them, each seat's men in the
    // other's prison are a second row, armed to rescue one.
    if (slice.prisons && !hasPlacement) {
      names.forEach((name, idx) => {
        const holder = (idx + 1) % names.length
        sides.push(rowOf(slice.prisons[holder] || [], idx, `${name} men held by ${names[holder]}`))
      })
    }

    const dropType = state.dropType || null
    const isHuman = !state.aiThinking
    renderHandPanel(handContainer, {
      sides,
      armed: dropType,
      enabledFor: isHuman ? names[currentIdx] : null,
      onArm: (pieceType) => ctrl.handleHandClick(pieceType),
    })
  }

  function detectCaptures(move, player, prevBoard) {
    const names = playerNames()
    const playerIdx = names.indexOf(player)
    if (!captured[playerIdx]) captured[playerIdx] = []
    const entry = { side: playerIdx, pieces: [] }

    if (move.enPassant && move.captured !== undefined) {
      const piece = prevBoard[move.captured]
      if (piece) {
        entry.pieces.push(piece)
        captured[playerIdx].push(piece)
      }
    } else if (move.captures && move.captures.length > 0) {
      for (const pos of move.captures) {
        const piece = prevBoard[pos]
        if (piece) {
          entry.pieces.push({ ...piece, _capturer: playerIdx })
          captured[playerIdx].push(piece)
        }
      }
    } else if (move.to !== undefined) {
      // A capture made standing still names its victim's cell as `captured`;
      // `to` is the capturer's own square. Hole Chess's pull takes a second
      // piece on the same move, named `pulled`.
      const cells = [move.captured ?? move.to]
      if (move.pulled !== undefined) cells.push(move.pulled)
      for (const cell of cells) {
        const piece = prevBoard[cell]
        if (piece) {
          entry.pieces.push(piece)
          captured[playerIdx].push(piece)
        }
      }
    }

    captureHistory.push(entry)
    renderCaptured()
  }

  function renderCaptured() {
    if (!capturedContainer) return
    capturedContainer.innerHTML = ''

    const names = playerNames()
    const plugin = pluginFor()
    const vocab = plugin?.vocabulary || {}
    const gallery = getGalleryIndex() || []
    const rendered = { ...resolvedBoard, pieces: { ...resolvedBoard.pieces } }
    if (currentPieceSet !== 'auto') rendered.pieces.set = currentPieceSet
    const pieceResult = attachPieceImages(rendered, gallery)
    const pieceImages = pieceResult.images || {}

    const hasPieces = names.some((_, i) => captured[i] && captured[i].length > 0)
    if (!hasPieces) return

    for (let side = 0; side < names.length; side++) {
      const pieces = captured[side]
      if (pieces.length === 0) continue

      const row = document.createElement('div')
      row.className = 'captured-row'

      const label = document.createElement('span')
      label.className = 'captured-label'
      label.textContent = (names[side] || `Player ${side + 1}`) + ':'
      row.appendChild(label)

      const counted = {}
      for (const piece of pieces) {
        const entry = vocab[piece.type]
        const opOwner = typeof piece.owner === 'number' ? piece.owner : side
        const symbol = entry?.symbols?.[opOwner]
        const key = symbol || piece.type
        if (!counted[key]) counted[key] = { symbol, owner: opOwner, type: piece.type, count: 0 }
        counted[key].count++
      }

      for (const [key, info] of Object.entries(counted)) {
        const el = document.createElement('span')
        el.className = 'captured-piece'

        const pieceId = info.symbol
          ? ownerPrefix(names, info.owner) + info.symbol.toUpperCase()
          : null
        const imgSrc = pieceImages[pieceId] || pieceImages[info.symbol] || null

        if (imgSrc) {
          const img = document.createElement('img')
          img.src = imgSrc
          img.alt = info.symbol || info.type
          img.className = 'captured-piece-img'
          el.appendChild(img)
        } else {
          const txt = document.createElement('span')
          txt.className = 'captured-piece-text'
          txt.textContent = info.symbol || info.type
          el.appendChild(txt)
        }

        if (info.count > 1) {
          const badge = document.createElement('span')
          badge.className = 'captured-count'
          badge.textContent = info.count
          el.appendChild(badge)
        }

        row.appendChild(el)
      }

      capturedContainer.appendChild(row)
    }
  }

  // What a choice button says. A choice is whatever the candidate moves differ
  // in: a piece type (promotion, a flip's `becomes`), or a cell (a mill's
  // `remove`, free castling's `rookTo`). This read `choice[0]` of every choice,
  // which threw on a cell number. A cell is named as the board names it, after
  // the question: "Rook To: g1". A candidate without the field is "None".
  // A choice of what a piece becomes reads as the piece. Any other field is
  // named with its value: "Release: Bishop", "Release: none".
  function choiceLabel(choice, key) {
    const named = key && key !== 'promotion' && key !== 'type'
    const field = named ? humanise(String(key).replace(/([a-z])([A-Z])/g, '$1 $2')) : ''
    if (choice === null || choice === undefined) return named ? `${field}: none` : 'None'
    if (typeof choice === 'string' && named) return `${field}: ${humanise(choice)}`
    if (typeof choice === 'number') {
      const id = cells && cells.toId(choice)
      return `${humanise(String(key || '').replace(/([a-z])([A-Z])/g, '$1 $2'))}: ${id || choice}`
    }
    return humanise(choice)
  }

  function showChoiceDialog(choices, player, resolve, key) {
    const dialog = document.createElement('div')
    dialog.className = 'game-play-choice-dialog'
    for (const choice of choices) {
      const btn = document.createElement('button')
      btn.className = 'choice-btn'
      btn.textContent = choiceLabel(choice, key)
      btn.addEventListener('click', () => {
        dialog.remove()
        resolve(choice)
      })
      dialog.appendChild(btn)
    }
    container.appendChild(dialog)
  }

  function animateMove(move, duration, done) {
    if (!container || !cells || duration <= 0) { done(); return }
    if (move.from === undefined || move.from === null) { done(); return }
    const fromPos = cells.centre(move.from, container)
    const toPos = cells.centre(move.to, container)
    if (!fromPos || !toPos) { done(); return }
    if (!Number.isFinite(fromPos.x) || !Number.isFinite(fromPos.y) ||
        !Number.isFinite(toPos.x) || !Number.isFinite(toPos.y)) {
      console.warn('[game-play] animateMove: NaN coordinates, skipping', { from: move.from, to: move.to, fromPos, toPos })
      done(); return
    }

    const svgEl = container.querySelector('svg')
    if (!svgEl) { done(); return }

    const pieceEls = svgEl.querySelectorAll('image')
    let pieceEl = null
    for (const el of pieceEls) {
      const ix = parseFloat(el.getAttribute('x'))
      const iy = parseFloat(el.getAttribute('y'))
      const size = parseFloat(el.getAttribute('width'))
      const cx = ix + size / 2
      const cy = iy + size / 2
      if (Math.abs(cx - fromPos.x) < size * 0.5 && Math.abs(cy - fromPos.y) < size * 0.5) {
        pieceEl = el
        break
      }
    }
    if (!pieceEl) { done(); return }

    // A variant that declares pieceRotations renders each piece as
    //   <g transform="rotate(a cx cy)"><image x y .../></g>
    // so a transform set on the <image> is applied in the rotated frame, not in
    // board space. On four-player shogi that sent red's pieces ninety degrees
    // off for the length of the animation before the re-render snapped them to
    // the right square: "moves the wrong way, then corrects itself".
    //
    // Animate the group instead, keeping its rotation as a suffix. Transforms
    // apply outermost first, so `translate(...) rotate(...)` rotates the piece
    // about its own centre and then moves it in the parent's coordinates.
    const parent = pieceEl.parentElement
    const baseTransform = parent && parent.tagName.toLowerCase() === 'g'
      && /rotate\(/.test(parent.getAttribute('transform') || '')
      ? parent.getAttribute('transform')
      : null
    const animEl = baseTransform ? parent : pieceEl
    const setTransform = t => animEl.setAttribute('transform', baseTransform ? `${t} ${baseTransform}` : t)

    const dx = toPos.x - fromPos.x
    const dy = toPos.y - fromPos.y
    const style = currentAnimStyle || ANIM_THEME.defaultStyle

    if (style === 'warp') {
      const fadeOut = duration * 0.35
      const fadeIn = duration * 0.35
      const start = performance.now()
      function warpFrame(now) {
        const elapsed = now - start
        if (elapsed < fadeOut) {
          pieceEl.setAttribute('opacity', 1 - elapsed / fadeOut)
          requestAnimationFrame(warpFrame)
        } else if (elapsed < fadeOut + 50) {
          pieceEl.setAttribute('opacity', '0')
          setTransform(`translate(${dx}, ${dy})`)
          requestAnimationFrame(warpFrame)
        } else if (elapsed < fadeOut + 50 + fadeIn) {
          const tp = (elapsed - fadeOut - 50) / fadeIn
          pieceEl.setAttribute('opacity', tp)
          requestAnimationFrame(warpFrame)
        } else {
          pieceEl.setAttribute('opacity', '1')
          done()
        }
      }
      requestAnimationFrame(warpFrame)
      return
    }

    if (style === 'arc') {
      const dist = Math.sqrt(dx * dx + dy * dy)
      const lift = -dist * 0.3
      const start = performance.now()
      function arcFrame(now) {
        const t = Math.min((now - start) / duration, 1)
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
        const cx = dx * ease
        const cy = dy * ease + lift * Math.sin(ease * Math.PI)
        setTransform(`translate(${cx}, ${cy})`)
        if (t < 1) requestAnimationFrame(arcFrame)
        else done()
      }
      requestAnimationFrame(arcFrame)
      return
    }

    const easeOut = t => 1 - Math.pow(1 - t, 3)
    const bounceEase = t => {
      const n = 7.5625, d = 2.75
      let tl = t
      if (tl < 1/d) return n*tl*tl
      if (tl < 2/d) return n*(tl-=1.5/d)*tl+0.75
      if (tl < 2.5/d) return n*(tl-=2.25/d)*tl+0.9375
      return n*(tl-=2.625/d)*tl+0.984375
    }
    const easeFn = style === 'bounce' ? bounceEase : easeOut

    const start = performance.now()
    function frame(now) {
      const t = Math.min((now - start) / duration, 1)
      const p = easeFn(t)
      setTransform(`translate(${dx * p}, ${dy * p})`)
      if (t < 1) requestAnimationFrame(frame)
      else done()
    }
    requestAnimationFrame(frame)
  }

  function captureBurst(pos) {
    if (!container || !cells) return
    const c = cells.centre(pos, container)
    if (!c) return
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) {
      console.warn('[game-play] captureBurst: NaN coordinates, skipping', { pos, centre: c })
      return
    }
    const svgEl = container.querySelector('svg')
    if (!svgEl) return
    const ns = 'http://www.w3.org/2000/svg'
    const bt = CAPTURE_BURST_THEME
    const g = document.createElementNS(ns, 'g')
    g.setAttribute('pointer-events', 'none')
    for (let i = 0; i < bt.particles; i++) {
      const angle = (Math.PI * 2 * i) / bt.particles
      const particle = document.createElementNS(ns, 'circle')
      particle.setAttribute('cx', c.x)
      particle.setAttribute('cy', c.y)
      particle.setAttribute('r', bt.radius)
      particle.setAttribute('fill', bt.colors[i % bt.colors.length])
      particle.setAttribute('opacity', '1')
      g.appendChild(particle)
      const dist = c.w * bt.spread
      const tx = Math.cos(angle) * dist
      const ty = Math.sin(angle) * dist
      particle.animate([
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(${tx}px,${ty}px)`, opacity: 0 },
      ], { duration: bt.duration, easing: bt.easing, fill: 'forwards' })
    }
    svgEl.appendChild(g)
    setTimeout(() => g.remove(), bt.duration + 50)
  }

  function findCell(idx) {
    return cells.find(idx, container)
  }


  function coerceKey(raw) {
    const asNumber = Number(raw)
    if (!Number.isNaN(asNumber)) return asNumber
    if (!raw || raw.length < 2) return raw
    const idx = cells.toIndex(raw)
    return idx >= 0 ? idx : raw
  }

  function applyPieceRecolour(svgEl, style) {
    const ns = 'http://www.w3.org/2000/svg'
    let defs = svgEl.querySelector('defs')
    if (!defs) { defs = document.createElementNS(ns, 'defs'); svgEl.prepend(defs) }

    for (const side of ['light', 'dark']) {
      const colors = style[side]
      if (!colors) continue
      const filterId = `recolor-${side}`
      const filter = document.createElementNS(ns, 'filter')
      filter.setAttribute('id', filterId)
      filter.setAttribute('color-interpolation-filters', 'sRGB')

      const [r, g, b] = hexToRgb(colors.fill)
      const [sr, sg, sb] = hexToRgb(colors.stroke)
      const matrix = document.createElementNS(ns, 'feColorMatrix')
      matrix.setAttribute('type', 'matrix')
      matrix.setAttribute('values', [
        `${(r - sr) / 255} 0 0 0 ${sr / 255}`,
        `0 ${(g - sg) / 255} 0 0 ${sg / 255}`,
        `0 0 ${(b - sb) / 255} 0 ${sb / 255}`,
        `0 0 0 1 0`,
      ].join(' '))
      filter.appendChild(matrix)
      defs.appendChild(filter)
    }

    const images = svgEl.querySelectorAll('image[href]')
    for (const img of images) {
      const href = img.getAttribute('href') || ''
      const isDark = /\/b[A-Z]/.test(href) || /\bb[A-Z]/.test(href)
      img.setAttribute('filter', `url(#recolor-${isDark ? 'dark' : 'light'})`)
    }
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '')
    const n = h.length === 3
      ? parseInt(h[0]+h[0]+h[1]+h[1]+h[2]+h[2], 16)
      : parseInt(h, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }

  function resolveHumanIndex(seat, names) {
    if (/^\d+$/.test(seat)) return parseInt(seat, 10)
    const idx = names.indexOf(seat)
    if (idx !== -1) return idx
    return 0
  }


  // How many pieces stand on each square, where that can be more than one.
  // Null for every board that cannot stack, so nothing else changes.
  function columnDepths(slice, topo) {
    const board = slice?.board
    const cols = topo?.cols
    const rows = topo?.rows
    if (!Array.isArray(board) || !cols || !rows) return null
    let any = false
    const depths = {}
    for (let i = 0; i < board.length; i++) {
      const cell = board[i]
      const buried = cell && Array.isArray(cell.under) ? cell.under.length : 0
      if (buried <= 0) continue
      const file = 'abcdefghijklmnopqrstuvwxyz'[i % cols]
      const rank = rows - Math.trunc(i / cols)
      depths[`${file}${rank}`] = buried + 1
      any = true
    }
    return any ? depths : null
  }

  function boardToSetup(slice, topo) {
    const plugin = pluginFor() || {}
    return serialiseBoard(slice, topo, plugin.vocabulary || {}, { players: playerNames(), plugin })
  }

  // A plugin may know things about its own move that no generic writer can
  // reconstruct from the move object: landlords rolls its dice inside applyMove
  // and puts them in the resulting slice, so a log written from the move alone
  // said only "roll" for every turn of the game.
  function describeFromPlugin(move, playerName) {
    if (!game) return null
    let plugin = null
    try { plugin = pluginFor() } catch { return null }
    if (!plugin || typeof plugin.describeMove !== 'function') return null
    const seat = playerName ? playerNames().indexOf(playerName) : -1
    try {
      const text = plugin.describeMove(move, sliceSnapshot, game.getState().slice, seat < 0 ? undefined : seat)
      return (typeof text === 'string' && text) ? text : null
    } catch (err) {
      console.warn(`[play] describeMove failed for ${family}:`, err)
      return null
    }
  }

  // `{ notation, seen }` when the plugin limits what the viewing seat learns
  // of a move, or null when the seat sees it whole.
  // A game that hides state and does not say what its moves tell is taken to
  // tell nothing, as a session does (engine#177).
  function toldOfMove(move, playerName) {
    let plugin = null
    try { plugin = pluginFor() } catch { return null }
    if (!plugin || !game.hasHiddenState()) return null
    if (playerNames().indexOf(playerName) === fogViewSide) return null
    if (typeof plugin.describeMoveForSeat !== 'function') return { notation: '?', seen: false }
    const told = plugin.describeMoveForSeat(move, sliceSnapshot, game.getState().slice, fogViewSide)
    if (!told) return null
    const named = (told.cells || []).map(cell => cells.toId(cell) || String(cell))
    return { notation: [told.text, ...named].filter(Boolean).join(' ') || '?', seen: told.seen !== false }
  }

  function moveToNotation(move, playerName) {
    const described = describeFromPlugin(move, playerName)
    if (described) return described
    // Algebraic notation is a two-player convention, and its disambiguation
    // assumes one other army. Djambi has four, all with the same piece types,
    // so SAN disambiguated against three opponents at once and produced
    // "M9d9" and "Maa4" - a log nobody can read. Plain coordinates below say
    // what happened.
    // SAN names a square as a file and a rank, which cannot say WHICH board a
    // move was played on. On a layered game it wrote every move as though both
    // boards were one, and the log came out blank. The plain from-to form uses
    // the cell ids, which carry the layer - and Alice's own frontmatter asks
    // for `alice-algebraic` rather than SAN.
    const layered = (resolvedBoard?.topology?.layers || 1) > 1
    if (family === 'chess' && !layered && playerNames().length <= 2) {
      const board = boardSnapshot || game.getState().slice?.board
      const topo = resolvedBoard?.topology
      const legal = boardSnapshot?._legalMoves || null
      return moveToSAN(move, board, topo, legal)
    }
    if (move.action && move.from === undefined) {
      const target = move.to !== undefined ? (cells.toId(move.to) || String(move.to)) : ''
      return target ? `${move.action}@${target}` : move.action
    }
    if (move.action) return move.action
    if (move.coord !== undefined) {
      return cells.toId(move.coord) || String(move.coord)
    }
    const from = cells.toId(move.from) || String(move.from)
    const to = cells.toId(move.to) || String(move.to)
    const sep = move.captures && move.captures.length > 0 ? 'x' : '-'
    return `${from}${sep}${to}`
  }

  function getFEN() {
    if (!game || !resolvedBoard) return ''
    return boardToSetup(game.getState().slice, resolvedBoard.topology)
  }

  // Asked from inside the session, because the plugin and the game live here.
  // The first attempt at this reached for `game` from the outer interface
  // scope, where it does not exist, and took the whole play page down with
  // `ReferenceError: game is not defined`.
  function describeSeats() {
    if (!game) return []
    let plugin = null
    try { plugin = pluginFor() } catch { return [] }
    if (!plugin || typeof plugin.describeSeat !== 'function') return []
    const slice = game.getState().slice
    const names = playerNames()
    const current = game.currentPlayer()
    const rows = []
    for (let seat = 0; seat < names.length; seat++) {
      let detail = null
      try { detail = plugin.describeSeat(slice, seat) } catch { detail = null }
      if (!detail) continue
      rows.push({ name: names[seat], detail, active: names[seat] === current })
    }
    return rows
  }

  const session = {
    get controller() { return ctrl },
    get game() { return game },
    get scoring() { return scoring },
    get history() { return moveHistory },
    get fen() { return getFEN() },
    get setup() { return resolvedBoard?.setup || null },
    get variantMeta() { return resolvedBoard?._variantMeta || null },
    get resolved() { return resolvedBoard },
    get playerNames() { return playerNames() },
    start,
    draw,
    summarise,
    describeSeats,
    pass: () => ctrl.performAction('pass'),
    resign: () => ctrl.performAction('resign'),
    undo: () => ctrl.undo(),
    // The session object exists from the moment it is built; the controller
    // arrives when start() runs. Anything that reads the session in between -
    // renderActions does, on every load - was throwing here and having the
    // error swallowed by the page's own error handler.
    actions: () => (ctrl ? ctrl.getAvailableActions() : []),
    setTheme(next) {
      if (BOARD_THEMES[next]) { currentTheme = next; draw() }
    },
    setPieceSet(next) {
      currentPieceSet = drawablePieceSet(next); draw()
    },
    // Whether a set draws every piece this variant puts on the board.
    drawsWith,
    setPieceStyle(next) {
      if (PIECE_STYLES[next]) { currentPieceStyle = next; draw() }
    },
    setAnimStyle(next) {
      if (ANIM_THEME.styles.includes(next)) currentAnimStyle = next
    },
    setAnimSpeed(next) {
      if (ANIM_THEME.speeds[next] !== undefined) currentAnimSpeed = next
    },
    flip() {
      flipped = !flipped
      // Every board is drawn turned round with its ids (engine#228), so the
      // addressing does not change; only the drawing does.
      if (ctrl) ctrl.setFlipped(flipped)
    },
    markDead: toggleDead,
  }

  return session
}

export async function initGamePlay(container, defaults = {}) {
  const params = parseEmbedParams(location.search, { family: 'chess', ...defaults })
  let family = params.family
  await Promise.all([loadVariantManifest(), loadPlayabilityManifest(), loadGalleryIndex()])

  const FAMILY_PLAYER_NAMES = {
    chess: ['White', 'Black'],
    go: ['Black', 'White'],
    draughts: ['White', 'Black'],
    xiangqi: ['Red', 'Black'],
    shogi: ['Sente', 'Gote'],
    reversi: ['Black', 'White'],
  }

  function titleCase(name) {
    return String(name).charAt(0).toUpperCase() + String(name).slice(1)
  }

  // Seat labels come from the variant's own `players` list when it has one,
  // so a four-army variant offers four seats with its own colour names. The
  // per-family table is only a fallback for the two-player case, where the
  // conventional label ("Sente", "Gote") differs from the engine's own
  // ("white", "black").
  function seatOptionsForFamily(f, declaredNames) {
    if (Array.isArray(declaredNames) && declaredNames.length > 2) {
      return declaredNames.map((name, i) => ({ value: String(i), label: titleCase(name) }))
    }
    const names = FAMILY_PLAYER_NAMES[f] || ['Player 1', 'Player 2']
    return names.map((name, i) => ({ value: String(i), label: name }))
  }

  function rebuildSeatSelect(f, declaredNames) {
    const opts = seatOptionsForFamily(f, declaredNames)
    const previous = seatSelect.value
    seatSelect.innerHTML = ''
    for (const opt of opts) {
      const o = document.createElement('option')
      o.value = opt.value
      o.textContent = opt.label
      seatSelect.appendChild(o)
    }
    // keep the current seat if it still exists, otherwise fall back to seat 0
    seatSelect.value = opts.some(o => o.value === previous) ? previous : '0'
  }

  // A draft is a variant of its family like any other, so it belongs in the
  // variant list rather than in a URL flag that survives every other choice.
  // Listing it here is what makes switching away from it, and back to it,
  // ordinary behaviour instead of a special case.
  function draftEntriesFor(f) {
    const records = [...listDrafts()]
    const working = getDraft(WORKING_ID)
    if (working) records.unshift(working)
    return records
      // Every topology plays, a card table's included (engine#195).
      .filter(r => (r.state?.family || 'chess') === f)
      .map(r => ({
        key: DRAFT_PREFIX + r.id,
        slug: DRAFT_PREFIX + r.id,
        label: r.id === WORKING_ID ? 'Working board (unsaved)' : r.name,
        group: 'Your drafts',
        draftId: r.id,
        playable: true,
      }))
  }

  function variantsForFamily(f) {
    const playable = getPlayableVariants(f)
    const base = playable.length > 0
      ? playable.map(e => ({ key: e.variant, slug: e.slug || e.variant, label: e.label, group: e.group, playable: true }))
      : listVariants(f).map(v => ({ key: v.key, slug: v.slug || v.key, label: v.label, group: v.group, playable: true }))
    return [...draftEntriesFor(f), ...base]
  }

  function pickVariant(f, requested) {
    const vs = variantsForFamily(f)
    if (requested && vs.some(v => v.key === requested)) return requested
    const std = vs.find(v => v.key === 'standard')
    return std ? std.key : (vs[0] && vs[0].key)
  }

  const urlParams = new URLSearchParams(location.search)
  const initialDraftId = resolveDraftId(urlParams.get('draft'))
  let variant = initialDraftId ? DRAFT_PREFIX + initialDraftId : pickVariant(family, params.variant)
  if (initialDraftId) {
    const record = getDraft(initialDraftId)
    if (record?.state?.family) family = record.state.family
  }
  let activeFlags = parseUrlFlags(params.flags || urlParams.get('flags') || '')

  const leftSidebar = document.createElement('aside')
  leftSidebar.className = 'game-play-sidebar game-play-sidebar--left'

  const boardArea = document.createElement('div')
  boardArea.className = 'game-play-board'

  const rightSidebar = document.createElement('aside')
  rightSidebar.className = 'game-play-sidebar game-play-sidebar--right'

  const handEl = document.createElement('div')
  handEl.className = 'game-play-hand'

  if (!params.embed) container.appendChild(leftSidebar)
  container.appendChild(boardArea)
  if (params.embed) watchBoardMargin(boardArea)
  if (!params.embed) container.appendChild(rightSidebar)

  const familySelect = buildSelect(leftSidebar, 'Game', getPlayableFamilies().map(f => ({ value: f, label: getFamilyLabel(f) })), family)
  const variantSelect = buildGroupedSelect(leftSidebar, 'Variant', variantsForFamily(family), variant)

  const flagsContainer = document.createElement('div')
  flagsContainer.className = 'game-play-flags'
  leftSidebar.appendChild(flagsContainer)

  // Choices the variant offers before a game starts: players, rounds.
  const settingsContainer = document.createElement('div')
  settingsContainer.className = 'game-play-settings'
  leftSidebar.appendChild(settingsContainer)

  function buildSettingControls() {
    settingsContainer.innerHTML = ''
    for (const setting of session?.settings || []) {
      const options = setting.values.map(v => ({ value: String(v), label: String(v)[0].toUpperCase() + String(v).slice(1) }))
      const select = buildSelect(settingsContainer, setting.label, options, String(setting.value))
      select.addEventListener('change', () => restart({ settings: { ...config.settings, [setting.key]: select.value } }))
    }
  }

  function buildFlagToggles() {
    flagsContainer.innerHTML = ''
    const compatible = session?.resolved
      ? deriveCompatibleFlags(session.resolved, family)
      : (family === 'chess' ? ['random', 'drops'] : [])
    if (!compatible.length) return
    const label = document.createElement('label')
    label.className = 'control-label'
    label.textContent = 'Flags'
    flagsContainer.appendChild(label)
    for (const flag of compatible) {
      const wrap = document.createElement('label')
      wrap.className = 'flag-toggle'
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      cb.checked = activeFlags.includes(flag)
      cb.addEventListener('change', () => {
        if (cb.checked) { if (!activeFlags.includes(flag)) activeFlags.push(flag) }
        else { activeFlags = activeFlags.filter(f => f !== flag) }
        activeFlags.sort()
        updateURL()
        restart({})
      })
      wrap.appendChild(cb)
      wrap.appendChild(document.createTextNode(' ' + flag[0].toUpperCase() + flag.slice(1)))
      flagsContainer.appendChild(wrap)
    }
  }
  const opponentSelect = buildSelect(leftSidebar, 'Opponent', [
    { value: 'ai', label: 'vs AI' },
    { value: 'human', label: 'Human vs Human' },
  ], params.opponent === 'human' ? 'human' : 'ai')
  function difficultyOptionsFor(f) {
    return FAMILY_AI_OPTIONS[f] || DIFFICULTIES.map(d => ({ value: d, label: d[0].toUpperCase() + d.slice(1) }))
  }
  const difficultySelect = buildSelect(leftSidebar, 'Difficulty', difficultyOptionsFor(family), params.difficulty || 'medium')
  const seatSelect = buildSelect(leftSidebar, 'Play as', seatOptionsForFamily(family), params.color || '0')
  // Appearance is set once and then left alone, so it folds away. These five
  // selects were half the reason the rail ran to 2,473px and pushed the board
  // off the screen.
  const displayFold = document.createElement('details')
  displayFold.className = 'game-play-fold'
  const displaySummary = document.createElement('summary')
  displaySummary.textContent = 'Appearance'
  displayFold.appendChild(displaySummary)
  leftSidebar.appendChild(displayFold)

  const themeSelect = buildSelect(displayFold, 'Theme', Object.entries(BOARD_THEMES).map(([k, v]) => ({ value: k, label: v.label })), params.theme || 'classic')

  const pieceSetSelect = buildSelect(displayFold, 'Pieces', [{ value: 'auto', label: 'Auto (from rules)' }], params.pieces || 'auto')
  const pieceStyleSelect = buildSelect(displayFold, 'Piece Colours', Object.entries(PIECE_STYLES).map(([k, v]) => ({ value: k, label: v.label })), params.pieceStyle || 'auto')
  const animStyleSelect = buildSelect(displayFold, 'Animation', ANIM_THEME.styles.map(s => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), params.animStyle || ANIM_THEME.defaultStyle)
  const animSpeedSelect = buildSelect(displayFold, 'Speed', Object.keys(ANIM_THEME.speeds).map(s => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), params.animSpeed || ANIM_THEME.defaultSpeed)

  function rebuildVariantSelect(f) {
    const vs = variantsForFamily(f)
    const grouped = groupByField(vs, 'group')
    variantSelect.innerHTML = ''
    for (const [group, items] of grouped) {
      if (grouped.size > 1) {
        const optgroup = document.createElement('optgroup')
        optgroup.label = group
        for (const v of items) {
          const o = document.createElement('option')
          o.value = v.key
          o.textContent = v.label
          optgroup.appendChild(o)
        }
        variantSelect.appendChild(optgroup)
      } else {
        for (const v of items) {
          const o = document.createElement('option')
          o.value = v.key
          o.textContent = v.label
          variantSelect.appendChild(o)
        }
      }
    }
  }


  const statusEl = document.createElement('div')
  statusEl.className = 'game-play-status'
  rightSidebar.appendChild(statusEl)

  const actionsEl = document.createElement('div')
  actionsEl.className = 'game-play-actions'

  // An embed has no sidebars. The hand and the action buttons lived in one, so
  // no drop (engine#211) and no roll, bet, bid or pass (engine#232) could be
  // made in an embed. There they sit with the board instead: beside it in a
  // wide frame, below it in a tall one (css/game-play.css). js/embed-layout.js
  // lists which panels go, and the embed test reads the same list.
  const embedPanel = { hand: handEl, actions: actionsEl }
  for (const name of ['actions', 'hand']) {
    if (params.embed && EMBED_PANELS.includes(name)) container.appendChild(embedPanel[name])
    else rightSidebar.appendChild(embedPanel[name])
  }

  // What each player currently has, when the family can say. A game about money
  // showed none of it.
  const seatsEl = document.createElement('div')
  seatsEl.className = 'game-play-seats'
  rightSidebar.appendChild(seatsEl)

  // The move list needs to say what it is. Unlabelled, an early game showed a
  // block of muted text in a rail full of buttons and read as a gap.
  const historyLabel = document.createElement('div')
  historyLabel.className = 'game-play-history-label'
  historyLabel.textContent = 'Moves'
  rightSidebar.appendChild(historyLabel)

  const historyEmpty = document.createElement('div')
  historyEmpty.className = 'game-play-history-empty'
  historyEmpty.textContent = 'No moves yet'
  rightSidebar.appendChild(historyEmpty)

  const historyEl = document.createElement('div')
  historyEl.className = 'game-play-history'
  rightSidebar.appendChild(historyEl)

  const capturedEl = document.createElement('div')
  capturedEl.className = 'game-play-captured'
  rightSidebar.appendChild(capturedEl)

  const controlsEl = document.createElement('div')
  controlsEl.className = 'game-play-controls'
  const flipBtn = document.createElement('button')
  flipBtn.className = 'btn'
  flipBtn.textContent = 'Flip'
  const fullscreenBtn = document.createElement('button')
  fullscreenBtn.className = 'btn'
  fullscreenBtn.textContent = 'Fullscreen'
  controlsEl.appendChild(flipBtn)
  controlsEl.appendChild(fullscreenBtn)
  rightSidebar.appendChild(controlsEl)

  const exportEl = document.createElement('div')
  exportEl.className = 'game-play-export'
  const fenBtn = document.createElement('button')
  fenBtn.className = 'btn'
  fenBtn.textContent = 'Copy FEN'
  fenBtn.addEventListener('click', () => {
    if (session) navigator.clipboard.writeText(session.fen).then(() => { fenBtn.textContent = 'Copied'; setTimeout(() => { fenBtn.textContent = 'Copy FEN' }, 1500) })
  })
  exportEl.appendChild(fenBtn)

  // "Copy FEN" and "Edit in Create" are a pair and each had its own row down a
  // narrow rail. Two rows where one does, and the stack is what made the rail
  // feel long and empty.
  const draftLinkEl = document.createElement('div')
  draftLinkEl.className = 'game-play-draft-link'
  exportEl.appendChild(draftLinkEl)
  rightSidebar.appendChild(exportEl)

  const rulesEl = document.createElement('div')
  rulesEl.className = 'game-play-rules'
  rightSidebar.appendChild(rulesEl)

  const legendEl = document.createElement('div')
  legendEl.className = 'game-play-legend'
  rightSidebar.appendChild(legendEl)

  let session = null

  const bridge = createEmbedBridge({
    family,
    enabled: params.embed,
    namespace: 'game',
    legacyNamespace: family,
    handlers: {
      newGame: () => session.start(),
      setVariant: (data) => { if (data.variant) restart({ variant: data.variant }) },
      setDifficulty: (data) => restart({ difficulty: data.difficulty, opponent: 'ai' }),
      setOpponent: (data) => restart({ opponent: data.opponent }),
      setTheme: (data) => session.setTheme(data.theme),
      undo: () => session.undo(),
      pass: () => session.pass(),
      resign: () => session.resign(),
      requestState: () => bridge.post('state', { state: session.summarise() }),
    },
  })

  let config = {
    family,
    variant,
    draftId: initialDraftId,
    flags: activeFlags,
    container: boardArea,
    handContainer: handEl,
    capturedContainer: capturedEl,
    // The Pieces menu only lists sets once the gallery has loaded, so a set
    // asked for in the URL (embeds) is taken from the params, not the menu.
    pieceSet: params.pieces || pieceSetSelect.value || 'auto',
    opponent: opponentSelect.value === 'ai' ? 'ai' : 'human',
    difficulty: difficultySelect.value,
    seat: seatSelect.value,
    theme: themeSelect.value,
    legendContainer: legendEl,
    embed: params.embed ? bridge : null,
    labels: params.labels !== false,
    flipped: !!params.flipped,
    onStatus: updateStatus,
  }

  function updateRules() {
    const meta = session?.variantMeta
    renderRulesPanel(rulesEl, { ...(meta || {}), family: config.family, variant: config.variant })
    // "Full rules" and "Piece moves" are a pair: one explains the variant, the
    // other explains its pieces. The rules panel owns the first and the legend
    // owns the second, so they are put in a row here, once both exist - doing
    // it when the legend is built ran before this had rendered anything.
    pairSidebarLinks()
  }

  // The other half of the round-trip. Without it a draft could be played but
  // only reopened for editing by typing a URL, which is why the create page
  // looked empty on the way back.
  function updateDraftLink() {
    draftLinkEl.innerHTML = ''
    const link = document.createElement('a')
    link.className = 'btn btn-outline'
    // "Edit in Create" wrapped to two lines beside "Copy FEN" and made an
    // uneven, silly-looking pair. This says the same thing in the space there
    // is, and names what you are editing rather than where you land.
    link.textContent = 'Edit Variant'

    if (config.draftId) {
      const record = getDraft(config.draftId)
      link.href = '../create/?draft=' + encodeURIComponent(config.draftId)
      link.title = record ? `Reopen "${record.name}" in the board editor` : 'Reopen this draft in the board editor'
    } else {
      // Play back to create for a variant that is not a draft. It opens as a
      // starting point, not as a claim to be that variant, which is why the
      // create page says so when it loads one.
      // Offered where the create page can carry the variant back here as the
      // same game, which the manifest measures; it was grid boards only.
      const entry = getPlayableVariants(config.family).find(e => e.variant === config.variant)
      if (!entry?.creatable) return
      const slug = entry.slug || config.variant
      link.href = `../create/?family=${encodeURIComponent(config.family)}&variant=${encodeURIComponent(slug)}`
      link.title = 'Open this variant in the board editor as a starting point'
    }
    draftLinkEl.appendChild(link)
  }

  function updateStatus(info) {
    statusEl.textContent = info.text || ''
    statusEl.classList.toggle('game-over', !!info.gameOver)
    renderActions()
    renderSeats()
    renderHistory()
  }

  function renderSeats() {
    const rows = session && session.describeSeats ? session.describeSeats() : []
    if (!rows.length) { seatsEl.innerHTML = ''; return }
    seatsEl.innerHTML = rows.map(r =>
      `<div class="seat-line${r.active ? ' active' : ''}">` +
      `<span class="seat-name">${capitalize(r.name)}</span> ` +
      `<span class="seat-detail">${r.detail}</span></div>`
    ).join('')
  }

  function renderHistory() {
    if (!session) { historyEl.innerHTML = ''; return }
    const moves = session.history
    if (moves.length === 0) {
      historyEl.innerHTML = ''
      historyEmpty.hidden = false
      return
    }
    // A round is one move per seat, not always two. Djambi has four armies, and
    // pairing its log two at a time numbered every half-round as a full one and
    // put two different players' moves under the same number.
    // Through the session, not the closure `playerNames`: that one lives inside
    // the session and is not in scope here. Reaching for it silently threw and
    // the whole move log stopped rendering, which is the second time this
    // afternoon that a sidebar helper grabbed the wrong scope.
    const perRound = Math.max(2, (session.playerNames || []).length || 2)
    // A turn is every move one player makes before the next player's: a
    // backgammon turn is a roll and up to four checkers, a draughts turn a
    // chain of jumps. Counted a move at a time, one player's second checker
    // was numbered with the other player's roll.
    const turns = []
    for (const entry of moves) {
      const last = turns[turns.length - 1]
      if (last && entry.player !== undefined && last.player === entry.player) last.notation += `, ${entry.notation || ''}`
      else turns.push({ player: entry.player, notation: entry.notation || '' })
    }
    const rounds = []
    for (let i = 0; i < turns.length; i += perRound) {
      const num = Math.floor(i / perRound) + 1
      const inRound = turns.slice(i, i + perRound).map(turn => turn.notation)
      rounds.push(`<span class="move-pair">${num}. ${inRound.join(' ')}</span>`)
    }
    historyEl.innerHTML = rounds.join(' ')
    // One of the two is shown, never both and never neither.
    historyEmpty.hidden = rounds.length > 0
    historyLabel.hidden = false
    // The newest move is the one worth seeing. This box scrolls, and it never
    // scrolled, so a long game showed only its opening and looked finished
    // after six rounds when it had played forty.
    historyEl.scrollTop = historyEl.scrollHeight
  }

  function renderActions() {
    actionsEl.innerHTML = ''
    if (!session) return
    const actions = params.embed ? embedActions(session.actions()) : session.actions()
    // An action with many values - a bid in Bridge or Liar's Dice - is one
    // list to pick from and one button, rather than a button for every value.
    const MANY = 8
    const byName = new Map()
    for (const action of actions) {
      const name = action.split(' ')[0]
      if (!byName.has(name)) byName.set(name, [])
      byName.get(name).push(action)
    }
    const capital = (text) => text[0].toUpperCase() + text.slice(1)
    for (const [name, group] of byName) {
      const hasValues = group.every(a => a.includes(' '))
      if (group.length > MANY && hasValues) {
        const pick = document.createElement('select')
        pick.className = 'game-play-choice'
        for (const action of group) {
          const o = document.createElement('option')
          o.value = action
          o.textContent = action.slice(name.length + 1)
          pick.appendChild(o)
        }
        const btn = document.createElement('button')
        btn.className = 'btn'
        btn.textContent = capital(name)
        btn.addEventListener('click', () => session.controller.performAction(pick.value))
        actionsEl.appendChild(pick)
        actionsEl.appendChild(btn)
        continue
      }
      for (const action of group) {
        const btn = document.createElement('button')
        btn.className = 'btn'
        btn.textContent = capital(action)
        btn.addEventListener('click', () => session.controller.performAction(action))
        actionsEl.appendChild(btn)
      }
    }
    // Undo and New Game belong to the full page; a host page starts and undoes
    // an embedded game through the bridge, and the strip stays empty (hidden)
    // whenever nothing is asked of the player.
    if (params.embed) return
    const undoBtn = document.createElement('button')
    undoBtn.className = 'btn'
    undoBtn.textContent = 'Undo'
    undoBtn.addEventListener('click', () => session.undo())
    actionsEl.appendChild(undoBtn)

    const newBtn = document.createElement('button')
    newBtn.className = 'btn'
    newBtn.textContent = 'New Game'
    newBtn.addEventListener('click', () => restart({}))
    actionsEl.appendChild(newBtn)
  }

  function updateURL() {
    const params = new URLSearchParams(location.search)
    params.set('family', config.family)
    if (config.variant) params.set('variant', config.variant)
    else params.delete('variant')
    if (config.draftId) params.set('draft', config.draftId)
    else params.delete('draft')
    if (activeFlags.length) params.set('flags', activeFlags.join(','))
    else params.delete('flags')
    if (config.opponent === 'human') params.set('opponent', 'human')
    else params.delete('opponent')
    if (config.difficulty && config.difficulty !== 'medium') params.set('difficulty', config.difficulty)
    else params.delete('difficulty')
    if (config.theme && config.theme !== 'classic') params.set('theme', config.theme)
    else params.delete('theme')
    history.replaceState(null, '', '?' + params.toString())
  }

  function populatePieceSetSelect() {
    const gallery = getGalleryIndex() || []
    if (gallery.length === 0) {
      console.error('[game-play] Piece gallery loaded 0 entries — fetch may have failed')
      return
    }
    // The renderer says which sets draw this board: a key list guessed from
    // the setup's letters let sets through that drew blanks (engine#212).
    const compatible = session?.resolved
      ? gallery.filter(s => s.id && s.pieces && session.drawsWith(s.id))
      : []
    const current = config.pieceSet || pieceSetSelect.value
    pieceSetSelect.innerHTML = ''
    const autoOpt = document.createElement('option')
    autoOpt.value = 'auto'
    autoOpt.textContent = 'Auto (from rules)'
    pieceSetSelect.appendChild(autoOpt)
    for (const s of compatible) {
      const o = document.createElement('option')
      o.value = s.id
      o.textContent = s.name || s.id
      pieceSetSelect.appendChild(o)
    }
    if (compatible.some(s => s.id === current)) {
      pieceSetSelect.value = current
    } else {
      pieceSetSelect.value = 'auto'
      config.pieceSet = 'auto'
    }
  }

  async function restart(changes) {
    config = { ...config, ...changes, flags: activeFlags }
    if (!params.embed) updateURL()
    session = createPlaySession(config)
    await session.start()
    if (!params.embed) {
      rebuildVariantSelect(config.family)
      variantSelect.value = config.variant
      rebuildSeatSelect(config.family, session.playerNames)
      // A seat nobody may take - the house - is not offered, and the select
      // shows the seat the person was given.
      if (session.choosers) {
        for (const o of [...seatSelect.options]) if (!session.choosers.includes(Number(o.value))) o.remove()
        seatSelect.value = String(session.seat)
      }
      buildFlagToggles()
      buildSettingControls()
      updateRules()
      populatePieceSetSelect()
      renderActions()
      updateDraftLink()
    }
    if (params.embed && window.parent !== window) {
      requestAnimationFrame(() => {
        const h = boardArea.offsetHeight || document.documentElement.scrollHeight
        window.parent.postMessage({ type: 'game:resize', height: h, family: config.family, variant: config.variant }, '*')
      })
    }
  }

  familySelect.addEventListener('change', () => {
    family = familySelect.value
    activeFlags = []
    rebuildVariantSelect(family)
    rebuildSeatSelect(family)
    const opts = difficultyOptionsFor(family)
    difficultySelect.innerHTML = ''
    for (const opt of opts) {
      const o = document.createElement('option')
      o.value = opt.value
      o.textContent = opt.label
      if (opt.value === 'medium') o.selected = true
      difficultySelect.appendChild(o)
    }
    const newVariant = pickVariant(family, null)
    variantSelect.value = newVariant
    const draftId = newVariant.startsWith(DRAFT_PREFIX) ? newVariant.slice(DRAFT_PREFIX.length) : null
    restart({ family, variant: newVariant, draftId, seat: seatSelect.value, settings: {} })
  })
  variantSelect.addEventListener('change', () => {
    activeFlags = []
    buildFlagToggles()
    const value = variantSelect.value
    const draftId = value.startsWith(DRAFT_PREFIX) ? value.slice(DRAFT_PREFIX.length) : null
    restart({ variant: value, draftId, settings: {} })
  })
  opponentSelect.addEventListener('change', () => restart({ opponent: opponentSelect.value }))
  difficultySelect.addEventListener('change', () => restart({ difficulty: difficultySelect.value }))
  seatSelect.addEventListener('change', () => restart({ seat: seatSelect.value }))
  themeSelect.addEventListener('change', () => { config.theme = themeSelect.value; session.setTheme(themeSelect.value); updateURL() })
  pieceSetSelect.addEventListener('change', () => restart({ pieceSet: pieceSetSelect.value }))
  pieceStyleSelect.addEventListener('change', () => { if (session) session.setPieceStyle(pieceStyleSelect.value) })
  animStyleSelect.addEventListener('change', () => { if (session) session.setAnimStyle(animStyleSelect.value) })
  animSpeedSelect.addEventListener('change', () => { if (session) session.setAnimSpeed(animSpeedSelect.value) })
  flipBtn.addEventListener('click', () => { if (session) { session.flip(); } })
  fullscreenBtn.addEventListener('click', () => {
    if (boardArea.requestFullscreen) boardArea.requestFullscreen()
    else if (boardArea.webkitRequestFullscreen) boardArea.webkitRequestFullscreen()
  })
  await restart({ family, variant })
  return session
}

function buildSelect(parent, label, options, selected) {
  const group = document.createElement('div')
  group.className = 'control-group'
  const lbl = document.createElement('label')
  lbl.className = 'control-label'
  lbl.textContent = label
  const sel = document.createElement('select')
  for (const opt of options) {
    const o = document.createElement('option')
    o.value = opt.value
    o.textContent = opt.label
    if (opt.value === selected) o.selected = true
    sel.appendChild(o)
  }
  group.appendChild(lbl)
  group.appendChild(sel)
  parent.appendChild(group)
  return sel
}

function groupByField(items, field) {
  const groups = new Map()
  for (const item of items) {
    const key = item[field] || 'Other'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return groups
}

function buildGroupedSelect(parent, label, variants, selected) {
  const group = document.createElement('div')
  group.className = 'control-group'
  const lbl = document.createElement('label')
  lbl.className = 'control-label'
  lbl.textContent = label
  const sel = document.createElement('select')
  const grouped = groupByField(variants, 'group')
  for (const [grpName, items] of grouped) {
    if (grouped.size > 1) {
      const optgroup = document.createElement('optgroup')
      optgroup.label = grpName
      for (const v of items) {
        const o = document.createElement('option')
        o.value = v.key
        o.textContent = v.label
        if (v.key === selected) o.selected = true
        optgroup.appendChild(o)
      }
      sel.appendChild(optgroup)
    } else {
      for (const v of items) {
        const o = document.createElement('option')
        o.value = v.key
        o.textContent = v.label
        if (v.key === selected) o.selected = true
        sel.appendChild(o)
      }
    }
  }
  group.appendChild(lbl)
  group.appendChild(sel)
  parent.appendChild(group)
  return sel
}

function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : '' }

function ownerPrefix(names, idx) {
  const name = names[idx]
  if (!name) return idx === 0 ? 'w' : 'b'
  return name[0].toLowerCase()
}

export { BOARD_THEMES, DIFFICULTIES, getVariantConfig }

// A board drawn with coordinates keeps a margin for them, while most other
// families draw right to the edge of their picture. Embedded, those touched
// the sides of their frame and the rest did not. Measure each board as it is
// drawn and mark the edge-to-edge ones, so the stylesheet can give them the
// same room and every family sits in its frame alike.
export function boardTouchesEdge(viewBox, contentBox) {
  const gap = Math.min(
    contentBox.x - viewBox.x,
    contentBox.y - viewBox.y,
    viewBox.x + viewBox.width - (contentBox.x + contentBox.width),
    viewBox.y + viewBox.height - (contentBox.y + contentBox.height),
  )
  return gap < Math.min(viewBox.width, viewBox.height) * 0.01
}

function watchBoardMargin(boardArea) {
  let pending = false
  const measure = () => {
    pending = false
    const svg = boardArea.querySelector('svg')
    const viewBox = svg?.viewBox?.baseVal
    if (!viewBox || !viewBox.width) return
    let contentBox
    try { contentBox = svg.getBBox() } catch { return }
    boardArea.classList.toggle('is-flush', boardTouchesEdge(viewBox, contentBox))
  }
  const schedule = () => {
    if (pending) return
    pending = true
    requestAnimationFrame(measure)
  }
  new MutationObserver(schedule).observe(boardArea, { childList: true, subtree: true })
  schedule()
}
