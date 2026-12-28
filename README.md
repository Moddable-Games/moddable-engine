# moddable-engine

The game engine behind [Moddable Games](https://moddable.games), live at
[engine.moddable.games](https://engine.moddable.games).

A game here is a configuration, not code. Its rules page in
[moddable-rules](https://github.com/Moddable-Games/moddable-rules) declares the board (a
topology), the pieces, the rules it composes and the components it uses (cards, dice, tiles),
and the engine plays it: legal moves, turns, scoring, the AI opponent, hidden hands, and the
board drawn as SVG. Most variants carry no JavaScript of their own. When a game needs
something the engine cannot yet do, the engine gains that capability, and every game can use it.

The engine is plain ES modules with no build step and no runtime dependencies. It runs in
the browser and in Node, and it is published as a set of packages other projects import.

Read [`SPEC.md`](./SPEC.md) before contributing: it holds the philosophy and the decisions
behind the architecture. What changed and when is in [`CHANGELOG.md`](./CHANGELOG.md).

---

## Status

Counted from the data on every build, so these figures are the site's own:

<!-- readme-status:start -->
- **336 playable variants in 36 families**: chess (151), shogi (24), standard-52 (23), draughts (20), go (12), xiangqi (9), backgammon (8), hex (8), mancala (8), morris (8), landlords-game (5), mahjong (5), standard-dice (5), stern-halma (5), double-six-dominoes (4), flower-48 (4), lattaque (4), tafl (4), asalto (3), pachisi (3), reversi (3), bavarian-32 (2), halma (2), italian-40 (2), square-grid (2), tarot-78 (2), agon (1), chaupar (1), dou-shou-qi (1), fanorona (1), french-32 (1), nyout (1), royal-ur (1), russian-36 (1), senet (1), surakarta (1)
- **16 plugins**: backgammon, campaign, chess, combat, draughts, go, hex, hop, landlords-game, mancala, morris, race, reversi, shogi, tableau, xiangqi. A family with no plugin of its own names a host in its rulebook (`engine.plugin`)
- **8 topologies**: graph, grid, hex, hexagonal-trisection, pit, tableau, track, triangular
- **135 piece and card sets**, 11 tile sets, 349 board diagrams, 1,823 puzzles
- **7 hex map generators**: colony, endless, mausritter, mongo, nukes, talisman, twilight; and a character generator and reference tables for every RPG in the rules
- **9,458 tests passing** across the fast and slow tiers, plus Playwright end-to-end specs
<!-- readme-status:end -->

---

## On the site

| Page | What it is |
|---|---|
| [Play](https://engine.moddable.games/play/) | Every playable variant: against the AI, at a shared table, or between devices. Embeddable in any page |
| [Create](https://engine.moddable.games/create/) | Make a game from form options alone: board, pieces, rules, players. Exports the rules page that plays it |
| [Generate](https://engine.moddable.games/generate/) | Seeded hex maps for map games and hexcrawls; RPG character generators and reference and oracle tables |
| [Boards](https://engine.moddable.games/boards/) | Every variant's board, filterable by family and topology, as SVG or PNG |
| [Pieces](https://engine.moddable.games/pieces/) | The piece and card sets every board draws from, with their authors and licences |
| [Tiles](https://engine.moddable.games/tiles/) | Hex, square and rectangle tile sets |
| [Docs](https://engine.moddable.games/docs/) | Authoring rules pages, the frontmatter schema, topologies, plugins, the SDK |
| [API](https://engine.moddable.games/api/) | Static JSON for pieces, boards, tiles and puzzles, and discovery files for agents |

---

## How it fits together

Each layer defines a contract and the layer below fulfils it. A higher package never knows
which topology, game or deck it is working with.

| Layer | Package(s) | What it does |
|---|---|---|
| 0 | `core` | State with owned slices, moves (opaque to core), players and turn order, history, events, seeded RNG, the move pipeline |
| 1 | `topologies/*` | Space: grid, hex, track, pit, graph, tableau, hexagonal trisection, triangular. Each describes itself with a `schema` and answers the same questions (neighbours, rays, layout, notation) |
| 2 | `piece-behaviour`, `rule` | How pieces move (riders, leapers, hoppers, Betza notation) and composable, parametric rules (castling, check, captures, repetition, win thresholds) |
| 2 | `component-deck`, `component-dice` | Non-spatial parts: card packs, tiles and dice, declared by key and drawn from the piece gallery |
| 3 | `plugins/*` | Game families. One plugin can host many families; the tableau plugin plays every card, domino, tile and dice game, choosing its shape of play from frontmatter |
| 4 | `schema`, `game`, `play` | Frontmatter in, a playable game out: parsing, validation, the universal game factory, sessions across devices, per-seat views of hidden information, the embed protocol |
| 4 | `render` | The SVG compositor: board, then topology, then pieces, then highlights |
| 4 | `ai` | Minimax with transposition tables and quiescence, MCTS, evaluators, opening books, difficulty levels |
| 4 | `hex-generators`, `rpg` | Seeded hex map generators; RPG entity search, oracle and table rolls on each table's own dice, character generation |

The web pages in `js/` are a thin view over these packages: any rule or behaviour lives in a
package, and the page only draws it.

### Principles

- If explaining a piece of code needs a game's name, that code is in the wrong layer. A test
  scans every non-plugin package for family names.
- No `if` on topology type anywhere. A new topology works with every package above it.
- Topology, pieces, rules, components and themes are independent axes and compose freely.
- The provider declares everything its consumers need; consumers hold no hidden knowledge.
- Where sources disagree on a rule, every reading is recorded in the variant's frontmatter,
  with which one the engine plays and why.

---

## Structure

```
moddable-engine/
  packages/
    core/  topologies/  piece-behaviour/  rule/  render/  schema/  game/  play/
    plugins/
      chess/ draughts/ go/ hex/ shogi/ xiangqi/ reversi/ mancala/ morris/
      backgammon/ race/ hop/ combat/ landlords-game/
      tableau/              every card, domino, tile and dice game
    component-deck/  component-dice/  hex-generators/  rpg/  ai/
  js/          the site's page scripts (views over the packages)
  css/         the site's stylesheets
  play/ create/ generate/ boards/ pieces/ tiles/ docs/ api/ families/ topologies/
               the site's pages; families/ and parts of docs/ are generated
  pieces/      the piece and card gallery: every picture a board draws comes from here
  tiles/       tile sets
  scripts/     generators and checks (discovery, boards, snapshots, piece and card sets)
  e2e/         Playwright specs
  snapshots/   committed board SVGs, compared byte for byte
```

---

## Getting started

The engine ships no games. Every board, variant and starting position lives in
[moddable-rules](https://github.com/Moddable-Games/moddable-rules). Clone both side by side:

```bash
git clone https://github.com/Moddable-Games/moddable-engine.git
git clone https://github.com/Moddable-Games/moddable-rules.git
cd moddable-engine && npm ci
```

The browser reads the rules at `../../moddable-rules/` relative to a page, so serve the
common parent folder (any static server will do) and open `moddable-engine/` in it. Node
tooling reads `MODDABLE_RULES_DIR` instead:

```bash
MODDABLE_RULES_DIR=../moddable-rules/games npm run test:fast
```

**Without the rules checkout the test suite fails wholesale**, because the corpus it tests
against is not present. That is expected on a fresh clone, not a broken checkout.

### Using the engine as a dependency

```js
import { setRulesReader, createGameForFamily } from '@moddable/engine/play'
import { readFileSync, readdirSync } from 'fs'

const DIR = '/path/to/moddable-rules/games'

setRulesReader(
  // `rulebook` is a reserved slug: it resolves to the family hub, not a variant.
  (family, slug) => slug === 'rulebook'
    ? readFileSync(`${DIR}/${family}/content/rulebook.md`, 'utf8')
    : readFileSync(`${DIR}/${family}/content/variants/${slug}.md`, 'utf8'),
  (family) => readdirSync(`${DIR}/${family}/content/variants`)
    .filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)),
)

const game = createGameForFamily('chess', { variant: 'standard', rngSeed: 1 })
console.log(game.getLegalMoves().length)   // 20
```

A reader that does not special-case `rulebook` fails with
`Unknown variant "standard" for family "chess"`, which names the wrong problem.

Every package is importable on its own (`@moddable/engine/core`, `/topologies`, `/render`,
`/ai`, `/rpg`, `/hex-generators`, ...); see `exports` in `package.json`.

### Adding a game

A variant is one markdown file in moddable-rules, usually with no JavaScript at all: see
[docs/authoring.html](docs/authoring.html) and [docs/frontmatter.html](docs/frontmatter.html).
After adding one, regenerate what the site reads:

```bash
npm run gen:manifest       # which variants play, and which the create page can edit
npm run build:discovery    # counts, family pages, docs contents, sitemap, this README's status
```

CI fails if either is stale.

---

## Running tests

```bash
npm run test:changed   # tests reachable from what changed since origin/dev, while working
npm run test:fast      # the fast tier, a few minutes: run before pushing
npm run test:slow      # corpus-wide playouts and puzzle ratings (over an hour; CI runs it)
npx playwright test    # end-to-end specs against a local server
```

Bare `jest` runs every tier, slow included. CI runs the fast tier and Playwright on every
push, and the slow tier nightly, on `main`, and on pull requests that touch the AI, piece
behaviour, plugins or puzzles.

---

## Related repos

- [moddable-rules](https://github.com/Moddable-Games/moddable-rules): the rules library and
  the source of truth for every game (rules.moddable.games)
- [dungeon-chess](https://github.com/Moddable-Games/dungeon-chess): an asymmetric skirmish
  game built on the engine
- [moddable-ops](https://github.com/Moddable-Games/moddable-ops): coordination and planning

The engine replaces the earlier `moddable-chess` and `moddable-hexmaps` repositories.

---

## Changelog

See [CHANGELOG.md](./CHANGELOG.md).
