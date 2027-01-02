# Changelog

What changed in the engine, most recent first. The [README](README.md) says what the engine is today.

#### 2027-01-02
- A plugin can tell the search which moves capture; shogi counts a Fire Demon's burn and a capture on the square an area move steps through, so quiescence sees Tenjiku's burns coming
- A search that draws its move from the best few gives true scores only to moves that could still be drawn: searching every move wide had slowed Taikyoku at easy from two plies to one
- Arena republished on today's code: 312 of 341 variants clearly ahead of random movers, up from 303; Tenjiku Shogi gets a 900-second budget, and the 1904 Landlord's Game and Nyout are measured over 30 games beside the random-seat yardstick
- A move that knocks out more than one seat drops them all: Four Player Shogi could stop when a move took one King and left the seat due next with no legal move
- Rubber Bridge and Pitch always end. A rubber not won in 30 deals stops and is scored as Pagat scores an unfinished rubber (300 for a side with a game, 100 for a part score); a Pitch team at −21 loses. Both are declared approximations, since the sources let either game go on for ever. A floor now applies to All Fours scoring as well as to Spades
- Blackjack's computer players follow the full basic strategy table from Wikipedia's Blackjack article, surrender and all, instead of a shortened version
- A Blackjack player left with half a chip after a surrender is out of the game instead of being asked for a bet they can't make, which stopped the game dead
- Two-player Halma, Stern-Halma and Super Chinese Checkers end against a player who never leaves their camp: a piece still in the starting camp after 100 moves (Halma) or 60 (the star games) loses. It's a declared approximation after the variation Wikipedia records some sites using; without it the game could never be won, since the goal has to be filled with the winner's own pieces
- The AI wins Klondike: it guesses where the cards it hasn't seen are, solves the deal as guessed, and follows that line until a card turns up that the guess got wrong, then guesses again. 21 deals in 30, from none. The solver now plays the stock, and counts face-down cards as the work left
- The easier AI levels no longer play a losing move that merely looked level with the best. They draw their move from the best few, and the search had scored every move after the first only as far as it needed to know it was no better, so a lost line could come back tied with the best and be drawn. Each move within reach of the draw now gets its true score
- Shax's AI reads the last placements through to the full board, which decides the game: the game names that horizon, and the search reads to it. With the fix above, 43 wins in 60 against a random mover, from 38
- The AI solves FreeCell: it searches the whole deal to a win, best first, and replays the line, where looking one move ahead it lost every deal. Where the search runs out of room it plays to the nearest layout it found and searches again from there
- Chicago (Four-Deal Bridge) plays: four deals, each with its own dealer and vulnerability, games scored at once (500 vulnerable, 300 not), part scores carried until a game, 100 for a part score in the last deal, and a passed-out deal dealt again by the same dealer. Rubber Bridge now deals first from North, as its page says
- An AI given a seed plays the same moves every time. Its choice among the best few moves came from Math.random whatever the seed, so a test of what it does could pass or fail by chance, and an arena run could not be repeated

#### 2027-01-01
- Shinobi Chess declares its Jonin royal, as its page says. Black's royal had fallen back to a King the Shinobi Clan doesn't have, so Black could not be checked or mated and White drew every game it should have won. Against random movers the AI now wins 10 of 10, where it won only its games as Black
- Djambi's encircled chief is a dead chief, as its sources say ("Un chef privé de mobilité est un chef mort"): it is laid down as a body marked with its party, whose pieces obey the chief in power. Left standing, it counted as a living chief for the last-chief-standing win, and once every party had been encircled or killed the game went on with nobody to move. Against random movers the AI now wins 25 of 30, where 3 games in 30 had ended stuck
- The AI moves an army its seat has been given command of (Chaturaji's throne, Djambi's chief). `pickMove(slice, seat, players)` takes the game's player state, and the search is told who commands whom and who is out; it had been told only whose turn it was, saw none of those pieces, and with no army of its own returned no move at all, which stopped the game. The play page, the arena and the self-play script pass it. Four-Handed Chess now wins 22 of 30 against random movers, where it won 18
- The arena and the self-play script no longer end a game when one seat is knocked out of a game that goes on. They read the `{ eliminate }` the game answers with as the end, found no winner in it, and scored a draw: every Chaturaji game was scored at its first King taken
- In a game of partners, once every other side is out, partners are rivals: Chaturaji's sweep goes to a seat that "still keep[s] your own King, and take[s] the other Kings", its ally's among them. Played as one side, allies left alone never took each other's King and the game ran to its move limit. Where putting the last enemy out wins the game for the side (Los Alamos Vierschach), the partners still share it
- Phantom Go's AI tries every point open on its own board, its own eyes aside, before it passes: a try on a hidden stone is refused at no cost. Searching a board without the opponent's stones, it had passed with the board its own as far as it could see while a random mover's stones filled it, and lost 7 games in 10. It now wins 10 of 10
- In pair Go (Rengo) seats sharing a colour are partners, and the plugin says so: the arena had measured it as four seats for themselves, with the AI's partner moving at random. With the pair it won 8 of 9
- Go's AI no longer fills its own eyes. A search can be handed `candidateMoves`, the moves worth its time, and Go's leave out a stone on a point its own stones surround. Its expansion weights only ordered the moves tried, and with few playouts a filled eye looked as good as any move: against a random mover its armies shrank to one eye and were taken whole, one game ending 7 stones to 349
- Kriegspiel's referee announces every check with its line (rank, file, either diagonal, or a Knight's leap), as its page describes, and every seat hears it. The visibility rule takes `announce: captures-and-checks`. Each seat keeps where an enemy King can still stand from what it has been told: one King's step wider each time that side moves, never a square its own pieces attack unless a check was announced, and only squares on the announced line when one was. The AI's belief puts the King there. Against a random mover over 30 games it won 20 of the 26 its budget allowed, where it had won 11 of 30, most of them drawn with a bare King it could not find
- The published arena now carries the long games at their own budgets and the game endings above: 303 of 340 variants clearly beat a random mover, up from 276. Every counted Go variant won at least 8 of 10, Gygax Chess for Four 10 of 10, Maka-Dai-Dai 8 of 8 and the three L'Attaque games 10 of 10; Tai and Taikyoku Shogi, Halma and two-player Stern-Halma still hit their ply caps unfinished
- Four AIs finish Gygax Chess for Four: Scarlet won at ply 790, in about four minutes, with no army lost before ply 380. Every earlier game had been drawn by the quiet-move limit, between plies 800 and 1,227. Four changes to the AI brought it about:
  - On a board the chess count's position tables were not drawn for (anything but 8×8), each piece the count has no value for is worth what it reaches: the moves it has from a spread of cells on an empty board. Gygax Chess's Mage had been worth the same as its Warrior
  - On those boards each step between a piece and the nearest King it plays against counts against its side, and each piece touching its own King counts for it. Armies had no reason to move a piece that was not about to capture, and shuffled until the game was drawn
  - In a game of more than two seats, every seat for itself, the move chosen is tried against every other seat's replies, and one that lets any seat knock the searcher out at once is not played. Any early move of a Gygax Dragon let the seat three turns on mate it, beyond what a search two plies deep can see
  - A drawn end there is worth what a level game is worth, the mean of every standing seat's score, where it had been worth the position it ended in, so a seat far ahead saw a stalemate as no worse than playing on. Once two seats are left, a bare King is herded to mate as it is between two players
