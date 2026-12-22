// BotArena leaderboard — round-robin league over all built-in bots.
// Every pair plays twice: once seated A-vs-B and once B-vs-A (each duel
// itself is 30 orders x 2 legs with seats swapped, so a pair meets over
// 120 sealed orders). League points: 3 per duel win, 1 per draw, 0 loss.
// Table also shows W/D/L and average total score per duel.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;

  function emptyRow(bot) {
    return {
      botId: bot.id, name: bot.name, tagline: bot.tagline || '',
      played: 0, wins: 0, draws: 0, losses: 0,
      points: 0, scoreFor: 0, scoreAgainst: 0, averageScore: 0
    };
  }

  // seeds: one seed per pairing round; deterministic for a given seed list.
  function runRoundRobin(bots, seeds) {
    var rows = {};
    bots.forEach(function (bot) { rows[bot.id] = emptyRow(bot); });
    var duels = [];
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        seeds.forEach(function (seed) {
          // Both seat orders: i seated A, then j seated A.
          [[bots[i], bots[j]], [bots[j], bots[i]]].forEach(function (pair) {
            var log = engine.runDuel(seed, pair[0], pair[1]);
            duels.push(log);
            var a = rows[pair[0].id], b = rows[pair[1].id];
            a.played++; b.played++;
            a.scoreFor += log.totalScore[pair[0].id];
            a.scoreAgainst += log.totalScore[pair[1].id];
            b.scoreFor += log.totalScore[pair[1].id];
            b.scoreAgainst += log.totalScore[pair[0].id];
            if (!log.winnerBotId) {
              a.draws++; b.draws++; a.points += 1; b.points += 1;
            } else if (log.winnerBotId === pair[0].id) {
              a.wins++; b.losses++; a.points += 3;
            } else {
              b.wins++; a.losses++; b.points += 3;
            }
          });
        });
      }
    }
    var table = Object.keys(rows).map(function (id) {
      var row = rows[id];
      row.averageScore = row.played ? Math.round((row.scoreFor / row.played) * 10) / 10 : 0;
      return row;
    });
    table.sort(function (x, y) {
      return y.points - x.points || y.averageScore - x.averageScore || x.name.localeCompare(y.name);
    });
    return { table: table, duels: duels, duelCount: duels.length, seeds: seeds.slice() };
  }

  global.BotArenaLeaderboard = { runRoundRobin: runRoundRobin, emptyRow: emptyRow };
})(typeof window !== 'undefined' ? window : globalThis);
