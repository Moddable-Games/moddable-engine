import { registerHexcrawl } from './hexcrawl-game.js'

// Mausritter's hexcrawl (engine#237). Its procedure, tables, terrain and
// licence credit are the Mausritter hub's, declared in its rpg-manifest.json
// (generators.hexcrawl) and read from the rules site when the first map is
// made (engine#255).
registerHexcrawl('mausritter', {
  label: 'Mausritter hexcrawl',
  description: "A 5×5 hexcrawl of one-mile hexes: terrain, landmarks and mouse settlements rolled on Mausritter's own tables.",
  size: 5,
  sizeLabel: '5×5 one-mile hexes',
})
