import { war } from './war.js'
import { climbing } from './climbing.js'
import { trickTaking } from './trick-taking.js'
import { shedding } from './shedding.js'
import { dominoes } from './dominoes.js'
import { scorecard } from './scorecard.js'
import { pressYourLuck } from './press-your-luck.js'
import { trains } from './trains.js'
import { branching } from './branching.js'
import { patience } from './patience.js'
import { laying } from './laying.js'
import { knocking } from './knocking.js'
import { partnershipMelds } from './partnership-melds.js'
import { loneDeclarer } from './lone-declarer.js'
import { calledPartner } from './called-partner.js'
import { pegging } from './pegging.js'
import { bluffing } from './bluffing.js'
import { rollingRounds } from './rolling-rounds.js'
import { house } from './house.js'
import { shooting } from './shooting.js'
import { holdem } from './holdem.js'
import { fishing } from './fishing.js'
import { building } from './building.js'
import { tableaus } from './tableaus.js'
import { wall } from './wall.js'
import { bouts } from './bouts.js'
import { trumpPoints } from './trump-points.js'
import { taker } from './taker.js'
import { calling } from './calling.js'

// The shapes of game the tableau plugin knows, by the name a game's
// frontmatter gives as `game:`.
export const MECHANICS = {
  war,
  climbing,
  'trick-taking': trickTaking,
  shedding,
  dominoes,
  scorecard,
  'press-your-luck': pressYourLuck,
  trains,
  branching,
  patience,
  laying,
  knocking,
  'partnership-melds': partnershipMelds,
  'lone-declarer': loneDeclarer,
  'called-partner': calledPartner,
  pegging,
  bluffing,
  'rolling-rounds': rollingRounds,
  house,
  shooting,
  holdem,
  fishing,
  building,
  tableaus,
  wall,
  bouts,
  'trump-points': trumpPoints,
  taker,
  calling,
}
