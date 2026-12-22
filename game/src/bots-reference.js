// BotArena reference bots + the bot interface every bot implements.
//
// BOT INTERFACE — a bot is a plain object (or module) with:
//   { id: 'my-bot', name: 'My Bot', bid(state) { return 14; } }
// bid(state) receives ONLY the visible state and returns one hidden integer
// bid, or null / 'pass' to pass. Visible state:
//   state.order        { size, ceiling, cost }   cost = 3 * size
//   state.capacityLeft your remaining capacity units this leg (starts 24)
//   state.ordersLeft   orders remaining this leg, including this one (30..1)
//   state.orderIndex   0..29        state.leg   1 or 2 (seats swap in leg 2)
//   state.seat         'A' or 'B'   state.hasSeatPriority  seat A wins ties
//   state.score        your running total   state.seed / state.botId
// A bid counts only if it is an integer, > cost, <= ceiling, and your
// capacity covers the order size. Lowest valid bid wins; the winner spends
// capacity and earns bid - cost. Every bot below is deterministic: same
// seed + same bots = byte-identical duel log.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;

  function canBid(state) {
    return state.capacityLeft >= state.order.size && state.order.ceiling > state.order.cost;
  }
  function clampBid(state, bid) {
    if (bid <= state.order.cost) bid = state.order.cost + 1;
    if (bid > state.order.ceiling) return null;
    return bid;
  }

  // Sprint — volume hunter: bids cost+1 on everything it can carry.
  // Wins almost every order it contests, earns the minimum +1 each time,
  // and burns its 24 capacity long before order 30.
  function createSprintBot() {
    return {
      id: 'sprint', name: 'Sprint', tagline: 'volume: cost+1 on everything',
      bid: function bidSprint(state) {
        if (!canBid(state)) return null;
        return clampBid(state, state.order.cost + 1);
      }
    };
  }

  // Marge — margin keeper: only plays when the ceiling leaves real margin,
  // and asks for most of it. Loses to cheap bids, profits when she wins.
  function createMargeBot() {
    return {
      id: 'marge', name: 'Marge', tagline: 'margin: passes thin orders',
      bid: function bidMarge(state) {
        if (!canBid(state)) return null;
        var headroom = state.order.ceiling - state.order.cost;
        if (headroom < 5) return null; // not worth the capacity
        return clampBid(state, state.order.cost + Math.ceil(headroom * 0.55));
      }
    };
  }

  // Taktik v1 — the old fixed-markup version, kept for version comparison.
  function createTaktikV1Bot() {
    return {
      id: 'taktik-v1', name: 'Taktik v1', tagline: 'fixed markup: cost+3',
      bid: function bidTaktikV1(state) {
        if (!canBid(state)) return null;
        return clampBid(state, state.order.cost + 3);
      }
    };
  }

  // Taktik v2 — adaptive: prices capacity against orders left. Early, with
  // capacity scarce relative to 30 orders, it demands margin per unit; late,
  // unspent capacity is worthless, so it bids down to cost+1 to convert it.
  function createTaktikV2Bot() {
    return {
      id: 'taktik-v2', name: 'Taktik v2', tagline: 'adaptive: capacity vs orders left',
      bid: function bidTaktikV2(state) {
        if (!canBid(state)) return null;
        var size = state.order.size;
        var headroom = state.order.ceiling - state.order.cost;
        var capacityPerOrder = state.capacityLeft / state.ordersLeft;
        // Reserve price per capacity unit rises when capacity is scarce.
        var reservePerUnit = capacityPerOrder < 0.8 ? 2.2 : capacityPerOrder < 1.6 ? 1.2 : 0.4;
        if (state.ordersLeft <= 4) reservePerUnit = 0.2; // spend it or lose it
        var wantedProfit = Math.max(1, Math.round(size * reservePerUnit));
        if (headroom < wantedProfit) return null; // ceiling too low for this capacity
        // Bid low enough to win, not as high as the ceiling allows:
        // shade toward cost when capacity is plentiful or time is short.
        var shade = capacityPerOrder >= 1.6 || state.ordersLeft <= 6 ? 1 : 2;
        return clampBid(state, state.order.cost + Math.min(wantedProfit + shade, headroom));
      }
    };
  }

  // Zufall-fix — seeded pseudo-random: same seed, same "random" bids.
  // Its stream is derived from seed+bot+leg+order, never from Math.random.
  function createZufallBot() {
    return {
      id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random bids',
      bid: function bidZufall(state) {
        if (!canBid(state)) return null;
        var rng = engine.seededRandom(state.seed, 'zufall:' + state.leg + ':' + state.orderIndex);
        var roll = rng();
        if (roll < 0.18) return null; // passes about one order in five
        var span = state.order.ceiling - state.order.cost; // >= 1 here
        return state.order.cost + 1 + Math.floor(rng() * span);
      }
    };
  }

  // Sparsam — capacity miser: small orders only, fat margin only, cheap bid.
  function createSparsamBot() {
    return {
      id: 'sparsam', name: 'Sparsam', tagline: 'small orders, fat margin only',
      bid: function bidSparsam(state) {
        if (!canBid(state)) return null;
        if (state.order.size > 3) return null;
        if (state.order.ceiling - state.order.cost < 6) return null;
        return clampBid(state, state.order.cost + 2);
      }
    };
  }

  var BOT_FACTORIES = [
    createSprintBot, createMargeBot, createTaktikV2Bot,
    createTaktikV1Bot, createZufallBot, createSparsamBot
  ];

  function allReferenceBots() {
    return BOT_FACTORIES.map(function (make) { return make(); });
  }
  function botById(id) {
    var bots = allReferenceBots();
    for (var i = 0; i < bots.length; i++) if (bots[i].id === id) return bots[i];
    return null;
  }
  // Wrap a user-written bid function (Developer page) as a bot.
  function botFromBidFunction(id, name, bidFn) {
    return { id: id, name: name, tagline: 'custom bot', bid: bidFn };
  }

  global.BotArenaBots = {
    BOT_FACTORIES: BOT_FACTORIES,
    allReferenceBots: allReferenceBots,
    botById: botById,
    botFromBidFunction: botFromBidFunction,
    createSprintBot: createSprintBot,
    createMargeBot: createMargeBot,
    createTaktikV1Bot: createTaktikV1Bot,
    createTaktikV2Bot: createTaktikV2Bot,
    createZufallBot: createZufallBot,
    createSparsamBot: createSparsamBot
  };
})(typeof window !== 'undefined' ? window : globalThis);