- Kriegspiel's AI makes its pawn captures onto unseen squares first: the referee refusing one costs nothing, and allowing one takes a piece. Ranked by its belief of the board, which rarely shows a piece there, they came last. Against a random mover over 30 games it went from 7 wins, 17 draws and 6 losses to 11 / 19 / 0
- The arena can play the AI's seat at random too (`--seat random`), and publishing records that beside the AI's result. For games against a house or the dice it's the fair yardstick: at Blackjack the AI's basic strategy finished top in 10 of 40 games to a random player's 2, at Poker 8 to 2, at Craps 18 to 14, and Bunco (where the only move is a roll) 4 to 4
- The arena gives games too long for one budget their own: scripts/arena-budgets.json sets a time budget and ply cap per variant (Go, the large shogi, halma, L'Attaque, Bridge, Congkak and others), and each result records the limits it was played under
- Hong Kong mahjong ends when nobody completes a hand. Wall takes a `keepLimit` on hands in a row with one dealer, and the page declares three, from Wikipedia's old Hong Kong rules. Before, a drawn hand kept the deal for ever
- Klondike, FreeCell and Spider end when a layout can't be won. Patience takes a declared `quietLimit`: that many moves without progress (a card home, a face-down card turned up, a sequence completed or a stock deal) lose. None of the three pages gives a losing point, so each declares it as an approximation. Before, a lost layout went round in circles for ever
- President plays to 11 points (2 for the President, 1 for the Vice President each round) and Spades is lost at -500, both from Pagat. The climbing shape gives roles `points` and a `target`, and trick-taking takes a losing `floor`. Neither game ended in random play before
- Avalanche no longer ends in a false stalemate. While a player's push was pending, the check for whether the other side could move offered that side only pushes; with none it was called stalemated and the game drawn with moves still to play. This drew 9 of 20 arena games
- The shared `win.line` rule gives the AI a reading of rows: each run of pieces by how near it is to a line and how many ends are open. Gomoku, Renju and Ninuki-Renju now ask for minimax on their pages, and the SDK honours the search a page declares, which it read only when a caller passed the whole definition. Against a random mover the AI won those three 5, 6 and 7 games in 10 with the family's MCTS, and now wins 10 of 10 in each
- The AI's search passes over a seat that is out of the game, and counts a partner moving next as its own side. In Los Alamos Vierschach, once one army was gone, the search gave that seat its turn, found no move, and scored every line as a draw, and negamax read a partner's best move as an opponent's: the North and West side never mated a lone King and drew on the quiet limit. The AI now wins Los Alamos Vierschach 10 games in 10 against random movers, where it won 3, and Vierschach 9
- The arena gives the AI its partners' seats as well as its own, since a side wins or loses as one
- A game may say how big a small mistake is in its own evaluation, and the AI's easier levels size their slips by it. They had assumed a chess evaluation, where 100 is a pawn. The Landlord's Game counts money, so easy turned down a lot worth buying a third of the time; with the cheapest lot's price as its measure, easy wins 68 games in 100 against a random mover, where it won about 55, and close to the 71 that always buying wins
- The Oicho-Kabu AI bets only where a bet pays: on a tableau showing a 1 or a 4, which may make Shippin. On any other first card a tie going to the dealer costs a bet about a sixth of its stake. Against random seats it ended richest in 74 games of 200, where it had in 53
- The Königrufen AI bids a strong hand alone. It had waited for ten tarocks and the whole trull, all but never declared, and a seat that only defends can at best share the top score: against random seats it won 2 games in 40, and now 19
- The dominoes AI keeps a tile it can play next turn before shedding the heaviest. In Block, where a stuck hand passes, it won 96 hands in 200 against random play, and now 234 in 400
- The arena now credits a partnership's win to both partners. It had scored a game lost for the AI whenever its partner took the last trick or brought the last piece home, and put chance at one seat in four where two sides play. Read correctly, the AI wins Whist and Belote 17 games in 20, Euchre 14 and Chaupar 29 in 40. Table games that play partnerships now say which, for anything reading a result
- In a game where a side with no move loses, the AI counts that side's room by how little is left, as it already did in Fox and Geese (one shared reading now serves chess and the hop games). The AI as the Hounds in Fox and Hounds had marched forward until it had no move and drew; from that seat it now wins 7 games in 10, where it won 3. The shared `win.aligned` rule gives the AI a reading of how near a side's pieces are to one line, and Three Musketeers' enemies, who win by lining the Musketeers up, went from 7 wins in 20 to 10
- How well the AI plays every variant is published at `api/arena/index.json`: each of the 340 played by the AI at easy against random movers, with wins, draws, losses, unfinished games and whether the AI is clearly ahead of chance (272 are)
- Kriegspiel announces captures, as its page says ("All referee announcements are heard by both players"): every seat's view carries the square of the last capture and how many pieces each side has lost. The AI's picture of the board follows them, believing in as many enemy pieces as still stand and in one on the square a capture was announced on. It had believed in the whole opening army on its opening squares all game, and played into the enemy camp after pieces taken long before. Over thirty games against a random mover it lost once, where it had lost eight times. The visibility rule takes an `announce: captures` setting for it
- Yalta's AI counts material. The board's cells are named rather than numbered, and the count read it as a list, found no pieces and scored every position level, so the AI lost its army as fast as the random players beside it. Boards that list only their neighbours also give the AI its pull toward enemy Kings, measured in steps. Against two random players Yalta went from ten draws in ten to ten wins
- Grid Chess wins by checkmate, as its page says, where a mate had been scored a draw: the game declared no check and kept its grid rule in a hook of its own. A chess game may now declare `mustCross: { size }`, and every move and every check must then cross a line of the grid of blocks that size. The AI went from ten draws in ten against a random mover to ten wins
- The AI weighs a throw of the dice by every way it can fall, each by its odds, where it had rolled the dice from its own copy of the game's generator and planned around that one future. Chess throws (Dice Chess, Four-Handed Chess) now say what a throw can come to, as the Landlord's Game, race games and backgammon already did; the games that play by search rather than by a policy use it. Against a random mover Dice Chess went from 9 wins and 11 draws in twenty to 11 and 9, and the Landlord's Game of 1904 from 54 wins in a hundred to 60
- Shogi's count values every piece it has no value for by what that piece reaches, in hand too, and on the largest boards pulls pieces toward the King they play against, as the same reading does for chess (one shared piece of code now serves both). Taikyoku's two hundred piece types had each counted as a Pawn and a bit. A piece's worth is capped, so no bent slider is worth more than a King, and the reading is quicker than the old count on Taikyoku (0.07 ms a position, from 0.25)
- In Fox and Geese the AI counts a side's room by how little is left, the last few moves worth far more than the thirtieth. Fifteen Geese had valued their own thirty moves above the Fox's four, drifted sideways and lost every game, even against a Fox moving at random; they now trap it in most games
- In a game of more than two seats the AI's search reads a stalemate the last move caused as a draw, where it had passed the stalemated seat and played on: a seat far ahead took its rival's last piece but the King and drew a game it had won
- Progressive and Progressive Italian draw when the player to move has no legal move partway through a series, as the rules both games share say ("If, during their turn, a player has no legal moves but is not in check, the game is a draw by progressive stalemate"). The game had stopped with nobody able to move. The shared multi-move turn rule takes a `stuck` setting for it
- A grid of several planes measures distance by rows, columns and planes, where a cell on a later plane had counted every row of the planes before it
- A Quang Trung puzzle's count of wrong first moves is measured again (5, not 48) now that bent movers attack in the check test

#### 2026-12-31
- In games of partners the AI scores a position for its team, its own side less the other, where a partner's pieces had counted against it. Vierschach's AI, which threw whenever its search reached a seat with no move, plays again: 4 wins and 6 draws in ten against random movers
- A sweep of random play across every variant found two more Kings taken while the game played on. Metamachy's Eagle and every other bent mover attacked nothing in the check test, because the test reads a board whose pieces carry no enemy mark, so a King could stand where an Eagle took it. Alice Chess tested a move where the piece landed, not on the other board where it ends up, so a King crossed beside a Rook. Both are tested correctly now
- Displacement Chess tests its swaps for check, as the page requires ("The King may not swap into a square where it would be in check"). The swaps were added after the legality test and went untested, so a King could swap beside a Queen, be taken, and the game played on with no King until the quiet limit drew it. The AI now wins all ten games against a random mover, where it drew all of them
- A move that leaves the same seat to move (Monster Chess's second move, a draughts capture chain, a mill's removal, Kalah's extra sow, a throw before the move it allows) is searched as that seat's, where the AI had negated it and played the rest of its own turn for the other side. Against a random mover Monster Chess went from 3 wins in ten to all ten, Marseillais from 5 to 10, and Progressive Chess from 1 to 10
- The shared zone win tells the AI how near an escorted arrival is: the arriving piece's steps to the zone, each escort beside it, and each step an escort has still to take. Agon's AI, which had been scored on nothing at all, won none of ten games against a random mover and now wins all ten
- On the largest shogi boards (Tai, Taikyoku) the AI searches below its root without testing each move for leaving the King attacked, which cost 100 ms a move list in a Taikyoku middlegame; a move that loses the King is lost on the next ply instead. Where the search had reached 3 to 7 positions a move there, it now reaches about 1,500 and finishes its first depth. The moves it plays are still tested
- Congo is won by capturing the Lion, with no check, and Xiang Fu's two Champions are royal: neither variant had named a royal piece or a way to win, so the engine could only draw them. Against a random mover both now win all ten games. A royal piece taken goes to the captor's hand where the game says what it becomes, as Xiang Fu's Champion becomes a Pupil
- Chess AI mates a lone King: once one side has nothing but royal pieces, each square left to it and each step between it and the hunting pieces counts against the hunter. With a Queen or a Rook against a bare King it mates a random defender about 18 times in 20, where it had mated once at most and drawn the rest by the fifty-move rule
- The 1904 Landlord's Game AI reads its standing by wealth, with a lot it owns counted above its price for the rent still to come, where it had seen only the final count and turned down a lot to buy as often as not: it now wins about 58 games in 100 against a random mover, from about 47
- Morris's AI reads the board by men left in the game, mills held and half-made mills, where it had seen only won and lost positions: against a random mover Shax went from 2 wins in ten to 7, and Nine, Twelve Men's, Lasker and Morabaraba win nine or ten
- Mancala's AI reads the board by seeds banked, which count four times a seed still on a side, and by seeds on each side, where it had seen only won and lost positions. Against a random mover every mancala variant now wins eight to ten games in ten: Toguz Korgool all ten, from one
- Two Giveaway puzzles that stopped being true when Giveaway took the FICS stalemate rule (the side with fewer pieces left wins) are withdrawn
- Reversi's AI reads the board the way the variant counts its winner, so in Anti-Reversi, won with the fewest discs, it plays to shed them: all ten games against a random mover won, where it had won one
- In games won by giving every piece away (Antichess, Giveaway, Suicide Chess, Omnicide) the AI reads the position by that rule alone, where the rule's reading had been added to the chess material count, which points the other way. Against a random mover Antichess and Giveaway went from 4 and 6 wins in ten to all ten, Suicide Chess from 3 to 8, and Omnicide from none to 6
- Four Player Shogi knocks out a seat left with no legal move, as Shogi rules a player with no legal move to have lost, where the game had stopped with that seat to move and nothing it could play
- The AI asks the game what a side left without a move means, where it had read every such position as checkmate or a drawn stalemate. In Surakarta, where a side left without a move loses, taking the last stone had looked like a draw: the AI never finished a game and lost all ten it played against a random mover. It now wins all ten, in a median of 61 plies
- Dice Chess throws two dice before every move from the game's own seeded generator, each naming the piece type that may move, with a pair moving any piece. A throw no piece can use passes the turn, where it had drawn the game; castling is allowed on a Rook throw as well as a King throw; and a King left in check by such a throw can be taken, which wins. Its dice are declared on its rules page, so the variant's own hook is gone
- `npm run arena` plays the AI at a chosen difficulty against a seeded random mover, the AI taking each seat in turn, and reports wins, draws, losses and unfinished games per variant. Games that end by counting the board (Go) are counted as the play page counts them
- Grid boards keep each slider's rays, as they keep leap targets, and shogi keeps each seat's pieces by type: Tenjiku Shogi's AI searches about 70% more positions a move, with every variant's moves unchanged
- A root move whose search ran out of time part way is no longer scored with the half-made value the search stopped at, nor does it count its depth as finished
- Self-play reads the winner from each move, so a game won by the last seat standing ends there
- The AI searches a game of three or more seats, every seat for itself, as each seat against the rest, where it had flipped the score between seats as if two were playing and counted the seat opposite as an ally. It follows the order the game declares for its seats, passes a seat that has been knocked out, and reads a seat eliminated as the end of the game only for that seat: in Gygax Chess for Four, 73 captures and an army knocked out in 600 plies, against 15 captures in 4,000
- A move that cannot be searched to the end of its first depth is chosen from the moves that were scored, best first, where it had been whichever move sat at the edge of the AI's choice pool: on the largest boards the same piece had shuttled back and forth for thousands of plies
- Chess games with more than two players apply a move in less than half the time: whether the next seat can move stops at its first legal move rather than listing them all. Leap targets and each seat's pieces are built once, so Gygax Chess for Four lists its moves about a quarter faster; every playable variant's moves are unchanged
- Shogi move lists are built about 35 times faster on Taikyoku's board (0.4 ms from 13 ms) and moves applied about 19 times faster, with every variant's moves unchanged: at easy, Taikyoku's AI now searches about 1,400 positions a move to depth 2, where it had searched 68 and scored none of its moves
- Chess games of three or four players end in a draw after fifty moves each with no capture or pawn move (200 plies for four), as two-player games already did after 100; a quiet stretch decided on material counts every seat's pieces
- The AI reports what each search did: the depth it finished and started, how many root moves it scored, and whether the move was chosen by search, from the opening book, as the only move, or unscored because not even the first depth finished
- `npm run selfplay` plays a variant with the AI in every seat and logs every move's time, positions searched and depth, with a summary of captures, the longest stretch without one and how many distinct moves the last 400 plies held; `--deterministic` repeats a run exactly
- Gygax Chess for Four plays: a Moddable design on three stacked cross-shaped levels, four armies of 42 laid out as in Gygax Chess, every seat for itself, a checkmated army leaving the board
- The Pieces menu no longer offers a set whose images show other pieces under the same letters: chess sets for xiangqi (an archbishop, chancellor and chess elephant for the advisor, cannon and elephant), chess sets' amazons for draughts and halma men, pawns for reversi discs, Agon's guard for a chess pawn. The check now names the pieces from the family's plugin where the board does not, and asks about the image each piece is actually drawn with
- Kaneo records what its pieces show, so its cannon is no longer offered as Capablanca's Chancellor; janggi sets stay on offer for xiangqi, whose pieces they are
- A stacked board with voids draws them on every level, as it already played them; a cross-shaped stack had been drawn as full squares
- Boards stacked top to bottom show the first board's label (Air in Gygax Chess, A in Raumschach), which had been drawn above the picture

#### 2026-12-29
- Dice odds for keep-highest and keep-lowest (4d6kh3, 2d20kl1) are counted exactly over every roll; they had been sampled from a generator whose low bits repeat, which gave 4d6kh3 no chance of 18
- Dice odds take `>` and `<` as strict comparisons (they had answered for `=`), and name any comparison they do not know
- Character sheets in the row layout print the figures worked out from the ability scores (Armor Class, Initiative, Speed and the like) in labelled boxes under them; they had been drawn only in the grid layout
- A track with `tracks` and `labels` draws a labelled row for each (death saves: successes and failures), and its boxes start past a long label rather than at a fixed 30mm
- A blank numbered track circles nothing (it had circled 0); `signed` prints +1, +2 for tracks that run below zero, as Masks Labels do
- Skills: a skill with no ability prints no "(undefined)"; in the ranks model a skill with no name is a write-in row and `boxLabels` names the two boxes (GUMSHOE: Rating, Pool)
- Lists: `style: plain` prints items as reference lines with no box to tick
- Sheet gallery: System Reference Document 5.2.1, Black Flag Reference Document, Masks and GUMSHOE

#### 2026-12-28
- Fox and Hounds, Nine Holes and Wolf Chess play. Fox and Hounds is a Square Grid game on the chess plugin (four hounds stepping only forward, a fox that wins by breaking through, nothing captured); Nine Holes is a morris game with no diagonal lines; Wolf Chess (von Wilpert, 1943) adds the Wolf, Fox, Nightrider, Sergeant and Elephant to an 8×10 board
- Morris takes `stalemateMeaning` as chess does: a blocked player loses, or draws where the game says so (Nine Holes)
- `pawnStartCells: setup` lets a pawn double-step from wherever the opening position puts pawns, on more than one rank
- Lettered discs for the Nightrider, Sergeant and Wolf Chess's Elephant
- `stalemateMeaning: fewer-pieces`: the player with fewer pieces left wins a stalemate, and equal numbers draw (the FICS losing-chess rule, which Giveaway now plays). The Create page offers it
- Fox and Geese plays on Asalto's cross: one Fox in the centre, fifteen Geese, no fortress. A variant replaces the family's seats and goals, so the Fox may pass up a capture without being huffed and the Geese lose when reduced to two. `fortressRows: 0` now means no fortress; it had meant two rows
- Picaria plays in the Morris family. The concentric-rings board takes `midpointDiagonals` for the four short diagonals between the side midpoints, which the game walks and the board draws from one list, and the morris plugin takes `barred` for points closed to placement until each player has placed a piece
- Clobber and Three Musketeers play on the chess plugin, named by the new Square Grid & Counters hub. A divergent piece may leave out its capture half as well as its move half: a Clobber stone only captures, a Musketeers enemy never does. `stalemateMeaning` may give one meaning per seat, because the musketeers win when they cannot move
- A shared rule, `win.aligned`: a side whose pieces all stand on one line, however far apart, has lost (or won). Three Musketeers' enemies win with it
- A hub that keeps its games one directory each now gets a default game like any family, so the bare SDK path can start it, and the play page reads a board game from the file the manifest records, as the card table already did
- The corpus validator accepts a graph board that names a structure (Asalto's cross) instead of listing its points and lines. It had rejected every Asalto file
- No chess board draws a piece with another piece's image any more. The fifteen variants pinned by the board test, plus Empire's Cardinal and Khan's Archer, now find art by the piece's name: the chess family's default set says what its Camel, Eagle, Kheshig, Monk, Captain, Advisor, Lance and Chariot images show. The Mann, Crocodile, Centurion, Champion and Coordinator, which no set draws, get lettered discs from a new set of our own, `mce-lettered`
- A variant's `fenMap` decides only the letters it names; the rest still go where the set's `depicts` sends them. Before, naming one letter dropped the set's word for every other

#### 2026-12-23
- A piece that faces forward is turned for each player by one function in piece-behaviour (`orientSpec`), in place of three copies in the chess, xiangqi and Shogi plugins. In chess it now turns by the direction each player advances, so on a four-player board a player advancing sideways moves its forward-facing pieces across the board; before, only the second player's were turned, by mirroring the rows. Every chess, Shogi and xiangqi game plays move for move as it did
- A board draws each piece with the image its set says shows that piece, not whatever image its letter happens to key. Grand Chess and Embassy Chess write the Cardinal (bishop and knight) as `C`, which in the chess set is Capablanca's Chancellor, so both boards showed a Chancellor where the Cardinal stood and an Amazon for the Marshal. A set's `depicts` may now list every name an image goes by (the bishop-knight is an Archbishop and a Cardinal). Shako's and Metamachy's Cannons and Khan's Chess's Archer now draw with the set's Cannon and Archer
- The chess set now says what its A, C and M images show, and the board check found fifteen more variants drawing a different piece under the same letter (a Camel as a Chancellor, among others). They are listed in the board test until each has artwork of its own
- The docs have a Roleplaying Games page: the manifest, how a table names the file it reads, rolling on a table's own dice, characters as data, drawing and extending character sheets, hexcrawl maps a game declares, and campaigns played as sessions. The SDK page shows a campaign session, Hex Maps explains where Mausritter's map now comes from, and Families on Shared Plugins covers a definition naming its own plugin
- The docs overview's coverage table is generated from the same counts as the README instead of being typed in. It had said 3 RPG systems, 13 plugin families and six topologies, and had listed play as in progress. The Hex Maps page's generator count is derived too (it said six; there are seven)
- A roleplaying campaign plays as a session: one hexcrawl map the table shares and a character for each seat that only that seat sees. `campaignDefinition(game, { seats })` reads the hub's declared hexcrawl and character generation from the rules site once, and `startGame`, `applyMove` and `seatView` carry the campaign from there like any other game. The party travels hex by hex in turn, and a hex is shown to the table when the party reaches it. Any hub that declares a hexcrawl or a character generator can be played this way; Mausritter declares both
- A character is plain data (`rollCharacter`): rolled once, kept as a seat's state, and drawn into the same sheet the play page rolls from the same seed
- Every RPG tool reads a game's rules data through one store, which fetches each file once a page: the reference browser, character generation, the sheet and the hexcrawl map. A character generator's tables name the category (or the shared names table) whose file they read instead of repeating its path, so a file moved in the rules repo is moved once
- The Mausritter hexcrawl is declared in the Mausritter manifest: its procedure, tables, terrain colours and licence credit are read from the rules site, and the engine keeps no copy. Any RPG hub can declare one (`generators.hexcrawl`) and register it with `registerHexcrawl`; the Mausritter constants are no longer exported from hex-generators
- The rules repo's blank character sheets are written by the sheet gallery script (`node scripts/snapshot-sheets.mjs --rules`), so the sheet printed in a rulebook is the one the play page draws; the separate export script is gone
- The Generate page has a gallery of printable character sheets: every roleplaying game with a character generator, blank for printing and rolled once as an example, each page saved as SVG or PNG. The play page saves the sheet on show the same two ways. The gallery files are also the sheets' snapshots, so a renderer change that alters any sheet fails the tests until the gallery is redrawn (`npm run sheets:gallery`)
- Character sheets are drawn in packages/rpg from a section registry: each section type is registered by name (`registerSection`), so a system with a section of its own adds it without editing the shipped ones. Sections produce the same element records topologies draw with, and the render package writes them, so a sheet and a board share one serialiser. Every sheet draws as it did
- Character generation rolls through the same table roller as oracles and hexcrawl maps: a table that names its own dice (a d66, a 2d6 bell curve) is rolled by them, where the sheet had picked any row with equal chance. Its table loading, stat formulas and section values moved out of the page into packages/rpg, and one path reader now serves oracle categories, entity categories and character tables
- Rolled character sheets fill fields that had come out empty: class, race, alignment and background in Basic Fantasy, D&D 5e and Dungeon World (lists written inline in a manifest), Mausritter's birthsign and Starforged's names (one row from a named table). Fate Core's stunts, written as every skill's stunts, now read too
- Canasta and Königrufen load again on the play page and in game rooms: a table keeps its seats' own names apart from the names it shows, and a game whose suits rank differently (Königrufen's red and black) sorts a hand by its own order

#### 2026-12-22
- The Go docs and family page show Capture Go switching on `win.threshold` instead of a variant module, and the hosted-families keys point piece-loss endings to `win.no-pieces`
- Puzzles re-proved under today's rules: six Racing Kings puzzles are withdrawn, because White's arrival now gives Black the reply the page describes, and four Berserk puzzles are corrected and re-rated now that Berserk plays its page
- The duplication check now counts every function written more than once, whatever it is called: each top-level function is compared by shape, with names, strings and numbers set aside, against every function in another file. The count can only fall, so a new copy fails CI; `node scripts/check-duplication.mjs --list` shows each cluster
- Table games share their dealing, trick play and partnerships instead of writing them per shape. The seeded shuffle for each round had been written out 25 times; the dealer's packets round the table, with a skat, talon or dog set aside between passes, 11 times (now `dealAround` in component-deck); the winner of a trick 6 times; the duties to follow suit, trump and overtrump 4 times; and partnerships 6 times, under three different rules for when they apply. Every table game plays move for move as it did, checked by replaying 49 games from four seeds each
- Partnerships apply when every seat they name is at the table and every seat is in one. A partial partnership left a seat outside every team sharing a side number with a team
- The tableau docs list the shapes from the registry rather than by hand; the list had fallen four shapes behind
- Shared rules reach the games. A variant switches one on in frontmatter (`engine.rules: [forced-capture]`); until now the key reached nothing, and a rule a variant named was dropped without a word. A rule the engine does not have now stops the game being created
- Compulsory capture is one shared rule. Draughts and Fanorona compose it, with the value of a capture and the tiebreaks given as settings, and Antichess, Giveaway and Suicide Chess switch it on in their pages; four copies are gone, and every draughts game replays move for move as before
- Seven plugins named nineteen rules that nothing implemented. The names are gone, and a test fails if a plugin or a variant names a rule the games do not compose
- Shared rules are told how many players sit at the table rather than being told two
- Losing every piece is one shared rule, `win.no-pieces`, with `outcome: wins` for Antichess, Giveaway, Suicide Chess and Omnicide and `outcome: loses` for Horde; five copies of the check are gone. A variant's rules now decide a game before the family's own endings, as its frontmatter overrides the family's
- Single-, three- and five-check end on the declared number of checks. The count was dropped by the first move that gave no check, so all three still played as ordinary chess after the counter was first fixed
- Arriving somewhere to win is one shared rule, `win.zone`: tafl corners, Chak's altar, Agon's throne, Rollerball, Dou Shou Qi's den, and now King of the Hill and Racing Kings, which declare a region in frontmatter in place of 8x8 square numbers. Halma and Chinese Checkers fill their camps through the same test
- Racing Kings plays its equalising rule: when White's King reaches the eighth rank, Black has one reply, and a Black arrival draws. If Black cannot move, White wins. Before, White won at once
- The frontmatter docs list the shared rules from the registry, with each rule's settings and the games that play it
- The duplication check counts the hooks written for single variants, and that count may only fall: a new one fails CI with a pointer to the shared rules
- A turn of several moves is one shared rule, `turn.continuation` (`moves: 2`, one count per seat, or `grows`; `early: ends | forbidden` for what a check does mid-turn). Progressive, Progressive Italian, Marseillais and Monster chess switch it on in their pages, and their modules are gone. Breakthrough and Pawns Only declare their far rank as a `win.zone` goal
- Progressive Italian allows a check as the last move of a turn, as its page says. It refused one on every move, having read a counter the plugin never wrote
- A rule declares the state it owns, and writes nothing else. A plugin writing that state, a rule writing past it, two rules owning one key, or a plugin naming a rule the engine does not have all fail at once, naming who did it
- The rule package holds only rules games play. Eleven modules no game used (chess's castling, check, en passant, promotion and others, which the chess plugin does itself) are gone, and a test fails if a registered rule is played by no variant
- The plugin docs explain how to write a shared rule
- `win.no-pieces` takes a kind of piece (`piece: king`, or a list with `missing: any`) and the seats it applies to. Atomic, Benedict, Ultima, Hole Chess, Djambi, Maharaja, Codrus, Extinction and every tafl game declare their ending with it in place of a win condition each, and chess's `loseWithout` setting is gone. Hexapawn and Khan's Chess declare their far rank as a goal. Seven more variant modules are gone
- A row of pieces is a shared rule. `win.line` (`length`, and `overline`: wins, nothing or loses, per seat) decides Gomoku (exactly five), Renju (Black's overline loses) and Ninuki Renju. Capture Go and Ninuki Renju count captures with `win.threshold`, and Go's `captureTarget` is gone. Without passing, a full Go board is a draw in every variant, not in each module. The Capture Go and Gomoku modules are gone, and Renju and Ninuki Renju keep only what they alone do
- Chess variants that turn on what attacks what, or on the cells around a capture, ask the chess plugin instead of their own 8x8 arithmetic: Madrasi, Patrol, Grid Chess, Andernach, Benedict, Medusa, Atomic, Immunization, Displacement and No Retreat. A second attack engine (`variant-helpers.js`, orthodox pieces only) and two hand-written ones are gone; move filters get `attacks`, `around` and `rank`, and `afterMove` gets `attacks` and `around`. Every game replays move for move as before, and each variant now has a position test
- Table games ending on totals find the leader one way (`topScorers`, `winnerOrDraw`): ten shapes worked it out for themselves. 196 table games replay move for move as before
- Topologies share how a drawing program becomes a layout (`runLayoutOps`, `layoutFromElements` in core): hex, pit and track had the same three handlers word for word, and triangular and trisection the same cell finder. Every board draws byte for byte as before
- Topologies and components are registered through one factory registry; a board's cells from its zones are worked out by one function for render and schema; an oracle table's rows become entries through one function, and say which table they came from in one way; a game definition read from a file is the one parsed from text. The repo checks walk files through one helper. Copied functions are down to 6, nearly all between card games whose rules differ
- The map generators share their seeded shuffle and their ring-by-ring board (`hex-board.js`) instead of four copies; a seed lays the same map as before, pinned by a test for each generator
- The piece, tile and board galleries, the board studio, the create page and the character generator save files through one module (`js/download.js`), and the galleries build their filter menus through another; six copies are gone. A browser test now saves a card from each gallery
- The tile gallery no longer offers an SVG download for raster tiles, which saved the PNG's bytes under an .svg name. Every tile set is raster artwork today
- A move that may not give check is a shared rule. `no-check` forbids it in Racing Kings and, with `unlessMates`, allows only the check that mates in Checkless Chess; chess says what a check and a mate are. Each variant carried its own 8x8 attack code, six functions written twice; both replay move for move as before. The frontmatter docs list what each rule needs the game to supply from the rule's own declaration, so Go's capture counter and the lines of a row show there, not among the settings
- The Create page has a shared rules panel. It lists every rule the family can play, each with its description and the settings a variant may give it, asked of the plugin rather than written into the page, so a rule added to the registry appears there with no page change. A variant's `rules` load into the panel rather than as raw YAML among the other settings, and export as written. Go's captures-to-win is set there now, as `win.threshold`
- A rule names what only the game can say (where a zone is, how a line runs). A family that switches one on without saying it is stopped when the game is made, with the missing settings named, rather than playing the rule wrong
- The AI reads a variant's ending from its rules. `win.threshold`, `win.no-pieces` (when losing pieces wins) and `win.zone` each say how near a seat is to the ending they decide, and that is added to the family's evaluator. Three-check, Five-check, Antichess, King of the Hill and Racing Kings lose their hand-written evaluators. Giveaway, Suicide Chess, Omnicide and Codrus gain one they never had, and every zone game (the tafl family, Chak, Agon, Dou Shou Qi, Breakthrough, ...) now steers toward its zone. Four empty variant modules are gone
- Hidden information is a shared rule. `visibility` (`sees: own` or `own-and-moves`) says which cells a seat sees, and a plugin offering `withVisibility` turns that into what the seat is shown and may try. Fog of War, Dark Chess, Kriegspiel and Phantom Go declare it, and the three chess modules are gone. Every seat's view, the moves it is offered and its AI's picture of the board replay identically. Duck Chess, Fog of War and Dark Chess declare their King-capture ending with `win.no-pieces`
- Berserk plays the bonus move its page states. A check earns one more move through `turn.continuation` (`earns`, `earnedBy`, `earnedMarked`). The bonus may be made by neither the piece that moved nor any piece giving check, it may give no new check, and it is forfeited when no such move exists. Before, the bonus could be any move, including the checking Queen taking the King
- Asalto's garrison, beaten below a number of pieces, is the same rule with `fewerThan`; hop asks it, as it asks the zone rule for a filled camp
- `composeSharedRules` is exported from `@moddable/engine/play`, for a plugin built on its own to get the shared rules a game would give it

#### 2026-12-21
- Los Alamos Vierschach plays as two allied teams in Vierschach's batting order: a checkmated player is eliminated, the army leaving the board with its King, and a team wins when both opposing Kings are mated. It had no four-player settings, played as a free-for-all, and hung at the first mate
- A mate at a table of three or more is settled for the seats in the order they play, not by seat number. With a declared turn order the engine looked at a seat that could move and stopped short of the mated seat actually due next, which was left with no move
- Armies that advance across the board (Vierschach's East and West, the side boards of Tandem and Bughouse games) have their pawn double step; their start line was looked for by rank, so none of their pawns stood on it
- `loadFen`, `toFen`, `fenAfterMove`, `findLegalMove`, `writeMove` and `loadPuzzle` are exported from `@moddable/engine/play`, so a consumer loads a full FEN (side to move, castling, en passant, clocks) rather than through `setup`, which reads only the board
- Königrufen plays, through a new `calling` shape: forehand's "Mein Spiel" and bidding with priority by seat over fourteen contracts, a called King whose holder is a partner no other seat is told of until the King is played, the talon shown in halves of three with the other half to the opponents (or taken whole and unseen, or left face down), Kings and the Trull never laid away, the duty to follow and to play a tarock, the negative contracts' duty to beat the trick and keep the Pagat until last, colour contracts in which tarocks win only a tarock lead, Trischaken with the talon added to the first six tricks, birds kept for their trick, the open contracts' hand shown to all, card points counted in threes, bonuses silent or announced, the Kontra ladder, and settlement two against two or one against three. Every frontmatter value is read from the game's page; where the page leaves a choice open, its `approximations` say what the engine does
- Shogi: a player with no legal move loses whether in check or not, as every shogi page in the corpus says. Dobutsu could box a Lion in without attacking it, and the game then hung with the side to move offered nothing
- `checkWin` is asked from the side of the seat that just moved wherever it is asked, as the move pipeline and the AI already asked it. Asked afterwards from the next seat's side, a session or the play page could call a game won a move early, or miss the end of one. Morris, which assumed the other side, now tests the seat to move next for stalemate
- Two Shax puzzles are withdrawn. Each asked for the one move that forms a mill, but each position also has a move that leaves the opponent no legal move and wins at once, which the engine now sees
- Sessions: a try the referee turns down (Phantom Go, Kriegspiel, Dark Chess) answers `REFUSED`, with `announced: false`, instead of `ILLEGAL`, so a room can say "try another move" rather than report a fault
- Fog of War offers each seat its real legal moves. A seat there sees every square it can move to, so it makes no tries, but it was offered Kriegspiel-style ones and one in six was turned down
- Patience diagrams are drawn as patience: Klondike, FreeCell and Spider deal into the columns their topology declares, with the top row each one has (Klondike's stock and waste, FreeCell's four free cells with every card face up, Spider's stock and eight foundations). They had been drawn as a card table with one draw pile, and Spider's single seat made its drawing 10^17 units wide
- A tableau topology declares `stock`, `waste`, `reserve` and `faceUp`; its cells follow

#### 2026-12-17
- Hex SDK: `prepare(game)` loads the tables a generator rolls on (Mausritter), and `generate()` refuses to run before they arrive instead of returning the blank placeholder map. Results carry the generator's `hook` on its own, `listGames()` carries each game's licence credit, its layouts and whether it needs preparing, and `generate()` now passes `opts.layout` through. It used to pass a random-number generator where Twilight and Colony expect a layout name, so SDK callers always got the default board
- The RPG reference and character tools read the rules from beside the engine wherever it is served, not only from the one local path they were written on; on any other root, CI's included, they found no tables
- French Tarot plays on the engine's own tarot cards, through a new `taker` shape: a one-round auction of four contracts, the dog shown and exchanged or set aside unseen by contract, a discard that keeps Kings, trumps and the Excuse, trumping and overtrumping, the Excuse kept by its side for a half-point card and changing sides in the last trick, targets set by the oudlers captured, petit au bout, handfuls, slams, and scores that always total zero. A game is four deals, or 8, 12 or 16 chosen on the play page
- Königrufen has its 54-card pack and a table diagram; it is not yet played
- Four new card games play: Briscola and Scopa on the Italian pack, Durak on the Russian pack and Belote on the 32-card French pack. Briscola is trick-taking with no duty to follow suit (`follow: free`), a trump turned under the stock and drawn last, a draw from the stock after every trick and card points (`scoring: card-points`); two play alone and four as partners. Scopa is the Casino table without builds: one card or one set per capture with a single match first, compulsory capture, a point for each sweep, and cards, coins, the settebello and the primiera
- A new `bouts` shape plays Durak: attack and defence, throwing in ranks already on the table up to the defender's hand and six cards, picking up, refilling with the defender last, the lowest trump swapped for the turned card, and the last player holding cards named the durak
- A new `trump-points` shape plays Belote: the turned card taken for trumps or another suit named in a second round, the rest dealt after the bidding, ranks and values that change in trumps, trumping and overtrumping except when a partner is winning, sequences, squares and Belote-Rebelote with only the best side's declarations scoring, dedans and capot
- Table diagrams deal from the pack each game declares. They read only the `deal:` block, so Belote, Euchre and Oicho-Kabu were drawn from full packs, Canasta, Spider and Blackjack from one pack, and Mexican Train and Chickenfoot from the double-six set, which could not deal their hands
- Three card sets in the piece gallery: our own 78-card tarot (21 trumps from seed to world, the Excuse, four suits with a cavalier, and a back to match, drawn by `scripts/gen-tarot-set.mjs`), the Brescia Italian 40 (ZZandro, CC BY-SA 4.0) and the Atlas Russian 36 (Dmitry Fomin, CC0), fetched by `scripts/fetch-commons-cards.mjs`, which checks every file's licence and author on Commons. Italian and Russian backs drawn to match their faces
- New decks `tarot-78`, `italian-40` and `russian-36`; a tarot pack stripped of pips (Königrufen's 54) is declared in frontmatter as `pips: { red, black }`
- `api/pieces/index.json` is now built from the gallery: it was a hand copy, 22 sets behind
- The Generate page shows each RPG tool live: the games are listed on one side and the chosen one runs, embedded, on the other, with a link to its full page. Character generators open on a rolled character (`?mode=random` or `create` on the address)
- The reference tool rolls: a Roll button on every oracle and table category rolls each of its tables once on that table's own dice and lays the results out as cards, each naming its table, dice and roll
- An RPG tool's game list holds only the RPGs and its tool list only their two tools; it used to list every family in the rules, and choosing a board game there drew a board that could not be played. The nav marks Generate, not Play, on any generator
- `?game=mausritter&variant=character-sheet` (and `reference`) opens the RPG tool again: registering the Mausritter hexcrawl had sent those links to the map. Embedded hex maps take every registered generator, Mausritter included
- New Generate page (`/generate/`) and nav item on every page: the seven hex map generators, each with a live preview, and the RPG character generators and reference and oracle tables, all read from the generator registry and the rules manifest. Each still opens at its `/play/` address, so embeds and the rules site's links are unchanged. The homepage's Platform grid gains Generate and API cards, and its Open Source card fills whatever the last row leaves (a full row when the row above is full)
- Hovering a hex with a long description no longer pushes the map aside: the info line truncates (full text in its tooltip) instead of widening the canvas column
- A hex map whose tables fail to load says so on the map; local pages read the hub from the sibling rules checkout; maps without players have no players box
- Oh Hell, Pitch and Casino play (325 playable). Trick-taking gains hands that change size each deal (`handSizes`, down to one and back), the next card turned for trumps, the dealer's hook on the total of bids, and exact-bid scoring; Pitch's auction (two to smudge, the dealer may steal and is forced at two), trumps named by the first lead, trumping while able to follow, and High, Low, Jack and Game with the bidder set back, in `all-fours.js`
- Oracle tables roll their own dice: a table's `roll` (2d6, d66, d20, d6+d8, d6+ with a modifier) is rolled and each row's range (`n`, `a-b`, `a+`) read off, so bell-curve tables are no longer flat. A row of columns returns its cells joined, or one column on request; a hub's `{ tables: [...] }` file is read by table id
- New hex map: the Mausritter hexcrawl, run as the SRD gives it (5×5, a settlement in the centre, hex type, landmark by terrain, detail, settlements with size, governance, details, name and tavern, and a first-session hook). Its tables are read from the rules site when the map is made, the seed makes the same map again, and the CC BY attribution is drawn under every map
- New `building` shape for Casino: captures by rank or by sums (any part of what a card could take), single and multiple builds, increasing and adding to builds, no trailing while you own a build, the last capturer takes the table, and 11 points a deal
- Embedded games show their action buttons (roll, throw, bet, bid, pass, draw, buy, ready) with the board: beside it in a wide frame, under it in a tall one, styled as on the full page. Embeds left the sidebar out and the buttons with it, so 76 playable variants in 19 families could not be played embedded, among them every card and dice game on the family pages, Backgammon and Go
- New slow suite `embed-playable`: plays every playable variant and fails on any legal move an embed cannot make. What an embed draws is one list (`js/embed-layout.js`) that the play page places its panels from and the test reads
- The slow-workflow guard recognises suites outside `packages/`

#### 2026-12-16
- RPG character sheet links (`/play/?game={rpg}&variant=character-sheet`) open the sheet again: since play.js began loading only for hex maps, they reached the board-game player and failed with "Unknown game family"
- Character sheets draw aspects, skill pyramids, stress tracks, consequences, ratings (action dots, approaches) and harm rows, each with Create-mode inputs. An unknown section type was skipped silently, so Fate Core's sheet had lost most of its content
- Sheet headers print a value on its own line under the label instead of over it
- Long box tracks wrap onto rows (`perRow`) instead of stopping at 30
- `export-chargen.mjs` resolves manifests from the rules repo again: every sheet was being skipped
- RPG data files that key their records by id (Ironsworn's moves and assets) load as lists; their categories had loaded empty
- The schema validator accepts `topology.type: none`, which every boardless hub (RPGs, card, dice and tile games) uses and the cascade resolver already handles; the corpus test's ceiling drops from 56 to 37

#### 2026-12-15
- chess.moddable.games and hex.moddable.games, the retired Moddable Chess Engine and hex map generator sites, now redirect permanently: chess players go to the play page on moddable.games (embedded chess boards keep the engine's embed, and docs go to the engine docs), hex maps to the engine play page (`workers/legacy-redirects`): each old chess variant opens the same variant on the play page (all 74 real MCE variants mapped, Chess960 to Fischer Random), hex map links keep their game, seed, size, players and style, the old frameless board becomes embed mode, and docs pages go to their closest engine page
- Header runs edge to edge on every page, logo at the window's left and nav at its right, as on the play page; the play page's footer does the same, lining up with its rails
- Footer: Tools link in the Moddable Games column
- Embedded play page: embed mode is set before first paint (`js/embed-early.js`), so an embed never flashes the dark site and its header first; boards drawn edge to edge (shogi, morris, Ur, tafl and others) get the margin a labelled board keeps for itself, so every family sits in its frame alike
- Homepage: Create is marked live, the tile blurb matches the gallery, the rules catalogue counts (games, variants and the four kinds) now update from the rules stats (the field names had drifted), and the variant count is the rules site's own headline figure (336, rule variants plus component games), and the developer panel shows the real SDK import (`createGameForFamily` from `@moddable/engine/play`), a working embed address and the real MCP tool names

#### 2026-12-07
- A board can be drawn from any seat: `renderStateAsSvg` takes `turn` (a quarter, a third or a sixth of a turn as well as a half), turning squares, ids, labels and walls together with pieces upright, and `seatTurn(family, variant, seat)` reads each seat's turn from the variant's `render.seatTurns`. A turn the board does not have throws
- Drawn by the SDK, every army of a recoloured piece set has its own colour: `recolouredArtwork(family, variant, { gallery, assetBase })` reads the base art and `renderStateAsSvg` takes it as `pieceImages`. Four-player games drawn server-side had shown every army in white
- Shogi boards drawn flipped are seen from the other side of the table: each piece is drawn with the other side's artwork for the same piece, so it points at its opponent and its writing sits as the set draws it for that side (upright on pentagon sets, turned with the piece on Kahu's). Sets drawn once and turned per seat, as four-player shogi's are, turn half round. Pieces with no direction only move
- Hex, star, track, pit and point boards drawn flipped turn round the same way as grids: pieces move to their turned places and stay the right way up, instead of the whole drawing being rotated and every chess piece on a hex board standing on its head. Writing on a board keeps its slant and reads upright, and spaces round a track face the other side of the table
- A grid drawn flipped turns round whole: squares, their ids, labels, highlights and walls move with the pieces, so a click or highlight on a flipped board lands on the square it names. Labels stay upright
- A seat in a card, tile or dice game is no longer sent the deal's seed, from which it could rebuild every other hand and every roll to come
- A seat's move log in a card game shows the cards others play face up (tricks, discards, melds, dominoes), and a seat is told the cards passed to it once they arrive

#### 2026-12-06
- The Landlord's Game and Prosperity (1932) is playable for four: Improvement Signs placed at the start, auctions open to every player, Improvements and No Trespassing Signs, Idle Land at the Real Estate Offices, railroad rides, wages set by the throw that reaches the corner, and the change to Prosperity Rules by vote or when a player becomes the Big Landlord. Under Prosperity, land rent condemns and buys the utilities, and every player wins once the poorest holds $7,000
- Houses and Improvements are drawn on the Landlord's Game board in their owner's colour, and are written into the position so a saved game keeps them
- The 1932 board's left side is corrected to $75 land rent, read from the board photograph
- Phantom Go no longer gives away where the opponent played: his moves show as "?" in the move list (or as the stones he captured, which the referee announces to both), his point is not highlighted, and the view sent to each seat carries neither his last point nor the earlier master boards
- Sessions across devices: `startGame`, `applyMove`, `seatView` and `hashView` let a server hold a game and play it for players on separate devices. A move is refused when the wrong seat sends it, a snapshot from another engine schema is refused rather than misread, and each seat is sent only what it may see, with no seed to work out a shuffle from. Every playable variant resumes exactly from a stored snapshot between any two moves
- Phantom Go, Kriegspiel, Dark Chess and Fog of War offer each player the moves their own board allows, and a try the master board refuses is answered "Illegal move" with the turn kept. The list of legal moves used to be worked out on the master board, so which points could be played showed where the opponent's pieces stood
- In Kriegspiel, Dark Chess and Fog of War a player is no longer shown the opponent's castling rights, an en-passant square from a Pawn they cannot see, or the halfmove clock. The opponent's moves show as "?" in the move list
- An embedded game that hides something sends the host page the viewing player's view, not the whole game
- On a hex chess board, working out the legal moves no longer leaves empty-cell markers behind in the position
- The AI in Phantom Go, Kriegspiel, Dark Chess and Fog of War no longer sees through the fog. It searches a position built from what its own side can see, assuming the opponent's unseen pieces are still on their opening squares, and tries its moves in order of preference until the referee allows one, as a person would

#### 2026-12-05
- The Landlord's Game plays under the 1906 Economic Game Company rules: green cards dealt and bought, auctions in which the lander has the first option, houses with section rents and the Tax Table, railroad monopolies and the Municipal Cinch, Speculation with its Broker, Luxury, the red Chance pack, Jail counted from Shelter, the official pass, the Poor House, and the end at a fifth wages
- Monarch of the World and the Single Tax play on the same rules: the Landlord holding every lot with no wages, and a vote that turns land rent into a fund buying out the franchises, building Free Colleges and raising wages, with Natural Opportunity spaces for players who cannot pay
- Dover Patrol, Aviation and Tri-Tactics play on the combat plugin, each with its own piece set. A piece may move and then attack (or answer "No attack"); harbour walls, Flags carried home, mines that blow up arrivals, anti-aircraft guns fired by Searchlights and Balloons, Troop Carriers driven back to their Aerodrome, land and sea with rivers, and Tri-Tactics' Value Table are all read from frontmatter
- Ships are dealt onto sea and land pieces onto land, and the AI keeps its own mines out of its harbour mouth when it sets up
- The combat AI plays to a finish: it brings captured Flags home, clears its own ships out of a crowded harbour, and is drawn forward the longer nobody has fought
- A Dover Patrol game is drawn as soon as neither side can ever get its own Flag back, worked out from the pieces each side has left and the game's combat rules, so a game that can no longer end does not run on forever. A game that is only blocked plays on
- A board can draw lines along square edges (Dover Patrol's Harbour Walls)
- Frontmatter keys that YAML would misread (`#`, `&`, `*`) are quoted when written, so Tri-Tactics' Value Table key survives an export
- L'Attaque plays: a combat plugin deals each side's 36 pieces into its own rows, lets each player rearrange them by swaps before declaring ready, and resolves fights by rank with the Spy, Mine, Sapper and Scout exceptions read from frontmatter. The other side's pieces are drawn covered, from a new piece set of rank tokens, and its AI plays from what its own seat can see
- A game with hidden pieces draws only what the viewing seat may see. Phantom Go no longer shows the opponent's stones
- The play page's console no longer warns about config keys nobody wrote
- The plugins page counts its plugins on every rebuild instead of staying at fourteen
- Every card, tile and dice game has rule controls on the create page: mahjong's scoring, dead wall and riichi, domino trains and spinners, blinds and chip stacks, cribbage, Canasta and gin bonuses, dice counts and targets. Controls can edit one field of a block (`blinds.big`) and leave the rest under Other settings

#### 2026-12-04
- The create page builds card, tile and dice games. A game played at a table loads without the board editor: the canvas shows the opening deal as the first seat sees it, the seat count offers what the game's deal allows, and "Try in Play" plays the draft at the card table. All 314 playable variants are now creatable
- Trick-taking, climbing and patience games have controls for their rules (trumps, the target, combinations, building, free cells and the rest), each declared beside the code that reads it. Every other setting stays editable as YAML
- A new table game starts from a family and a shape of play, taking its settings from a game the family already plays in that shape
- An imported file is read against its family's rulebook, so a game that inherits its seats (a dominoes game's south and north) shows them instead of white and black
- A grid can name its own files. Tamerlane's board reads Murray's a–k between its citadels, x9 and y2, on the board, in the move log, in FEN and on the create page; the Tali'a has a two-faced glyph of its own
- Chaturaji is rebuilt from Murray's sources: a die names the piece that moves, Kings are taken, and a Sinhasana or Chaturaji win ends it
- Tamerlane plays Murray's great chess: each Pawn promotes to its own piece, the Pawns' Pawn promotes three times, the King may once change places, and a King in the enemy citadel draws
- Hostage Chess holds captured men in prisons and rescues them by exchange; Vierschach plays as teams; Metamachy's Princes double-step and are taken en passant
- Chak, Chennis, Mansindam, Fanorona Chess, Anti-King II and Hole Chess play their own rules, with flip pieces, free castling, the King's leap and pieces that head for a target
- Morris draws by repetition and by quiet moves, Asalto rebels may huff, and mancala plays on in rounds with burnt pits

#### 2026-12-03
- Twenty-nine chess variants whose slug differs from their key had been playing as standard chess in the browser; they play their own rules again
- Every variant's rules were read against its engine block: hex pawns double-step and are taken en passant, castling travels the distance a variant declares, bare-king wins, stalemate outcomes follow each rulebook, Italian and Turkish draughts rules, xiangqi soldiers without a river, Toguz Korgool's tuzduk
- Shogi variants play repetition, campmate and a second royal; ring pawns run round the board; promotion choices, limits and the en passant cells follow each variant
- Fischer Random opens from a shuffled back rank

#### 2026-12-02
- A saved race game (Royal Ur, Senet, Pachisi, Chaupar, Nyout) loads back as the same position
- Embeds show the hand beside or below the board, so drop variants can be played embedded
- Board themes colour every grid board, shogi and xiangqi included
- Hex map games open on the play page with their generator controls, not only when embedded
- A piece set named in the URL is checked against what the variant draws, and falls back to the variant's own pieces where it has gaps
- Skat and Schafkopf have a German card back of their own
- `api/stats.json` publishes the topology count and names

#### 2026-10-22
- Embeds take `labels=0` for a bare board that fills its frame: no coordinates, no margin kept for them, no board padding
- Embeds honour the `pieces` URL parameter: the requested piece set was dropped because the Pieces menu stays empty until the gallery loads

#### 2026-09-28
- A position written by the engine loads back as the same board in 271 variants. Hex and morris now read a setup at all; halma reads it ahead of its start camps; hop boards write their cells in a fixed order; the Landlord's Game reads where its tokens stand; seven chess variants no longer let a copy of the opening override the position passed in; Pallanguzhi keeps the seeds held aside; a promoted shogi piece is written `+P` and read back promoted. A test round-trips every playable variant. The race games are still to do
- Puzzle records name their variant by its play slug (`king-of-the-hill`, `benedict`) in `variantSlug`. Twenty-five chess variants carried the older camelCase key there, so matching a puzzle to the variant it belongs to by slug missed them
- Hanafuda cards show their back face down: the deck now names the back the hanafuda set already ships
- Every piece is a picture from the piece gallery. The renderers no longer draw a stone, a draughtsman, a seed or a token as a shape when no picture resolves, and a test plays every board variant part way and checks its pieces are gallery pictures. The Landlord's Game, the one family whose players were drawn in code, now uses a gallery set of its own (`mce-player-tokens`, six pawns drawn by `scripts/gen-token-set.mjs`). A mancala pit holding more seeds than its set draws shows the largest picture with the count on it
- CI on a push takes the fast tier and the browser tests in parallel, about ten minutes where it took ninety. The slow suites run in their own workflow, each as its own job with the puzzle ratings split six ways: nightly, on main, and on pull requests that touch the AI, piece movement, the plugins or the puzzles. `npm run test:changed` runs only the tests reachable from what changed
- Every playable family has a showcase page under `/families/`, generated from the rules corpus: a live board, the variants with their rules and play links, a frontmatter excerpt and its SDK docs. A families index lists all thirty, and the site footer names the eight largest with a link to the rest
- Docs navigation is generated from one table of contents (`docs/toc.json`): every page's sidebar and "On this page" list, and the guides table on the docs index. A page missing from the table fails the build
- SDK docs cover every family: new pages for Backgammon, the race and hop plugins, the tableau plugin (cards, tiles and dice) and hosted families, and an SDK page whose table is measured per family by running the SDK (moves, hidden information, chance, AI search, SVG rendering)
- Topology pages for hexagonal trisection and triangular boards; the topologies guide documents grid arcs, tableau, trisection and triangular cells
- The create page offers only variants it can carry end to end: load, export, re-import and play as the same game. The manifest records `creatable` and `createGap` per variant; 273 of 313 playable variants qualify, and the card, tile and dice games do not yet
- Khan's Chess loads again: the piece legend read its per-seat promotion choices as one list and stopped the board drawing
- A Landlord's Game draft, and its preview on the create page, draw the board: both now fetch the board file the variant names
- "Edit Variant" on the play page is offered for every creatable variant, not only grid boards
- Surakarta's loops are drawn from the arcs its grid topology declares, round the corners outside the board, where they had sat inside it and half off the frame
- Boards embedded on family and topology pages sit centred in their frames: embed mode drops the play page's top margin and the hover hint under the board
- The homepage lays out its eight topologies in two rows of four
- `renderStateAsSvg` draws what the play page draws, for every family: a board in the variant's own surface and piece set (Backgammon now with its checkers) and a card, tile or dice table as one seat sees it. It takes the piece gallery and an asset base for artwork, highlights cells by id on any board, and asks for a board data file (the Landlord's Game) or the gallery by name rather than drawing an empty board
- `cardArtwork(family)` in the SDK resolves card, tile and domino artwork through the set the family's frontmatter names
- Shogi is drawn in squares: every shogi board had put its pieces on line crossings, eight squares a side, since July. The hoshi sit on the crossings after the third and sixth lines, Dobutsu draws its own board, and variants on other board sizes no longer inherit the 9x9 markings
- A grid marker off the board is not drawn: Dobutsu's inherited hoshi had left a stray dot at the edge of its embed

#### 2026-09-27
- Royal Ur, Senet, Nyout, Pachisi and Chaupar play through one race plugin: tracks, entry and exit, safe squares, and throws from shells, sticks or dice all declared in frontmatter
- Halma and Stern-Halma play through one hop plugin on grid and star boards, the star board being a graph with holes, neighbours and straight rays
- Tafl and Asalto play with two seats that are not mirror images: different pieces, goals and capture rules per side
- A family can be hosted by another family's plugin (`engine.plugin`), so a game that is a configuration of an existing one needs no code
- Taiwanese mahjong plays, scored by Mahjong Time's table: winning on all eight flowers and seasons or by robbing the eighth, ready on the original hand (declared with the first discard, then locked), seven pairs and a triplet, early winning by the number of discards, and graded patterns scoring only their highest. On a discard the discarder alone pays; a dealer's bonus, a continued-deal bonus and a 40-tai limit are options
- Every component game now plays: 281 playable variants
- Board export refuses a board whose named piece set is not in the gallery, or whose piece artwork is missing from the checkout, and exits non-zero so the rules repo's sync stops before recording it as fresh. The earlier check read letters in the setup and refused eight boards that are right to be empty (pieces starting in `home:`, Nukes' terrain setups)

#### 2026-09-26
- Riichi mahjong plays, scored as the European Mahjong Association's 2016 rules: a 14-tile dead wall with dora, kan dora and ura dora, the riichi stake and lock with ippatsu, furiten from one's own discards and from a passed winning tile, swap-calling barred, counters, noten payments with the dealer keeping the deal only while waiting, liability for Big Three Dragons and Big Four Winds, and han and fu with the named limits. All ten of the EMA's worked examples are tests
- Zung Jung plays: its 44 patterns added one per series with Value Honor per set, the chicken hand, the 320 limit and listed limits, the deal passing after every hand, and all three players paying with the responsible discarder covering the balance under same-round immunity
- American Classic plays from Babcock's Red Book (1923): every hand scored, the winner's and the losers', the losers settling their differences among themselves with East double, 2 points for the only possible place to win read from the hand's waits, and loose tiles refilled from the live wall
- The mahjong wall takes sixteen-tile hands and several winners on one discard, and each table rule is a declared key (dead wall, riichi, furiten, counters, noten, liability, kong limit)
- Hong Kong mahjong plays (engine#184) through a `wall` shape shared by the mahjong games: a wall with flowers set aside and replaced, discards claimed out of turn by priority (a win, then a pung or kong, then a chow for the next player only), kongs with supplement tiles, robbing a kong, and every reading of a hand as four sets and a pair, seven pairs or thirteen orphans, valued by the game's scorer. Hong Kong's faan, limit hands and payment come from Wikipedia. The flower and season tiles now draw their artwork
- Oicho-Kabu plays for play chips (engine#184) through a `tableaus` shape: forty cards, four tableaus the players bet on, compulsory and barred third cards with the bettor deciding between, the dealer drawing by the same rules, Kuppin, Shippin and Arashi, ties to the dealer, and the deal passing round. Its rules page was rewritten from both Wikipedias; the hanafuda deck can now leave months out
- Koi-Koi, Hana-Awase and Go-Stop play (engine#184) through a `fishing` shape: a card from hand and then one from the draw pile each take a card of their month, the player choosing between two and taking all three, and the captures are scored as yaku with the koi-koi call (doubling at seven, Oya-Ken for an empty hand), as card points (partners together at four), or as Go-Stop for chips with Go and Stop, ppeok, jjok, ttadak and the penalties. A card with somewhere to go is clicked, which the interaction coverage test now asks of card games
- Blackjack, Texas Hold'em and Craps play for play chips (engine#184), each player starting with a stack and betting from a set of chip values. Blackjack through a `house` shape: a house that plays by rule and that no person takes, hit, stand, double, one split, surrender, insurance, and the house standing on soft 17. Texas Hold'em through `holdem`: blinds, four betting streets, no-limit raises offered as a list, all-ins with side pots and uncalled bets returned, and the best five of seven at showdown; blinds double every ten hands and the last player with chips wins. Craps through `shooting`: Pass and Don't Pass, the point, Odds at true odds, and the dice passing on a seven-out
- Liar's Dice and Bunco play (engine#184). Liar's Dice through a `bluffing` shape: dice under a cup seen only by their owner, raises by quantity or face, a challenge that shows every die, a die lost by whoever was wrong, and the last player with dice winning. Bunco through a `rolling-rounds` shape: tables of four with partners opposite, six rounds rolling for the round's number, Buncos, the round ending at 21 at the head table, and pairs moving up and down between tables; 4, 8 or 12 players
- An action with many values - a bid in Bridge or Liar's Dice - is offered as one list and one button rather than a button for each value, and a game can list the numbers of players it seats (`deal.playerCounts`)
- Cribbage for two, three and four plays (engine#184) through a `pegging` shape: the discard to the dealer's crib (with a card from the deck for three), the starter and his heels, pegging to 31 with fifteens, pairs, runs in any order, go and last card, and the show with fifteens, pairs, runs counted for every way of making them, flushes and nobs. The first side to 121 wins at once; four play as partners
- The board gallery's Play link uses a game's own slug where its board is filed under another name, so the three- and four-player Cribbage boards open the right game
- Skat and Schafkopf play (engine#184). Skat through a `lone-declarer` shape: the auction in game values, the skat picked up or played Hand with its announcements, suit, grand and null games with the jacks as top trumps, matadors, schneider and schwarz, and overbid and lost games at double. Schafkopf through a `called-partner` shape: a Rufer, Wenz or Solo named in turn, the called ace whose holder is a partner nobody else knows until it is played, running away, Obers and Unters as trumps, and the tariff with Laufende. The number of deals is chosen before a session
- Euchre and Bridge play (engine#184), on the trick-taking shape with an auction in front. Euchre: ordering up and naming trump with the dealer stuck, the bowers ranking above the Ace and counting as trumps, going alone with the partner sitting out, and makers' scoring to 10. Bridge: the contract auction with doubles and redoubles, a dummy laid face up and played by the declarer, and rubber scoring with vulnerability, slams and the rubber bonus. A game can say another seat chooses for the one to play (`actsFor`), so the page lets the declarer play the dummy
- Canasta plays (engine#184) through a `partnership-melds` shape: melds shared by a partnership with wild cards (at least two naturals, at most three wilds), canastas of seven, taking and freezing the pack, the first-meld minimum by score (laid one meld at a time and taken back until it is reached), red and black threes, going out only with a canasta, and scoring to 5000. The page was corrected from Pagat on four rules
- Rummy and Gin Rummy play (engine#184). One module counts melds for both (sets, runs with the ace low, the arrangement with least deadwood), and two shapes play them: `laying` (melds on the table that anyone may lay off onto, going rummy, the discard pile turned over as the stock) and `knocking` (melds kept in hand, knocking at ten, gin and Big Gin, the undercut, the upcard offer, the void hand at two cards, bonuses at the end). When a picked card could go onto more than one meld, the page asks which
- Klondike, FreeCell and Spider play (engine#184), all from one `patience` shape: the deal, which cards show, what builds on what, which runs lift together, the empty-column rule, free cells, the FreeCell supermove, and whether the stock turns to a waste pile or deals a card to every column are frontmatter. Klondike offers Draw 1 or Draw 3 and Spider four, two or one suits, as settings before the game; a player is told when no move is left
- A card that goes somewhere - a column, a foundation, a free cell - is moved by clicking it, and where more than one place takes it the player chooses. The table draws patience columns as cascades and stock, waste, cells and foundations side by side with outlines for empty places, and a game nobody holds cards in gets the room the hands would have taken
- Mexican Train and Chickenfoot play (engine#184). Two new shapes share one way of running a hand per double, the highest first, charging the pips left in hand: `trains` (a train per player and the public Mexican Train, markers that open a train, a free first turn, a double that earns another tile and must be answered next) and `branching` (the opening double's four arms and every later double's three toes filled before play goes elsewhere, the 0-0 costing 50). Their rules pages were rewritten from Pagat, which corrected Chickenfoot's set and deal
- A domino set of our own, blank to twelve (`mce-dominoes-double12`, drawn by `scripts/gen-domino-set.mjs`), for the double-nine and double-twelve games the six-pip sets could not draw
- President plays (engine#184). The climbing shape Big 2 uses can play on past the first player out to a full finishing order (`playTo: finishing-order`). Finishing places become roles, the lower roles' best cards pass up before the next round and the higher roles return as many of their choosing, and the Scum leads. A sequence of three or more consecutive ranks is a combination, as the rules name it
- A variant can offer settings to choose before a game: the number of players its deal allows, and any option its plugin block declares. The play page shows each as a select; President offers four to eight players and a number of rounds, or open play

#### 2026-09-25
- Hand cards can be picked. Card artwork opts out of clicks like all decoration, and a card's group has no area of its own, so every hand drew correctly and none of it could be played in the browser. Each pickable card now carries a hit rectangle, and the every-family click sweep plays card, domino and dice tables through their cards and actions, witnessed by the move log
- The config-key guard checks every family with core's shared check. It had been reading an empty plugin registry and passing over nothing
- 251 playable variants across 13 families

#### 2026-09-24
- Yalta Chess plays: three players on a hexagon of 96 squares, each player's half the ordinary four ranks by eight files, meeting at the centre (engine#26). The board is a topology of its own, `hexagonal-trisection`, whose lines are traced cell to cell rather than computed, so a file runs on into the next player's half and turns to meet it. Six squares meet at the centre instead of four, and a diagonal arriving there forks into the two squares of its own colour, which is the source's "choice of path when passing the center" for bishops, queens and capturing pawns. A Rook never has a choice, and a Knight always changes colour
- A mate at a table of three is judged when the mated player's turn comes, so the player moving in between may still break it, and the army passes to whoever gave the check first (`matedArmy: mater`). Its pieces change colour and remember where they came from, so a captured pawn keeps running the way it always did. A King left where it can be taken is taken, and its army goes the same way. A stalemate draws
- Castling works on any board that names a seat's back rank, a pawn's direction can come from the board rather than one vector, and a board without rows has a real position key: the AI's transposition table keyed every hex chess position the same
- Circular Chess, Byzantine Chess and Toroidal Byzantine are drawn as the rings their sources draw (engine#27). A grid whose files wrap may say `render.mode: annular`: its rows become rings, outermost first as the corpus writes them, and its columns the spokes, with every square keeping its id, so pieces, moves and clicks are the flat board's. `render.rotation` turns it to seat a player at the bottom, and flipping turns the ring round rather than mirroring it, which would put the outer ring inside
- San-kwo-k'i's board is the same shape with its pieces on the points. The topology draws it that way too, but only once the board's size is declared, and its sources do not give it, so it stays unplayable and says why
- Sankaku Shogi plays, on a board of triangles (engine#173). Its source's own diagram gives the board, ranks of 3, 5, 7, 7, 7, 7, 5 and 3 triangles, which a new `triangular` topology takes as a picture, one row of `A` (apex up), `V` (apex down) and `.` per rank. It has the source's two relations: orthogonal through a side, along three strips of triangles with two directions each, and adjacent by side or corner, up to twelve cells. The Chariot runs down a Soldier and slides on (`runDown`), the Cavalry leaps on again from a friendly piece (`relay`), the Soldier and Cavalry promote to General by capturing (`promoteOnCapture`), a Soldier cannot take a Chariot and an Emperor cannot take a defended Emperor (`captureImmunity`), and the game is won by taking the Emperor rather than by mate (`noCheck`). The Emperor and General have their own pieces, 皇 and 將
- Ten games played with cards, dominoes or dice play, each from its frontmatter alone (engine#176): Big 2, War, Whist, Hearts, Spades and Crazy Eights on the standard deck; Block and All Fives on the double-six set; Yahtzee and Farkle on dice. One plugin serves every component family. A game names its shape under `plugins.<family>.game` - `climbing`, `war`, `trick-taking`, `shedding`, `dominoes`, `scorecard`, `press-your-luck` - and gives everything else as data: rank and suit order, trump, what may not be led, passing and bidding, penalty cards, partnerships, a target score, Yahtzee's thirteen categories as rules over the dice, Farkle's scoring combinations. A seat holds its hand privately (`projectForSeat`) and the computer seats choose from what they can see. The play page draws the table as the person's seat sees it, their own hand face up and the others' backs, and a move is made by picking cards and pressing Play, Pass, Give, Roll or Bank, or a bid; one card that could be two moves - an eight naming a suit, a tile that fits either end - asks which. Component games are found where the rules keep them, one directory per game under `content/games`, and the playability manifest records the path
- The create page loads, exports and plays every one of the 239 playable variants without losing anything. It used to rebuild a variant from its own controls, so everything it had no control for was dropped: 44 of 239 survived a load and an export. It now keeps the variant it was given and writes back only what was changed, and a test checks five ways in and out for every playable variant against what the engine plays
- Anything playable can also be built on the create page. Settings with no control of their own (a turn order, a pawn configuration, a drawing program, a board of several layers) are shown under Other settings as the YAML they are written as, and the page offers every setting the family's plugin reads
- A cell brush paints cells void, blocked or tinted, and writes a board's voids and its drawn holes as one pair. Painting the centre of a 7x7 board void gives Rollerball's board
- Boards can wrap their edges, stack layers, and be hex boards of any shape, orientation or set of cells. Setups in four-player notation, on hex cells and across layers can be placed on, where before they could only be loaded
- A piece can take its artwork from any set, emoji included, by name (`pieces.art`), and its movement in Betza notation, which any family now reads. A Betza doubled atom is a rider: `NN` is the nightrider, `WW` the rook, where they compiled to two single leaps
- Move previews walk the board's real topology, so they stop at voids and wrap round edges; Try in Play works on every topology; the family picker offers every playable family
- Dragon Chess let a player in check gate a Dragon anywhere, and one captured pawn gave an endless supply of Dragons. It now uses the shared drop rule from a reserve that captures never feed
- Makpong started from the chess position everywhere but the play page. It starts from Makruk's
- The frontmatter writer loses nothing across the whole rules corpus. It wrote nested lists as `[object Object]` and empty blocks as nothing; the reader took a quoted URL in a list for a map and never unescaped a quote
- Resolving a variant no longer edits the variant it was given
- A variant's surface colours sit on its family's surface before its derived colours are worked out, the same in play as on the board gallery
- Four-player setups are read and written by one reader and one writer in core, where the grid topology, the renderer, play and the create page each had a loop
- A mancala board with no stores read its second side from the store field the corpus writes, and emptied it
- The start-position test now builds each variant from its rules file. It had been building the family default, and twelve of its thirteen recorded mismatches were its own reader
- An exported file carries its page as well as its frontmatter, in the order it was loaded, so every variant in the rules corpus exports as it came in. A board built from scratch says it is its author's (`published: false`, `author`, an Attribution section), which is what the rules repo's attribution check accepts as making no claim. A file that `extends` another is completed from its parent on import and exports whole
- Every puzzle record carries its own licence (`license`), and `meta.licenses` says what each rests on: the Lichess records are CC0, as the Lichess database states; the 200 from László Polgár's book have no licence on record and say `unverified`
- Minimax saw a win in chess and nowhere else. The simulator asked each plugin whether the game was won from the side about to move, where the game asks from the side that just moved, so a draughts position won by leaving the opponent no move scored as a draw. MCTS gave every game won by a named player to seat 0, and a drawn end scored as a win for the side to move
- Every way of building a game now registers the families' variant modules. Only the play page and the tests did, so the SDK and scripts built variants without them: Gomoku could not be won, and the puzzle generator proved 218 puzzles under the wrong rules (Antichess and Three-check under standard chess). All 835 generated puzzles were proved again: 617 stand, the 218 are moved to `rejected` with their reasons, and a slow-tier test re-proves every generated puzzle
- Every playable family now has puzzles, including Hex (the winning connection), Gomoku and Renju (the winning line) and Three Men's Morris, and the pool has its first engine-generated wins in two, proved exhaustively. Each puzzle records which levels of the engine's own AI solve it (`difficulty`, `ai`), searched deterministically so the result is the same on any machine; `meta.unsolvedByEngine` lists the puzzles that beat it, and a slow-tier test fails if the AI stops solving one it solved
- Puzzles for Go (the biggest capture), mancala (the sow that wins most seeds), morris (the move that forms a mill), reversi (the most discs turned) and the Landlord's Game (the choice with the best chance of winning, computed exactly over the dice). Each plugin says what a puzzle is in its game (`puzzleObjective`); positions a FEN cannot carry are kept as the engine's own snapshot. Themes are read from the position, not the family name
- The AI can search deterministically - a node or iteration budget instead of the clock, and a seeded random source - so a position searched twice is searched the same way

#### 2026-09-22
- Delirious Bughouse plays: Bughouse on the model Tandem built, with its author's two changes. Pawns may only be placed on the 2nd to 6th ranks counted from the player's own side (`pawnDropRanks`), and a captured promoted piece stays what it became while its promoter gets the pawn back (`promotionsKept`), so every promotion adds a piece to the game. Seats move White1, Black2, White3, Black4, the order its source records its example game in. The page's later stages (Dice Chess, Worst Move and the fairy stages) are separate games and are not played
- Stupidhouse plays, and plays the game its source describes. Partners share a colour, so a captured piece belongs to the partner's opponent, and the partner must place it on their own board instead of moving: every capture forces your partner to give their opponent a piece. A dropped piece can now belong to the board's opponent (`dropsFor: opponent`) and a drop can be compulsory (`dropsCompulsory`)
- Tandem Chess plays: two boards in one game with four seats, White A and Black B against Black A and White B. A board is played by its own two seats (`layerSeats`) and each is still written as an ordinary FEN. A capture goes to the capturer's partner, who drops it on their own board and may not give check with it. Seats move in the turn-based order the source gives for e-mail play, declared as `turnOrder`, and when one board ends its seats leave the order while the other board plays on. The match is scored 1 / ½ / 0 per board and won by a partnership. Real-time play with clocks waits for sessions (#177)
- Crazyhouse let a player in check drop a piece anywhere and ignore the check, and let pawns be dropped on their own first rank; its rulebook forbids both. Crazyhouse carried its own copy of the drop action, which had both faults; it now uses the shared one, where both are fixed
- The play page dropped a variant's `firstPlayer`, so Tibetan Go opened with the wrong seat
- 239 playable variants
- Raumschach plays. Its five levels are one volume, not five boards: a Rook slides up a column exactly as it slides along a file. A grid with layers now says which kind of stack it is, `layerAdjacency: none` for Alice's separate boards and `stacked` for a volume, and a direction may carry a third component for the level. On a stacked board "orthogonal", "diagonal" and "all" mean 6, 12 and 26 directions, a new "triagonal" means 8, and the Knight's leap is (0,1,2), so the ordinary Rook, Bishop, Queen, King and Knight become their 3D selves with nothing declared
- Gygax Chess plays: three boards, fifteen piece types, each moving differently on each board. It needed four things that are now general. A capture from afar that leaves the capturer where it stands (the Dragon), a freeze declared as a piece type and an offset (the Basilisk), a quiet move to any empty cell of a region (the Sylph's return home), and a leap that is blocked by the cell on its level or the cell on its column (the Elemental)
- Spherical Chess plays, and plays a sphere. A pole is a reflection, not a wrap: crossing one keeps the rank, goes half way round it and reverses the direction of travel. The engine wrapped the rank like a torus, so a Rook stepping off rank 1 arrived on rank 8. One walker now carries every ray, step and leap over a pole, and a line on a joined board runs until it returns to its start rather than stopping at the longest side, which had cut every great circle in half
- A capture from afar was deleted by the move that made it. Every applier moved the piece to its destination and then cleared its origin, and for a piece that does not move those are the same square. The legality check had the same fault, so a capture from afar was also judged with the capturer missing. On the play page the move is clicked on its victim
- A pawn on Alice's second board reached the last rank and stayed a pawn: promotion and start ranks were built for the first plane only. They are that rank on every plane now, and a named region can add `layers` to say which planes it covers
- Gygax's setup was upside down against its source, with Gold on rank 8, and its level labels ran the opposite way to its boards, so the sky was captioned Subterranean. Raumschach's Queen was missing the triagonal move both sources give it, and its pawn's upward capture was transcribed as a triagonal. Each fixed against chessvariants.com, with the pawn rules and the Spherical Chess pole rules recorded as disputes where the published versions disagree
- The three tandem variants move out of #159 into #179: their two boards are the easy part, and what they need is two turn orders side by side and a hand shared across games
- Gygax Chess draws every piece as itself, with Richard Ryley's fifteen piece icons (boardgamegeek.com/filepage/229556), split into pieces and credited to him. The board shows them in Gold and Scarlet, as the sides are named, and `ryley-gygax` holds all fifteen in White, Black, Gold and Scarlet so a four-player version (#181) needs no new artwork. The traced outlines had transparent interiors, so a light piece showed the board through it; each piece now has a fill underneath
- The piece gallery links each set's author to where the artwork came from, since some sets are used on condition of credit
- The piece gallery showed empty tiles for every piece MCE Congo inherits. Congo extends MCE Fairy Complete, which extends MCE Chess and draws from four other sets; the gallery followed one level, read each inherited file from the wrong folder, and listed Congo's own Zebra twice. It follows the whole chain now, and a set's own pieces replace the ones it inherits. Congo is the only variant that uses the set and all eight of its pieces are Congo's own discs, so it no longer inherits anything: the gallery shows its sixteen pieces and nothing borrowed

#### 2026-09-13
- Taikyoku's left and right Mountain Eagles have their own pieces (左嶽 and 右嶽). They became two pieces when the article gave them mirror-opposite moves, and the set still drew only the old single eagle. All four fell back to a gote Silver General, so sente's pair faced the wrong way on the board, the gallery and the rulebook diagram
- Nothing had caught it, because every check asked whether a piece resolves to an image and it did: to someone else's. The renderer now reports any piece drawn with the set's fallback artwork where the set has a piece of its own for everything else, and the snapshot run fails on one. Across all 334 boards it found these four and nothing more

#### 2026-09-12
- Banqi plays. All 32 pieces face down on half a Xiangqi board, and a face-down piece has no colour either: the first flip of the game decides who commands which side. Turning a piece over is a move, and in the opening position it is the only move there is
- Its capture compares the two pieces rather than asking how the attacker moves - a piece takes an equal or lower rank, the Soldier takes the General and the General may not take the Soldier, and the unranked Cannon takes anything but only over a screen. Declared as a rank order with its exceptions beside it, so Dou Shou Qi's eight animals can use the same thing
- Phantom Go plays. Each player sees only their own stones, and unlike fog-of-war chess there is nothing to draw where an opponent's stone stands - an empty point and a hidden stone are indistinguishable, which is the game. The referee announces captures to both seats with the exact stones, and the log lives in the slice so a player who reconnects hears it again
- Whether a face-down piece can be captured is now a rule a variant states rather than one assumed either way: Jieqi takes a covered piece normally, Banqi cannot touch one
- A cell is face down when its type says so and nowhere else. It carried a flag beside the type at first, and a board loaded from a FEN had the type without the flag - so every rule written against the flag stopped applying to a loaded position, and a face-down piece could be captured
- Two guards could not see an action that names a cell and no origin. The mobility sweep read a flip as "this piece type never moves", and the interaction model answered a click on a face-down piece with a deselect - which would have left Banqi unplayable in the page that declares it playable. Both ask by shape now
- 233 playable variants
- Jieqi plays. Every piece but the General starts face down, shuffled across the squares those pieces normally occupy, so the piece on a Chariot's home square is usually not a Chariot: it must move as a Chariot until it moves at all, and making that move turns it face up. 231 playable variants
- The first cut of it stored the true identity in `type` and the face-down state in a flag beside it, and `toFen` published the entire hidden army in the opening position - because everything generic reads `type`. A covered cell's `type` is the covered type now and the truth lives in `trueType`, so the safe value is what a consumer gets by default and only the projection knows better
- Its rulebook contradicted itself and the source it cites. It said each player's Advisors are dealt to the Advisor squares, which would make revelation reveal nothing; pychess.org, cited in the file, says the pieces are "randomly put on original positions"
- Kriegspiel was `playable: true` with no variant module at all, so it loaded, played and finished as ordinary chess with both positions fully visible. The one thing the variant is defined by was absent, and absent silently. It now hides every one of the opponent's pieces, keeps standard legality rather than king-capture (the engine refusing an illegal move is the referee's ruling on that move), and records the referee's announcements as an approximation, since a third participant that is neither seat has no shape in the engine yet
- Dark Chess and Fog of War filtered correctly and filtered in the wrong place: `getVisibility` is handed the whole state and returns advice about what to draw, so the caller ends up holding the opponent's position and being trusted not to look at it. A plugin now declares a projection instead, and `viewForSeat` withholds
- Every variant puzzle in the corpus is solvable as shipped, for the first time: 835 of 835. The suite that checks them had `const FAMILY = 'chess'` and handed it to both the manifest lookup and the engine, so thirteen good slugs were reported missing from the manifest and twenty-three records were reported unplayable because the engine had been asked for a chess variant called janggi
- Puzzle records now carry the family they belong to. A slug is not an identity - `standard`, `9x9` and `13x13` are each used by several families - and it worked until now only because every consumer assumed chess
- Seven puzzles whose recorded answer is not a legal move are gone, and the merge script refuses that class at the door, checking each record against the engine for its own family. Three positions had reached the corpus stamped onto both `diceChess` and `weakChess`, legal in neither
- A slice can declare that it holds something one seat knows and another does not, and say how a seat sees it. The boundary is the read: `get` and `getAll` still return the truth, because the move pipeline hands full state to every plugin, and `viewFor(seat)` is the only shape meant to cross a boundary. The alternative shape - a slice carrying public and private halves for each consumer to pick from - serialises the opponent's hand into every response and relies on the reader not looking, which is a leak that ships by default
- Asking for a view without saying whose it is now throws. A view with no viewer is the full state, so the mistake that matters fails loudly rather than returning everything

#### 2026-09-10
- Shogi is complete but for the one variant needing a triangular topology. Taikyoku (36x36, 209 piece types), Tai (25x25, 93) and Maka-Dai-Dai (19x19, 50) all play, and every code in all three was verified against the published array position by position before any movement was attached
- Alice Chess plays on two boards. A multi-board game is one board with a layer coordinate: every ray stays inside its own plane, and crossing is a rule rather than geometry
- Four places turned a cell index into a row without subtracting its plane, and each broke differently. `step` was the last, and pawns are the only pieces that use it - so the symptom was "pawns cannot move on the second board, everything else is fine"
- 230 playable variants

#### 2026-09-07
- The Xiangqi piece set gained a face-down disc: a blank back, which is what Banqi is played with. Its 32 pieces had been rendering as 32 copies of one black chess piece, because a `?` in the setup is not a token any schema knows and every one of them fell through to a fallback glyph
- Congo's board gained its river, and Blind Chess left the chess gallery for Xiangqi as Banqi, on a board the right way round
- The e2e sweep that requires every playable family to answer a click could not see a move indicator on an intersection board. It identified one as a shape centre that did not exist when the board was at rest, which is true of a square only while nothing is drawn on it: Alquerque draws a marker at every point, so the indicator on its empty middle landed on a centre the board always had. It counts shapes per centre now, and Alquerque plays in the browser as it always did
- The board gallery offers a Rules link on every board and a Play link on the 220 the engine can start. A diagram is not a game, so a board that cannot be played is offered no Play link rather than one that lands nowhere
- Those Rules URLs are read from moddable-rules rather than composed here. `family/variants/slug/` is right for most variants and wrong for every single-variant game, whose only page is `family/index.html`. moddable-rules resolves each URL against the site it actually built; the gallery reads that answer, and a test resolves all 332 against the built pages so a guessed shape cannot pass again
- Where those pages can be read from depends on how the checkout is served - `dist/` locally, `_site/` assembled, the site root deployed - so `play-shared.js` probes for the root that answers instead of assuming one
- The published board gallery was stale by an entire rename. `api/boards/index.json` was written by hand once and never again: it still listed the 153 `moddable-chess--*` ids deleted months ago, named a yalta board that does not render, and was missing every variant added since. It is generated from the gallery index now, so the published list cannot disagree with the files it names
- That also corrected the published family count, 33 against a real 34, and a sentence in the docs that had said six families were fully playable since the time there were six. There are ten
- Quang Trung plays. Its entry claimed only a missing win condition; none of its seven piece types was modelled and it played as ordinary Xiangqi on a 10x10 board. Six are declarations, and two needed the engine: a Chariot that captures by jumping the target rather than landing on it, and a General and Pawns confined to the middle files at all times
- A locust capture takes the piece it jumped, which is not the square it landed on. The xiangqi plugin dropped that from the move and never removed the victim, so any piece capturing this way would have moved and left its target standing
- Janggi plays. Its palaces are drawn with an X and a piece may only move diagonally where a line is drawn - the same question Alquerque asked of the grid, asked of a 3x3 region. Its Elephant turns the other way from Xiangqi's: one step orthogonally, then two diagonally outward, blocked by anything on either square it passes over
- Bikjang: two Generals facing on an open file leaves the player to move exactly two choices, break it or pass, and passing ends the game drawn. Moves that leave them facing are not offered
- `bent` had no `orthogonal` direction family, so `first: orthogonal` fell through to the default and turned the wrong way in silence
- Kyoto Shogi plays. It has no promotion zone at all: every piece but the King flips to its other face after every move, so the flip is applied rather than offered. A piece in hand is two moves rather than one, because a captured piece may be dropped with either side up
- Its setup string and its own piece table disagreed about where the King stands, and the string also wrote a Tokin as a Lance. The sources give T-S-K-G-P, which is the table
- Annan Shogi plays. Each piece borrows the move of the friendly piece directly behind it, so a Pawn with a Rook behind it attacks along the whole rank and file - and gets its own single step back the moment the Rook leaves. The borrow reads one square and stops, because it is not transitive
- The "capture the enabler behind the checker" escape its entry warned about needs no special handling: legality is tested by simulating the move, and after the capture the checker is no longer borrowing anything
- An empty list in a Create page rule was dropped as meaningless. Where the default has entries, empty is a real and different value, and Annan was silently given back the drop restriction it declares it does not have
- Dameo, Bashni and Lasca play, and the draughts family is complete at 20 of 20. Dameo adds the phalanx: a straight unbroken line of men slides forward as one, which on the board is the rearmost man relocating past the head
- Bashni and Lasca take nothing off the board. A captured piece goes to the bottom of the column that took it, only the top of a captured column is taken, and the rest is uncovered and handed to whoever is now on top. A square holds an ordered column, and everything that reads ownership, move type or promotion still reads its top
- A column of seven rendered as a single man. The live board now carries its depths and marks any square holding more than one piece, because a surface that cannot show what is buried is not a surface anyone can play on

#### 2026-09-06
- Ultima plays. Its premise is that every piece has its own way of taking and none of them is "move onto it", and the engine gave all seven the queen's slide and ordinary displacement capture - so the movement was right and the game was not. Withdrawal, coordination, leaping, pinching, immobilisation and the Chameleon's mimicry are all in, and the King is taken outright rather than mated
- Bao plays, and the mancala family is now entirely configuration. It is the one variant that is not two players sharing a ring: each has a private sixteen-pit circuit, inner row and outer, and a sow never leaves the sower's half. The capture is the only thing that crosses
- Three things had assumed one row a side and were wrong on four: the pit serialiser wrote three groups of eight and dropped half the board, the renderer drew each player's inner and outer rows the wrong way round, and the create page's round-trip lost `rows` entirely
- The family's seed-conservation guard counted the board and the held seeds but not the reserve, so Bao looked as though it created a seed every time it played one from hand
- Frisian Draughts plays. Movement on the diagonals and capture in all eight directions were one direction table asking one question; they are now two. Its majority rule weighs captures rather than counting them - a king is 1.5 men, two kings 3.5 - and the same king may not make a fourth consecutive quiet move while its owner still has a man
- Xiang Fu plays. Three glyphs were missing from a piece set we wrote ourselves, so drawing them was the same job as the Banner and the Vao already in it: Champion 傑, Pupil 徒, Mahout 馭, Crossbow 弩. Half its pieces had been rendering as empty squares
- The undrawable-piece warning no longer names pieces that are not on the board. A variant's vocabulary is merged over its family's, so Xiang Fu declares a Knight and inherits a Horse it never places
- S-Chess gates. Its Hawk and Elephant sat in a `hand` the engine never read, because a hand was only ever a by-product of `drops` and this variant has none, so it played as ordinary chess. Gating rides along with the move that opens it: every move off a square still holding its original back-rank piece is offered plainly and once per piece in reserve
- Capture-to-hand now asks whether the variant declares `drops` rather than whether a hand exists. Seeding S-Chess's reserve filled it with captured pawns until it asked the right question
- Manchu+ plays. Its Banner combines Chariot, Cannon and Horse, and needed no plugin code: the piece-behaviour vocabulary the xiangqi family already reads composes a rider, a screen-capturing hopper and a lame knight leaper. `vocabulary` was read by the plugin and missing from its config keys, so declaring one warned
- Pallanguzhi plays. It relays from the pit *after* the last seed rather than the pit the last seed fell into, and its capture is measured from the empty pit that ended the sow: skip it, take the one beyond, then check again from there. Two parametric additions, `relay: next` and `captureRule: skipOneBeyond`, rather than a Pallanguzhi branch
- The renderer's own warning about pieces it cannot draw was wrong forty times out of fifty-one. It checked only a set's own entries, so `mce-fairy-complete extends mce-chess` reported the whole base set as missing while Capablanca's Archbishop drew perfectly, and it rebuilt the key as `w`/`b` plus uppercase, so a four-player set keyed `rK` was reported as `bRK`. It now asks the renderer's own resolver against the images actually built. Five warnings remain and all five are real
- Hasami Shogi plays its own game. `captureRule: custodian` was wired into applying a move and not into generating one, so the sandwich worked and moving straight onto an enemy piece worked too: twelve captures by displacement against three by sandwich, which is ordinary shogi with an unusual piece set
- Alquerque plays. Its lines run corner to corner and midpoint to midpoint, so half its points carry all four diagonals and half carry none, and a piece may only move along a line that is drawn. The topology answers whether a line exists and the plugin asks; on every other draughts board the answer is always yes, which is why nothing else moved
- The alternating-diagonal board was drawn wrong: an X in every other square gives every point exactly two diagonals, where Alquerque and Fanorona alternate between points with four and points with none. Sixteen segments either way, half of them in the wrong places. Both boards are redrawn, and a test asserts the lines the engine draws and the lines a piece may walk are the same set, in both directions
- Alquerque, Fanorona and Surakarta each shipped twenty-four black stones on a board that starts twelve against twelve. All three declared their pieces as `w: {type: stone, color: white}` where the renderer wants `w: wS`, so every piece fell to one key. Fanorona and Surakarta were overriding a correct declaration in their own rulebooks
- All three also drew their stones a full cell wide on a board of points, so the stones met edge to edge and covered the lines they stand on. `pieceScale` is declared per board and leaves the other 331 exactly as they were
- Two variants played on a board with holes in it and used the holes. Vierschach castled queenside onto a corner outside its own board, and four-player shogi dropped into them: 324 such moves in 150 plies, three pieces left standing there. Both were the same mistake made twice, because a void is stored as an empty square and neither the castling path check nor the drop generator asked the topology
- Every variant in the corpus that declares `topology.voids` is now played and checked, discovered by shape rather than named, so a variant added tomorrow is covered without editing the test. Romanchenko's Chess, which prompted the sweep, turned out to be correct already
- Go can open from a position. `setup` was in the plugin's config keys and read nowhere, so every go variant started from an empty board however its frontmatter opened - which is why Sunjang Baduk's sixteen pre-placed stones and Tibetan Go's twelve went in and were discarded, invisibly, because an empty go board looks like an empty go board. The stones now go in as an ordinary position string parsed by the topology, the path every other family already used
- A captured Xiang Fu Champion returns as a Pupil. `demotionMap` is now read by the chess plugin, the key the shogi plugin already used for the same idea, so a side can no longer drop a third royal piece onto a board that starts with two
- The realistic tile style is back for nukes, talisman and colony. The artwork existed all along in `moddable-hexmaps` as remapped Screaming Brain Studios CC0 tiles; it had never been copied across, so the style could only ever have requested files that were not there
- Colony's seafarers layouts render their sea: half a Seafarers board was flat blue against illustrated land. Realistic now covers five of the seven layouts completely, leaving gold (2 hexes) and the deliberately face-down fog
- Colony advertised a `kenney` style and served the artistic set under that name. There is no colony-kenney artwork anywhere; the style is now called what it is
- Endless Skies asked for every one of its tiles under `img/tiles/`, a path that exists in `moddable-hexmaps` and not here, so all 91 hexes were broken image requests
- A requested tile style is clamped to one the generator actually offers. It survives a game switch, arrives by URL and arrives by postMessage, and `getImages()` answered an unknown style with its first folder, rendering one game's artwork under another game's label
- Tile artwork is now guarded: every style a generator advertises must resolve to files on disk, every per-hex `imagePath` must exist, and `tiles/tile-index.json` must cover every set and be mirrored by the published API copy. The three realistic sets and twilight are indexed, so the gallery and the generators finally agree on what exists
- Two bishops with two free squares of the same colour left a player stranded in placement chess: `leavesRestPlaceable` counted admissible squares without noticing that a distinct-colour type needs distinct colours. The phase never ended and the game carried on as ordinary chess with a piece still in hand. One random placement in thirty hit it
- The playability gate is reproducible. Every variant drew from one shared stream, so its result depended on how many numbers the variants before it had consumed, and the game's own generator was seeded from the clock. Each variant now has its own stream and its own game seed, and four variants assert that two runs play the same game

#### 2026-09-02
- Hex tile styles now reach the renderer. `getImages(style)` was defined on every generator and called by nothing, so artistic, kenney and realistic all fell back to the flat colour fill that classic already gave. Twilight was the inverse, assigning `imagePath` regardless of style so it could never render flat
- `hexImageOpts()` resolves both artwork sources for the embed and interactive paths, and treats classic as the style that suppresses artwork however a generator assigns it
- Tile style select is populated from `gameConfig.styles` instead of fixed markup, which offered every game the same three options and left one unreachable
- `generate()`'s fourth argument is the layout, not an RNG; both call sites passed a freshly built RNG, so the layout parameter was parsed and discarded
- Dropped the realistic style from nukes, talisman and colony: no tile set exists for it. Colony's absent sea, gold and fog tiles now fall back to the colour fill rather than requesting missing files

#### 2026-09-01
- Piece-file resolution ratcheted: a manifest naming a file whose case does not match disk fails outright (it renders on macOS and silently drops artwork on Linux), while the 32 entries naming files absent everywhere are a shrink-only baseline
- Dobutsu Shogi and two mahjong boards were blank cards in the gallery, board and all: their artwork is an editor export carrying `sodipodi:` and `osb:` attributes whose namespace declarations live on the source file's own root, which is discarded when the piece is inlined as a `<symbol>`. The prefix was then undeclared and the browser refused the whole document
- Editor namespace attributes are stripped when embedding, and a test parses all 334 gallery SVGs, because a malformed SVG is still a file of the right name and size and only a parser can tell
- The board gallery had no freshness gate at all, so it drifted silently: it served 180 of 334 boards, kept the superseded Dai Shogi position and inverted seat artwork, and drew Dobutsu with 4 of its 8 pieces from the wrong piece set in a 1.1MB file
- `build-board-index.mjs --check` added and gated in CI, so the gallery can no longer disagree with the snapshots it is built from
- 153 orphaned `moddable-chess--*` gallery SVGs deleted, left from the chess hub rename and referenced by nothing; the published board count was counting them, reporting 487 boards against 334 real ones
- Six separate walks over a FEN rank collapsed onto one, `readPosition` in `packages/core`: the grid topology, three parsers inside the renderer, the play serialiser and the Create page. Three of the six carried their own tokeniser, which is how they drifted far enough for one to read the wrong seat
- `check-duplication.mjs` gains two checks written by shape rather than by name, so a seventh rank tokeniser or a second place deriving a seat from symbol case is caught without anyone predicting it first
- Proven behaviour-preserving: all 334 board snapshots byte-identical across the refactor
- A fourth position parser, `parseSfenToPosition`, reached only by setups containing a bracket, called an uppercase symbol gote. Uppercase is sente, and every other path maps it to the seat-0 artwork, so the six large shogi boards drew each camp in the other's pieces while every single-character board was correct
- `check-duplication.mjs` is a blocklist of nine specific past consolidations, not a duplicate detector: it cannot see a new duplicate of anything not already named in it, which is how four position parsers accumulated
- Three separate writers serialised a board position and each wrote multi-character piece symbols raw, so Dai Shogi's `PW` read back as a pawn and a silver and `GB` as a gold and a bishop: every row served to the play page was twice too long and the pieces shown were never on the board
- `topology-grid.serializePosition`, `play/src/fen.js` and `play/src/serialise.js` now all bracket a symbol longer than one character; the reader, `parseRankRuns`, had handled brackets all along
- The Create page tokenised a setup one character at a time, so importing any variant with multi-character codes lost the board entirely
- Dai Shogi playable, taking shogi to 13 and the corpus to 204
- `api/stats.json` carries a datestamp and `build-discovery.mjs --check` compares byte for byte, so the file went stale at midnight on its own and any push on a later day than the last regeneration turned CI red with no commit behind it
- The date is carried forward when every other figure matches, and moves when a figure moves, so it keeps meaning when the numbers were measured rather than when the script last ran

#### 2026-08-31
- `kingLandsBehindCapture` (#161): a Thai king still flies to reach a capture but comes to rest on the square immediately beyond it, which needed a condition on the landing loop rather than turning flying kings off
- diagonal draughts was a stale unplayable entry, not a gap: its anti-diagonal setup was already declared and correct, now asserted in a test
- Draughts 13 to 15 playable, 201 to 203 across the corpus
- CI pairs the moddable-rules branch with the branch being built (#164), so a rules push can no longer turn engine main red on its own
- Four rebuilt plugin workspaces added to the lockfile: npm ci had aborted every CI run on both branches since 2026-08-29, before any job reached its own logic
- board-corpus honours MODDABLE_RULES_DIR, and the puzzle normalisation step is told where the corpus is; neither gate had ever executed on a runner
- `dropZone` (#158): a captured piece re-enters only within its owner's declared ranks, which is xiang-fu's drop rule
- Wrap seams on the grid topology (#159): klein-bottle and mobius-strip chess join the wrapped edge with a twist
- romanchenkos-chess needed no engine change: voids were already honoured, its setup FEN was misaligned with them
- Board snapshots recaptured for romanchenkos-chess and ultima after their corrected setups
- Chess 135 to 138 playable, 198 to 201 across the corpus

#### 2026-08-29
- Unsupported coverage gate (#109): every unplayable variant now says why, CI ratchet at zero silent variants
- `_family` key for shared unsupported reasons (write the common part once, not per variant)
- Rule registry gap measurement (#88): 4 of 23 declared rule ids have factories, 19 do not; shrink-only ratchet
- `win.threshold` rule: three-check variants migrated to shared registry, three JS modules replaced by one frontmatter value
- Fixed: checkCount never initialised (three-check variants never worked), composeRules returned stale state, AI never saw composed win conditions
- 4 family landing pages: hex, mancala, morris, landlords-game (all 10 families now have pages)
- 4 family doc pages with embed, variants, mechanics, and SDK sections
- Homepage: 10 family chips, hero lede lists all families, OG/meta descriptions auto-patched by build-discovery
- build-discovery.mjs: OG/meta descriptions now data-driven (was manual), family chip counts driven from playability manifest
- All 19 doc page sidebars updated to list all 10 playable families
- 43 unplayable variants declared across 17 families in moddable-rules (silent gap is zero)
- Version 1.0.26, 180 suites, 6390 passing

#### 2026-08-27
- Fixed five gameplay bugs: Morris unplayable past move 18 (falsy-zero + fixed interaction model), mill removal auto-picked without asking, Kalah bonus turn never fired (continuesTurn implemented but uncalled), Landlords invisible (CSS nowrap hid long turns, history never scrolled, no wealth display)
- Hex 2x performance: single flood fill per ply (only the player who moved), cached adjacency lookups, one-pass getLegalMoves
- Hex bridge rollout policy (#148): teaches MCTS playouts to defend bridges (MoHex pattern), 74k to 151k simulated moves
- Hex and Landlords seat objectives (#149): describeSeat hook shows each player's goal and holdings
- Djambi four-player readability: move log groups by seat count, algebraic notation gated to two-player chess only
- Test-count reporter guard: opt-in publishing via MODDABLE_PUBLISH_TEST_COUNTS env var (partial tiers can no longer overwrite the project's figure)
- Rewrote e2e every-family-clickable test: uses move log as witness, finds targets by what appeared since rest
- Seeded playability-standard and go-playout-policy tests (four unseeded statistical tests in one day)
- Declared 11 unsupported chess variants with measured failure modes in moddable-rules
- 176 suites, 6363 passing, 67 Playwright e2e tests

#### 2026-08-20
- Create page #118 steps 1–4: Tier A rule keys (15 new config keys across draughts/reversi/shogi/chess), piece-set filtering, metadata block (title/slug/win/special), YAML import with round-trip
- Corpus round-trip test: 179 tests covering all 176 playable variants from moddable-rules
- Extracted `serialize-frontmatter.js` as shared browser-safe YAML serializer; deleted hand-rolled export code
- Fixed YAML export silently corrupting arrays (topology.voids, render.zones)
- Fixed family detection in import for variants without explicit plugins block (uses meta.parent fallback)

#### 2026-08-19
- Fixed fairy-piece case mismatch: renamed wdE→wDE, bdE→bDE, wdH→wDH, bdH→bDH in mce-shogi-fairy (resolved recurring sync:boards collision with moddable-rules)
- Removed `dist/` prefix from all rules.moddable.games links in topology/family HTML pages
- Closed #133: removed all Tier 1 game-knowledge hardcodings from non-plugin packages (FEN4 owners, Go alphabet, shogi branching in fen.js, chess references in variant-flags.js, landlords naming in produce-layout)
- Added `no-game-knowledge.test.js` purity gate: scans 124 non-plugin source files for game-family name references
- Closed #129: kirin + dobutsu artwork resolved; djambi tracked separately on #131
- Closed #58: hex already plays (chess plugin has hexPawnConfig + hex-knight)
- Updated #62 with current provider playability state
- README and CLAUDE.md updated to reflect actual package structure (topologies/, plugins/ subdirectories; deleted stub plugins removed from docs)

#### 2026-08-17
- Consolidation sprint (#128): collapsed 3 resolver copies into resolveFromFetch, unified recolour into recolourSvgText, routed RPG getField through packages/rpg/src/card-data.js, eliminated bare returns in visual-loop, fixed FEN4/coord setups
- Fixed gallery-index.json cache-busting: all 3 loaders (play-shared, gallery, create) now use versioned fetch URLs
- Closed #129: all 6 shogi variants now resolve artwork via `pieces.set` + `fenMap` in moddable-rules; kirin=wKI, dobutsu=wikimedia-dobutsu
- Rewrote visual-loop and start-position-canon tests to respect per-variant piece set overrides (was hardcoding hub set)
- Added `validatePieceVocabulary()` to render-engine — throws on vocabulary/set mismatches at resolve time
- #130 tranche A: fixed produceHexLegacy 0x0 viewBox, added cx/cy to track point polygons, deleted 529 lines of dead parameterised renderers, lifted backgammon constants to render.*
- Fixed FEN4 regression: boardToSetup now receives players arg so 4-player positions serialise with owner prefixes; 532/533 visual-loop tests pass (djambi only failure)

#### 2026-08-16
- Fixed: play page board invisible on iOS Safari (SVG collapsed to 0 height without explicit width attribute; embeds worked because their CSS set width:100%)
- Added 6 topology landing pages (/topologies/grid, hex, track, pit, graph, tableau) with showcase examples and embedded play surfaces
- Added 6 family landing pages (/families/chess, draughts, go, shogi, xiangqi, reversi) with variant showcases and dynamic stats
- Homepage topology cards and family chips now link to their landing pages
- Each showcase example links to the corresponding rules page on rules.moddable.games
- Discovery pipeline generates sitemap entries and per-family variant/frontmatter-only stats
- Shared families.css and families.js for consistent layout across all landing pages

#### 2026-08-15
- Create page Phase 2: named drafts (localStorage), per-family rules panel, intersection grids, template loading, SVG/PNG export with inlined pieces, "Players & sides" with per-player advancement directions
- Fixed: four-player-shogi now fully playable (shogi plugin was two-player throughout: hands, checkWin, isInCheck, promotion, drops all generalised for N players)
- Shogi plugin: per-player directional rotation via advancement vectors (red/blue advance laterally on cross-boards)
- Fixed: move animation on rotated pieces (animate the rotation group, not the child image)
- Fixed: FEN parser disagreement on boards wider than 9 files (unified multi-digit empty-count parsing across all four readers)
- Fixed: rules content caching (no-cache revalidation on all moddable-rules fetches)
- Fixed: create page "Try in Play" crash (engine.pieces.map not a function)
- AI evaluator: fixed oppHand crash for >2 player games
- "Edit in Create" link on play page for any grid variant
- Honest piece-set list (marks 45 sets whose naming convention the editor cannot yet map)
- Version 1.0.18

#### 2026-08-14
- Shogi 6 to 13: sho, yari, tori, cannon, hasami, chu (12x12, 21 types), four-player declared playable
- Go 9 to 10: renju with forbidden-move filter (double-three, double-four, overline)
- piece-behaviour: lame leapers (orthogonal/half blocking), hopper moveSlide option
- Shogi plugin refactored to consume fromConfig; gains rule hooks (moveFilter, afterMove, winCondition), custodian capture, royal-less variants
- Xiangqi plugin refactored to consume fromConfig; unmapped-symbol throws added
- Chess en passant crash fixed for 4-player (seats 2/3); multiplayer opponent guards
- Create page: WYSIWYG board editor with piece definition, live move preview, Try in Play, two-sidebar layout, hover feedback, 15 contract tests
- Synochess: lame leapers declared correctly (approximation notes retired)
- Issues closed: #59 (N-player framework), #110 (Create page Phase 1)
- Issue opened: #115 (Create page Phase 2)
- Total: 177 playable variants across 6 families

#### 2026-08-10
- Issue triage: closed 17 issues (47, 48, 51, 54, 56, 60, 64, 66, 72, 73, 74, 76, 77, 80, 94, 96, 104)
- build-discovery.mjs: patches all homepage stats from data (test count, topology cards, family chips, hero lede, docs coverage)
- Fixed: absorption chess typeForAbilities returned queen for all compound types; now correctly maps archbishop/chancellor/amazon
- Fixed: game-play.js fenMap and getVariantPieceKeys read from resolved frontmatter instead of JS registry
- Compound piece definitions (archbishop, chancellor, amazon) added to absorption.md frontmatter in moddable-rules

#### 2026-08-09
- Added build-discovery.mjs: generates api/stats.json, api/index.json, mcp.json, llms.txt, sitemap.xml from data
- CI gate enforces discovery surface freshness (--check mode)
- Fixed stale counts: puzzles 1,557→1,876, tiles 7→8, puzzle meta synced
- Sitemap now auto-generated from docs/ and playable families
- Agent discovery: added server-card.json, api-catalog (RFC 9727), auth.md, link rel tags
- Fixed AI difficulty ladder: medium/hard no longer share depth (now 5/7)
- Fixed large board viewport overflow (max-width constraint)
- Removed stale docs/effects.md
- Closed 11 issues (#65, #70, #71, #83, #87, #90, #91, #95, #103, #105, #106)
- Updated global CLAUDE.md: branch sync automatic at session start/end

#### 2026-08-06
- CI pipeline fully green for the first time (PR #92 merged): unit-tests (3021), playability-standard, Playwright e2e (50 tests)
- Fixed: opening books inert since conformance migration (PR #97). Parser now strips quote chars from YAML keys; variantOpeningBook reads from definition object (browser-safe), not resolveFromDisk (Node-only)
- Fixed: jest/@jest/globals removed by knip cleanup restored to root devDependencies
- Fixed: Playwright CI serves engine + rules as siblings so RULES_BASE resolves correctly
- Fixed: AI NPS floor lowered to 150 for CI (catches catastrophic regressions, survives runner variance)
- Fixed: sittuyin piece set filtering regression (placementPieces read from resolved frontmatter)
- moddable-rules dev merged to main (22 commits: playable:true, engine plugin blocks)

#### 2026-08-05
- Split chess variant files: every variant now in its own kebab-case file (53 files, no multi-variant bundles)
- Deleted standard.js (key-only no-op, now frontmatter-only like all other data-only variants)
- Corrected conformance: chess is 99/100 (only breakthrough carries data), not 95/100. Total: 129/130 frontmatter-only
- Fixed 5 test suites that were silently providing zero coverage (play-kit, simulator-helper, render-helper, go-variants, go-playout-policy) by adding the missing setup-rules-reader import
- Removed UNSUPPORTED doc objects from draughts test (documentation lives in moddable-rules frontmatter)
- Documentation overhaul (#91): corrected rules claim, family/variant counts, homepage stats, SPEC status header. Families section now distinguishes playable (5) from plugin-only (8)

#### 2026-07-27
- Family-agnostic play kit in `packages/play`: interaction models (move, place, chain, drop), generic `game:*` embed protocol with per-family aliases, family-scoped variant registry with `extends` inheritance, and a headless SDK covering every family
- Game controller now drives interaction through the models rather than assuming from/to moves, and gained `performAction` (pass, resign), `handleHandClick`, and chain anchoring for multi-jump turns
- Go brought to playable parity: 9 hub variants registered, territory and area scoring with dead-stone marking, positional superko, capture annotation, MCTS opponent
- Draughts brought to playable parity: 13 hub variants registered, capture-priority and king-preference rules, `loseOnSinglePiece`, hooks on the plugin
- Fixed the AI simulator scoring every terminal position for player 0 when winners are named by colour rather than by index
- Added `docs/go.html` and `docs/draughts.html`
- Chess play parity: hand/drop UI, 7 board themes, 5 piece colour presets, SAN notation, multi-move indicator (closes #40)
- Hex SDK: FOV computation, BFS pathfinding, exportGameData, editHex, PNG export, terrain editor (closes #41)
- 26 new tests (hex-fov, hex-pathfind, hex SDK extensions)
- Hex docs updated with FOV, pathfinding, and new embed commands
- Chess docs updated with setTheme command

#### 2026-07-26
- Universal game factory: `createGameForFamily()` in `packages/play` — single import for all 13 families with uniform interface (getLegalMoves, applyMove, checkWin, getState, loadState)
- Added `./play` to package.json exports map
- Closed issue #42: unblocks 5 moddable-tools play commands

#### 2026-07-25
- Added static API page (`/api/`) with JSON endpoint documentation
- Added llms.txt and .well-known/mcp.json for AI agent discoverability
- New packages: `rpg` (entity search, oracle rolls, card data) and `hex-generators` (map generation)
- Added `calculateOdds()` to component-dice for probability calculations
- SDK-style exports map in package.json for programmatic consumers
- API link added to site-wide navigation and footer across all pages

#### 2026-07-22
- Added `--sync` mode to export-boards.mjs for incremental diagram export (hash-based staleness detection)
- RPG character sheet renderer: Create, Blank, and Random modes with sidebar editing and import/export
- Headless character sheet SVG generation via export-chargen.mjs
- Closed issues #16 (cross-repo sync) and #33 (RPG manifest v2)

#### 2026-07-21
- Implemented topology-tableau: card/dice/domino table layouts as a proper topology (issue #25)
- 40 component game variants now render through the standard pipeline (no bespoke renderers)
- Deal specs moved from hardcoded engine source to frontmatter in moddable-rules
- Deleted renderers.js, render-from-resolved.js, layout.js, games:{} objects from all 6 deck files
- Play page routes component games through frontmatter (same path as board games)
- 40 self-contained SVGs added to boards gallery with embedded piece artwork
- Snapshot pipeline expanded to cover content/games/ directory structure
- 1367 tests across 104 suites, 332 snapshots byte-identical
- Closed issue #25

#### 2026-07-20
- Board gallery sync: 284 → 293 boards (10 new chess topology variants: circular, byzantine, cylindrical, spherical, mobius, klein-bottle, toroidal, toroidal-byzantine, raumschach, rollerball)
- Added Starforged RPG with 12 oracle categories
- RPG provider fully abstracted to manifest-driven architecture (issue #29): engine reads rpg-manifest.json from moddable-rules, no game knowledge in engine code
- New modules: rpg-manifest-loader.js, rpg-card-renderer.js, rpg-link-resolver.js
- Wrote topology-tableau + deal spec unified plan (issue #25, merging former #8)
- Closed issues #1, #8, #29

#### 2026-07-15
- Production readiness: dev/main branch strategy, CNAME (engine.moddable.games)
- Added version system (version.txt + bump.sh) with cache-busting on all CSS/JS refs
- Added OG images and full meta tags (og: + twitter:card) for all 13 pages
- Added sitemap.xml, robots.txt, favicon.svg, .nojekyll
- Blueprint-aesthetic OG image generator (scripts/gen-og.py) matching moddable-rules style

#### 2026-07-08
- RPG provider: DOM-based search + card table for D&D 5e and Ironsworn
- Colour-coded categories, universal cross-category search, rules.moddable.games links
- Removed Hyper Imperium (now a Twilight variant); Econopoly uses Landlord's 1932 board
- Created moddable-rules#167 for anchor-based deep linking

#### 2026-07-07
- Fixed Y game board — renders as centred equilateral triangle (was skewed parallelogram)
- Added Hex size variants: 9x9, 13x13, 14x14, 19x19 alongside standard 11x11
- Added Y size variants: side-9 (small), side-12 (standard), side-15 (large)
- Hex/Y boards get shaped frames (outer hex-edge border) instead of square backgrounds
- Added Korean station names to Nyout board hover (all 29 nodes from reference SVG)
- Generic `nodeNames` support in hover system for any node-based game
- Asalto/Royal Garrison fortress rendering fixes (ear nodes, hull stroke cleanup)

#### 2026-07-04
- Built Landlord's Game board renderer — all 3 editions (1904, 1906, 1932) from JSON data
- 1932: type-driven stripe bands, 16-point star, inner track boxes with hover
- 1906: L-shaped Natural Opportunity corners with doorway connectors, split diagonal corners
- 1904: oversized medallion circles (SVG overflow visible), 4-quadrant inner track
- Added inner track data and hover info for all editions (multi-track notation groundwork)

#### 2026-07-03
- Transcribed all 3 Landlord's Game boards to structured JSON (1904, 1906, 1932)
- Added board data loading infrastructure to board studio

#### 2026-06-30
- Refactored plugin-chess to be fully topology-agnostic (board via getCell/setCell, pawn via topology.step + pawnConfig)
- Added topology.step(from, direction) to grid and hex — universal single-step advancement
- Added getAllCells()/getCellCount() to grid topology (matching hex contract)
- Proved Glinski hexagonal chess: full game on hex topology (init, moves, check, checkmate)
- Refactored all 8 rule implementations to be topology-agnostic (support arrays + objects)
- Wired plugin-chess to use composed rules via game factory (opt-in, backwards-compatible)
- wrapPluginWithRules replaces plugin hooks with composed versions (init, getLegalMoves, applyMove, checkWin)
- Implemented rule registry: rules as first-class resource type with composition engine
- Per-hook composition strategies: AND (validate), CHAIN (apply), PIPELINE (filter), UNION (moves)
- Dependency resolution via topological sort with cycle detection
- 8 parametric chess rules: attack-detection, capture-replacement, castling, check, checkmate, draw-50-move, en-passant, promotion
- Composable piece definitions: rider(), leaper(), compose(), divergent(), fromConfig()
- Rewrote plugin-chess: topology-agnostic via piece-behaviour, parametric config for all assumptions
- Chess960-safe castling (dynamically scans rook positions from board state)
- 11 variant proof tests (no-castling, custom promotion, 10x8, fairy pieces, wrap/toroidal, etc.)
- Game factory gains rule resolution (backwards-compatible, opt-in)
- Audited all 76 MCE variants to verify rule parametricity
- Implemented complete plugin library: 7 game families (go, hex, mancala, morris, backgammon, big2, chess)
- Created component layer: deck (standard-52) and dice consumed via registry like topologies
- Created theming layer: board-theme (3 builtins), piece-theme (resolver, recolour, composition)
- Added traversal algorithms to core (floodFill, getGroup, hasPath, findPatterns)
- Added position notation to grid/hex/graph topologies (serialize/parse with any vocabulary)
- Added unified direction API: topology.rays(from, 'orthogonal') works on both grid and hex
- Proved cross-topology: same movement functions work on grid AND hex without code changes
- Plugin vocabulary system: each plugin declares piece type ↔ symbol mapping
- Component registry in game factory: components provided via request() like topologies
- Every plugin proven with unit tests, vertical proof, and complete-game proof
- Implemented @moddable/game: factory, topology registry, definition wiring
- Eliminated all hidden knowledge: DEFAULT_FAMILY_MAP, hardcoded topology imports, shape dispatch
- Enriched all 154 moddable-rules variants with engine: blocks
- Separated topology geometry from visual style (cellType + defaults + theme resolver pattern)

#### 2026-06-29
- Implemented @moddable/topology-graph: arbitrary node-edge structures (morris proof)
- Implemented @moddable/schema: full pipeline (parse, validate, produce, load, infer, enrich)
- Proved all 7 games playable from schema-driven definitions
- Made schema fully topology-agnostic (topologies self-describe via exported schema objects)
- Updated README to reflect actual project state

#### 2026-06-28
- Implemented render layer with topology-provided layouts
- Made piece-behaviour fully topology-agnostic

#### 2026-06-27
- Implemented topology-track and topology-pit
- Implemented topology-hex (axial coordinates)
- Implemented topology-grid and piece-behaviour
- Added continueTurn to move pipeline

#### 2026-06-26
- Implemented @moddable/core — 9 modules + 7 proof game tests
- Rewrote Phase 2 PRD with 7 proof games

#### 2026-06-25
- Added SPEC.md — architecture spec with philosophy and decisions log
- Initial repo setup
