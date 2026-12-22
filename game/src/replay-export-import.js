// BotArena replay + developer log tools.
// exportDuelLogJSON(log)  -> the full duel log as portable JSON text.
// importDuelLogJSON(text) -> parsed, shape-checked log (throws on bad input).
// verifyDuelReplay(log, botById) -> re-runs the duel from its seed with the
//   same two bots and proves the regenerated log hash matches the stored
//   one: seed + bots in, identical 60-order log out. That is the replay
//   screen's determinism check, run live in the browser.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;

  function exportDuelLogJSON(log) {
    return JSON.stringify(log, null, 2);
  }

  function importDuelLogJSON(text) {
    var log;
    try { log = JSON.parse(text); } catch (err) {
      throw new Error('Not valid JSON: ' + err.message);
    }
    if (!log || log.app !== 'BotArena' || log.logVersion !== 1) {
      throw new Error('Not a BotArena duel log (app/logVersion mismatch).');
    }
    if (typeof log.seed !== 'string' || !log.bots || !log.bots.A || !log.bots.B) {
      throw new Error('Duel log is missing its seed or bots.');
    }
    if (!Array.isArray(log.orders) || log.orders.length !== engine.RULES.ordersPerLeg) {
      throw new Error('Duel log must hold exactly ' + engine.RULES.ordersPerLeg + ' orders.');
    }
    if (!Array.isArray(log.legs) || log.legs.length !== 2 ||
        log.legs.some(function (leg) { return !Array.isArray(leg.events) || leg.events.length !== 30; })) {
      throw new Error('Duel log must hold 2 legs of 30 order events.');
    }
    if (typeof log.hash !== 'string' || engine.duelLogHash(log) !== log.hash) {
      throw new Error('Duel log hash does not match its contents — log was altered.');
    }
    return log;
  }

  function verifyDuelReplay(log, botById) {
    var botA = botById(log.bots.A);
    var botB = botById(log.bots.B);
    if (!botA || !botB) {
      return { ok: false, reason: 'unknown bot id in log: ' + (!botA ? log.bots.A : log.bots.B) };
    }
    var rerun = engine.runDuel(log.seed, botA, botB);
    return {
      ok: rerun.hash === log.hash &&
        engine.canonicalLogJson(rerun) === engine.canonicalLogJson(log),
      storedHash: log.hash,
      rerunHash: rerun.hash,
      reason: rerun.hash === log.hash
        ? 're-run from seed reproduced the identical log'
        : 're-run hash differs — bots or rules changed since this log'
    };
  }

  // Flatten a log into the 60-step replay timeline (leg 1 then leg 2),
  // each step carrying running totals per bot id for the replay HUD.
  function replaySteps(log) {
    var steps = [];
    var running = {};
    running[log.bots.A] = 0;
    running[log.bots.B] = 0;
    log.legs.forEach(function (leg) {
      leg.events.forEach(function (event) {
        if (event.winnerBotId) running[event.winnerBotId] += event.profit;
        steps.push({
          step: steps.length,
          leg: leg.leg,
          seats: leg.seats,
          event: event,
          runningScore: Object.assign({}, running)
        });
      });
    });
    return steps;
  }

  global.BotArenaReplay = {
    exportDuelLogJSON: exportDuelLogJSON,
    importDuelLogJSON: importDuelLogJSON,
    verifyDuelReplay: verifyDuelReplay,
    replaySteps: replaySteps
  };
})(typeof window !== 'undefined' ? window : globalThis);
