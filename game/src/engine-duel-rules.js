// BotArena duel engine — the sealed-bid rules, exactly as briefed.
// 30 delivery orders, played twice with seats swapped (60 sealed bids per bot).
// Each order needs 1-5 capacity units, ceiling 8-28 pts, cost 3 pts/unit.
// Each bot starts each leg with 24 capacity. Lowest valid bid wins the order;
// equal bids go to seat A (fixed seat priority, shown in the UI).
// Winner spends capacity and earns bid - cost. Higher total score wins.
(function (global) {
  'use strict';

  var RULES = {
    ordersPerLeg: 30,
    legs: 2,
    startCapacity: 24,
    costPerUnit: 3,
    minOrderSize: 1,
    maxOrderSize: 5,
    minCeiling: 8,
    maxCeiling: 28,
    seatPriority: 'A' // fixed: seat A wins tied bids, in both legs
  };

  // --- deterministic randomness: seed string -> uint32 -> mulberry32 stream
  function hashStringToUint32(text) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seedUint32) {
    var a = seedUint32 >>> 0;
    return function nextRandom() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededRandom(seed, streamName) {
    return mulberry32(hashStringToUint32(String(seed) + '::' + streamName));
  }

  // The 30 orders of a duel depend only on the seed — never on the bots.
  function generateOrders(seed) {
    var rng = seededRandom(seed, 'orders');
    var orders = [];
    for (var i = 0; i < RULES.ordersPerLeg; i++) {
      var size = RULES.minOrderSize + Math.floor(rng() * (RULES.maxOrderSize - RULES.minOrderSize + 1));
      var ceiling = RULES.minCeiling + Math.floor(rng() * (RULES.maxCeiling - RULES.minCeiling + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: size * RULES.costPerUnit });
    }
    return orders;
  }

  // A bid is valid only if: integer, > cost, <= ceiling, capacity covers size.
  // Anything else (null, 'pass', undefined) is a pass. Returns {valid, reason}.
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined || bid === 'pass') {
      return { valid: false, pass: true, reason: 'pass' };
    }
    if (typeof bid !== 'number' || !Number.isInteger(bid)) {
      return { valid: false, pass: false, reason: 'not an integer bid' };
    }
    if (capacityLeft < order.size) {
      return { valid: false, pass: false, reason: 'capacity ' + capacityLeft + ' < order size ' + order.size };
    }
    if (bid <= order.cost) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' not above cost ' + order.cost };
    }
    if (bid > order.ceiling) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' above ceiling ' + order.ceiling };
    }
    return { valid: true, pass: false, reason: 'valid' };
  }

  // Resolve one sealed order. bids = {A, B} raw returns from the two bots.
  function resolveOrder(order, bids, capacity) {
    var checkA = validateBid(bids.A, order, capacity.A);
    var checkB = validateBid(bids.B, order, capacity.B);
    var winnerSeat = null;
    var why = '';
    if (checkA.valid && checkB.valid) {
      if (bids.A < bids.B) { winnerSeat = 'A'; why = 'lowest valid bid wins'; }
      else if (bids.B < bids.A) { winnerSeat = 'B'; why = 'lowest valid bid wins'; }
      else { winnerSeat = RULES.seatPriority; why = 'tied bids — seat ' + RULES.seatPriority + ' has fixed priority'; }
    } else if (checkA.valid) {
      winnerSeat = 'A'; why = 'only valid bid';
    } else if (checkB.valid) {
      winnerSeat = 'B'; why = 'only valid bid';
    } else {
      why = 'no valid bid — order goes to nobody';
    }
    var profit = winnerSeat ? bids[winnerSeat] - order.cost : 0;
    return { winnerSeat: winnerSeat, profit: profit, why: why, checkA: checkA, checkB: checkB };
  }

  // What a bot is allowed to see. Hidden: the opponent's bid and capacity.
  function visibleStateForBot(ctx) {
    return {
      seed: ctx.seed,
      leg: ctx.leg,
      seat: ctx.seat,
      hasSeatPriority: ctx.seat === RULES.seatPriority,
      orderIndex: ctx.order.index,
      ordersLeft: RULES.ordersPerLeg - ctx.order.index, // including this order
      order: { size: ctx.order.size, ceiling: ctx.order.ceiling, cost: ctx.order.cost },
      capacityLeft: ctx.capacityLeft,
      score: ctx.score,
      botId: ctx.botId
    };
  }

  function askBot(bot, state) {
    try {
      var bid = bot.bid(state);
      return bid === undefined ? null : bid;
    } catch (err) {
      return null; // a crashing bot passes; the duel never crashes with it
    }
  }

  // One leg: both bots start again at 24 capacity, same 30 orders.
  function runLeg(seed, orders, seatBots, legNumber, runningScore) {
    var capacity = { A: RULES.startCapacity, B: RULES.startCapacity };
    var legScore = { A: 0, B: 0 };
    var events = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var bids = {
        A: askBot(seatBots.A, visibleStateForBot({ seed: seed, leg: legNumber, seat: 'A', order: order, capacityLeft: capacity.A, score: runningScore[seatBots.A.id] + legScore.A, botId: seatBots.A.id })),
        B: askBot(seatBots.B, visibleStateForBot({ seed: seed, leg: legNumber, seat: 'B', order: order, capacityLeft: capacity.B, score: runningScore[seatBots.B.id] + legScore.B, botId: seatBots.B.id }))
      };
      var resolved = resolveOrder(order, bids, capacity);
      if (resolved.winnerSeat) {
        capacity[resolved.winnerSeat] -= order.size;
        legScore[resolved.winnerSeat] += resolved.profit;
      }
      events.push({
        leg: legNumber,
        index: order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        bids: { A: bids.A, B: bids.B },
        valid: { A: resolved.checkA.valid, B: resolved.checkB.valid },
        invalidReason: {
          A: resolved.checkA.valid ? null : resolved.checkA.reason,
          B: resolved.checkB.valid ? null : resolved.checkB.reason
        },
        winnerSeat: resolved.winnerSeat,
        winnerBotId: resolved.winnerSeat ? seatBots[resolved.winnerSeat].id : null,
        profit: resolved.profit,
        why: resolved.why,
        capacityAfter: { A: capacity.A, B: capacity.B },
        legScoreAfter: { A: legScore.A, B: legScore.B }
      });
    }
    return {
      leg: legNumber,
      seats: { A: seatBots.A.id, B: seatBots.B.id },
      events: events,
      legScore: { A: legScore.A, B: legScore.B },
      capacityLeft: { A: capacity.A, B: capacity.B }
    };
  }

  // Full duel: leg 1 as seated, leg 2 same orders with seats swapped.
  function runDuel(seed, botA, botB) {
    var orders = generateOrders(seed);
    var total = {};
    total[botA.id] = 0;
    total[botB.id] = 0;
    var leg1 = runLeg(seed, orders, { A: botA, B: botB }, 1, total);
    total[botA.id] += leg1.legScore.A;
    total[botB.id] += leg1.legScore.B;
    var leg2 = runLeg(seed, orders, { A: botB, B: botA }, 2, total);
    total[botB.id] += leg2.legScore.A;
    total[botA.id] += leg2.legScore.B;
    var winnerBotId = null;
    if (total[botA.id] > total[botB.id]) winnerBotId = botA.id;
    else if (total[botB.id] > total[botA.id]) winnerBotId = botB.id;
    var log = {
      app: 'BotArena',
      logVersion: 1,
      seed: String(seed),
      rules: {
        ordersPerLeg: RULES.ordersPerLeg, legs: RULES.legs,
        startCapacity: RULES.startCapacity, costPerUnit: RULES.costPerUnit,
        seatPriority: RULES.seatPriority
      },
      bots: { A: botA.id, B: botB.id },
      orders: orders,
      legs: [leg1, leg2],
      totalScore: total,
      winnerBotId: winnerBotId, // null = draw
      result: winnerBotId ? 'win' : 'draw'
    };
    log.hash = duelLogHash(log);
    return log;
  }

  function canonicalLogJson(log) {
    var copy = {};
    Object.keys(log).sort().forEach(function (key) {
      if (key !== 'hash') copy[key] = log[key];
    });
    return JSON.stringify(copy);
  }

  // Short hash of the whole duel log (cyrb53, 8 hex chars shown in the UI).
  function duelLogHash(log) {
    var text = canonicalLogJson(log);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    return hex.slice(0, 8);
  }

  // Plain-language reason an order was won or lost — the replay screen's core.
  function explainOrder(event, seatNames) {
    var nameA = seatNames.A, nameB = seatNames.B;
    function bidText(seat) {
      var bid = event.bids[seat];
      if (bid === null || bid === undefined || bid === 'pass') return 'pass';
      return String(bid) + (event.valid[seat] ? '' : ' (invalid: ' + event.invalidReason[seat] + ')');
    }
    var head = nameA + ' bid ' + bidText('A') + ' · ' + nameB + ' bid ' + bidText('B') +
      ' · size ' + event.size + ' · cost ' + event.cost + ' · ceiling ' + event.ceiling + '. ';
    if (!event.winnerSeat) return head + 'No valid bid, so nobody spends capacity or scores.';
    var winnerName = event.winnerSeat === 'A' ? nameA : nameB;
    return head + winnerName + ' wins (' + event.why + '), spends ' + event.size +
      ' capacity, earns ' + event.bids[event.winnerSeat] + ' − ' + event.cost +
      ' = +' + event.profit + ' pts.';
  }

  global.BotArenaEngine = {
    RULES: RULES,
    hashStringToUint32: hashStringToUint32,
    seededRandom: seededRandom,
    generateOrders: generateOrders,
    validateBid: validateBid,
    resolveOrder: resolveOrder,
    visibleStateForBot: visibleStateForBot,
    runLeg: runLeg,
    runDuel: runDuel,
    duelLogHash: duelLogHash,
    canonicalLogJson: canonicalLogJson,
    explainOrder: explainOrder
  };
})(typeof window !== 'undefined' ? window : globalThis);
