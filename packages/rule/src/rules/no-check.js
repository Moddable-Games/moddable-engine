// A move may not give check. Racing Kings forbids it outright; Checkless
// Chess allows the one check that mates. Whether a move checks, and whether
// it mates, are the game's to say:
//
//   givesCheck(move, state, ctx)  whether the move leaves an opponent in check
//   mates(move, state, ctx)       whether it leaves that opponent no reply
//   unlessMates                   a check that mates may still be played
//
// The game answers `mates` from its own moves, not through this rule: a reply
// that gives check still escapes a check.
export function createNoCheckRule(config = {}) {
  const givesCheck = config.givesCheck
  const mates = config.mates

  return {
    id: 'no-check',
    description: 'A move may not give check; optionally, unless it mates.',
    category: 'constraint',
    requires: [],
    topologyNeeds: [],
    gameSupplies: ['givesCheck', 'mates'],
    configSchema: {
      givesCheck: { type: 'function', default: null },
      mates: { type: 'function', default: null },
      unlessMates: { type: 'boolean', default: false },
    },

    hooks: {
      moveFilter(moves, state, ctx) {
        return moves.filter(move => {
          if (!givesCheck(move, state, ctx)) return true
          return Boolean(config.unlessMates) && mates(move, state, ctx)
        })
      },
    },
  }
}
