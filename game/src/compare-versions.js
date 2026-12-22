// BotArena version comparison — did v2 actually get better than v1?
// Bot version X and version Y each face the SAME three opponents on the
// SAME seeds, seated the same way. The report shows the score difference
// per opponent and lists every order whose result changed between versions
// (different winner, or same winner at a different profit).
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;

  function eventKey(event) { return 'L' + event.leg + '#' + (event.index + 1); }

  function changedOrders(logX, logY, versionX, versionY, opponent) {
    var changed = [];
    for (var leg = 0; leg < 2; leg++) {
      for (var i = 0; i < logX.legs[leg].events.length; i++) {
        var ex = logX.legs[leg].events[i];
        var ey = logY.legs[leg].events[i];
        // Compare from the versioned bot's point of view, seat aside:
        // who won the order (version / opponent / nobody) and at what profit.
        function outcome(event, versionId) {
          if (!event.winnerBotId) return 'nobody';
          return event.winnerBotId === versionId ? 'version' : 'opponent';
        }
        var ox = outcome(ex, versionX.id);
        var oy = outcome(ey, versionY.id);
        if (ox !== oy || ex.profit !== ey.profit) {
          changed.push({
            seed: logX.seed,
            opponentId: opponent.id,
            opponentName: opponent.name,
            leg: ex.leg,
            order: ex.index + 1,
            size: ex.size, ceiling: ex.ceiling, cost: ex.cost,
            before: { winner: ox, profit: ex.profit },
            after: { winner: oy, profit: ey.profit }
          });
        }
      }
    }
    return changed;
  }

  function compareBotVersions(versionX, versionY, opponents, seeds) {
    var perOpponent = [];
    var allChanged = [];
    var totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
    opponents.forEach(function (opponent) {
      var row = {
        opponentId: opponent.id, opponentName: opponent.name,
        scoreX: 0, scoreY: 0, opponentVsX: 0, opponentVsY: 0, changed: []
      };
      seeds.forEach(function (seed) {
        var logX = engine.runDuel(seed, versionX, opponent);
        var logY = engine.runDuel(seed, versionY, opponent);
        row.scoreX += logX.totalScore[versionX.id];
        row.scoreY += logY.totalScore[versionY.id];
        row.opponentVsX += logX.totalScore[opponent.id];
        row.opponentVsY += logY.totalScore[opponent.id];
        if (logX.winnerBotId === versionX.id) winsX++; else if (!logX.winnerBotId) drawsX++;
        if (logY.winnerBotId === versionY.id) winsY++; else if (!logY.winnerBotId) drawsY++;
        row.changed = row.changed.concat(changedOrders(logX, logY, versionX, versionY, opponent));
      });
      row.difference = row.scoreY - row.scoreX;
      totalX += row.scoreX; totalY += row.scoreY;
      allChanged = allChanged.concat(row.changed);
      perOpponent.push(row);
    });
    return {
      versionX: { id: versionX.id, name: versionX.name },
      versionY: { id: versionY.id, name: versionY.name },
      opponents: opponents.map(function (o) { return o.id; }),
      seeds: seeds.slice(),
      duelCount: opponents.length * seeds.length * 2,
      perOpponent: perOpponent,
      totalX: totalX, totalY: totalY, difference: totalY - totalX,
      winsX: winsX, winsY: winsY, drawsX: drawsX, drawsY: drawsY,
      changedOrders: allChanged
    };
  }

  global.BotArenaCompare = {
    compareBotVersions: compareBotVersions,
    changedOrders: changedOrders,
    eventKey: eventKey
  };
})(typeof window !== 'undefined' ? window : globalThis);
