// BotArena engine tests — run: node tests/engine.test.mjs
// Covers determinism, bid validity, lowest-wins, tie seat priority,
// capacity/score accounting, seat-swap leg, draw, leaderboard math,
// version-comparison changed orders, JSON export/import round-trip.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('../game/src/engine-duel-rules.js');
require('../game/src/bots-reference.js');
require('../game/src/leaderboard-round-robin.js');
require('../game/src/compare-versions.js');
require('../game/src/replay-export-import.js');
const E = globalThis.BotArenaEngine;
const B = globalThis.BotArenaBots;
const L = globalThis.BotArenaLeaderboard;
const C = globalThis.BotArenaCompare;
const R = globalThis.BotArenaReplay;

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('FAIL  ' + name); }
}
function eq(name, a, b) { check(name + ' (' + a + ' === ' + b + ')', a === b); }
const fixedBot = (id, bid) => ({ id, name: id, bid: () => bid });

// --- order generation ranges
const orders = E.generateOrders('arena-7');
eq('30 orders per leg', orders.length, 30);
check('sizes 1..5', orders.every(o => o.size >= 1 && o.size <= 5));
check('ceilings 8..28', orders.every(o => o.ceiling >= 8 && o.ceiling <= 28));
check('cost = 3*size', orders.every(o => o.cost === 3 * o.size));

// --- determinism
const duel1 = E.runDuel('arena-7', B.botById('taktik-v2'), B.botById('marge'));
const duel2 = E.runDuel('arena-7', B.botById('taktik-v2'), B.botById('marge'));
eq('same seed+bots -> identical hash', duel1.hash, duel2.hash);
check('same seed+bots -> identical log JSON', E.canonicalLogJson(duel1) === E.canonicalLogJson(duel2));
const duel3 = E.runDuel('duel-42', B.botById('taktik-v2'), B.botById('marge'));
check('different seed -> different hash', duel1.hash !== duel3.hash);
const zufall1 = E.runDuel('seed-99', B.botById('zufall-fix'), B.botById('sprint'));
const zufall2 = E.runDuel('seed-99', B.botById('zufall-fix'), B.botById('sprint'));
eq('seeded-random bot is deterministic', zufall1.hash, zufall2.hash);

// --- bid validity
const order = { index: 0, size: 4, ceiling: 20, cost: 12 };
check('bid == cost invalid', !E.validateBid(12, order, 24).valid);
check('bid < cost invalid', !E.validateBid(9, order, 24).valid);
check('bid > ceiling invalid', !E.validateBid(21, order, 24).valid);
check('bid == ceiling valid', E.validateBid(20, order, 24).valid);
check('bid == cost+1 valid', E.validateBid(13, order, 24).valid);
check('insufficient capacity invalid', !E.validateBid(15, order, 3).valid);
check('exact capacity valid', E.validateBid(15, order, 4).valid);
check('pass is not valid', !E.validateBid(null, order, 24).valid && E.validateBid(null, order, 24).pass);
check('non-integer invalid', !E.validateBid(15.5, order, 24).valid);
check('impossible order (size5 ceiling8) has no valid bid',
  !E.validateBid(16, { size: 5, ceiling: 8, cost: 15 }, 24).valid &&
  !E.validateBid(8, { size: 5, ceiling: 8, cost: 15 }, 24).valid);

// --- resolution: lowest wins, tie seat priority, nobody
let r = E.resolveOrder(order, { A: 18, B: 14 }, { A: 24, B: 24 });
eq('lowest valid bid wins (B)', r.winnerSeat, 'B');
eq('profit = bid - cost', r.profit, 2);
r = E.resolveOrder(order, { A: 14, B: 14 }, { A: 24, B: 24 });
eq('tie -> fixed seat A priority', r.winnerSeat, 'A');
r = E.resolveOrder(order, { A: null, B: 14 }, { A: 24, B: 24 });
eq('only valid bid wins', r.winnerSeat, 'B');
r = E.resolveOrder(order, { A: null, B: null }, { A: 24, B: 24 });
eq('both pass -> nobody', r.winnerSeat, null);
r = E.resolveOrder(order, { A: 99, B: 12 }, { A: 24, B: 24 });
eq('both invalid -> nobody', r.winnerSeat, null);

// --- capacity/score accounting over a full duel (recomputed independently)
for (const leg of duel1.legs) {
  let cap = { A: 24, B: 24 }, score = { A: 0, B: 0 };
  for (const ev of leg.events) {
    if (ev.winnerSeat) { cap[ev.winnerSeat] -= ev.size; score[ev.winnerSeat] += ev.bids[ev.winnerSeat] - ev.cost; }
    if (ev.capacityAfter.A !== cap.A || ev.capacityAfter.B !== cap.B) throw new Error('capacity mismatch');
    if (ev.legScoreAfter.A !== score.A || ev.legScoreAfter.B !== score.B) throw new Error('score mismatch');
    if (cap.A < 0 || cap.B < 0) throw new Error('negative capacity');
  }
  eq('leg ' + leg.leg + ' final capacity A', leg.capacityLeft.A, cap.A);
  eq('leg ' + leg.leg + ' leg score B', leg.legScore.B, score.B);
}
check('capacity/score accounting recomputes exactly', true);
eq('total = leg1+leg2 (taktik)', duel1.totalScore['taktik-v2'],
  duel1.legs[0].legScore.A + duel1.legs[1].legScore.B);
eq('winner is higher total', duel1.winnerBotId,
  duel1.totalScore['taktik-v2'] > duel1.totalScore.marge ? 'taktik-v2' : 'marge');

// --- seat swap: leg2 seats reversed, same orders, capacity reset
eq('leg1 seat A', duel1.legs[0].seats.A, 'taktik-v2');
eq('leg2 seat A is leg1 seat B', duel1.legs[1].seats.A, duel1.legs[0].seats.B);
eq('leg2 seat B is leg1 seat A', duel1.legs[1].seats.B, duel1.legs[0].seats.A);
check('same 30 orders both legs', duel1.legs[0].events.every((ev, i) =>
  ev.size === duel1.legs[1].events[i].size && ev.ceiling === duel1.legs[1].events[i].ceiling));
check('each leg starts at 24 capacity (first event spends from 24)',
  duel1.legs.every(leg => {
    const ev = leg.events[0];
    const spent = ev.winnerSeat ? ev.size : 0;
    return (ev.winnerSeat === 'A' ? ev.capacityAfter.A : 24) === 24 - (ev.winnerSeat === 'A' ? spent : 0);
  }));

// --- draw: two identical pass bots
const draw = E.runDuel('arena-7', fixedBot('pass-a', null), fixedBot('pass-b', null));
eq('all-pass duel is a draw', draw.winnerBotId, null);
eq('draw scores 0-0', draw.totalScore['pass-a'] + draw.totalScore['pass-b'], 0);
// mirror bots: same strategy both seats -> totals differ only via seat priority
const mirror = E.runDuel('arena-7', fixedBot('m1', 20), fixedBot('m2', 20));
check('mirror duel completes, scores non-negative',
  mirror.totalScore.m1 >= 0 && mirror.totalScore.m2 >= 0);

// --- every reference bot only ever makes valid-or-pass bids
for (const bot of B.allReferenceBots()) {
  const log = E.runDuel('clash-13', bot, B.botById('zufall-fix'));
  const bad = log.legs.flatMap(l => l.events).filter(ev =>
    (l => l)(ev) && ((ev.bids.A !== null && !ev.valid.A && log.bots.A === bot.id && ev.leg === 1) ||
                      (ev.bids.B !== null && !ev.valid.B && ev.leg === 2)));
  eq(bot.id + ' never bids invalid', bad.length, 0);
}

// --- leaderboard math
const bots = B.allReferenceBots();
const league = L.runRoundRobin(bots, ['arena-7', 'duel-42', 'seed-99']);
eq('6 bots, 3 seeds, both seat orders = 90 duels', league.duelCount, 90);
check('every bot played 30', league.table.every(row => row.played === 30));
check('points = 3W + D', league.table.every(row => row.points === 3 * row.wins + row.draws));
check('W+D+L = played', league.table.every(row => row.wins + row.draws + row.losses === row.played));
check('average = scoreFor/played', league.table.every(row =>
  Math.abs(row.averageScore - Math.round(row.scoreFor / row.played * 10) / 10) < 1e-9));
check('table sorted by points desc', league.table.every((row, i) =>
  i === 0 || league.table[i - 1].points >= row.points));
const totalWins = league.table.reduce((s, r) => s + r.wins, 0);
const totalLosses = league.table.reduce((s, r) => s + r.losses, 0);
eq('league wins = losses', totalWins, totalLosses);

// --- version comparison
const cmp = C.compareBotVersions(B.botById('taktik-v1'), B.botById('taktik-v2'),
  [B.botById('sprint'), B.botById('marge'), B.botById('zufall-fix')], ['arena-7', 'duel-42', 'seed-99']);
eq('compare runs 3 opponents x 3 seeds x 2 versions', cmp.duelCount, 18);
eq('difference = totalY - totalX', cmp.difference, cmp.totalY - cmp.totalX);
check('taktik-v2 outscores taktik-v1', cmp.difference > 0);
check('changed orders listed', cmp.changedOrders.length > 0);
check('per-opponent difference sums to total',
  cmp.perOpponent.reduce((s, r) => s + r.difference, 0) === cmp.difference);
// identical versions -> zero difference, zero changed orders
const same = C.compareBotVersions(B.botById('marge'), B.botById('marge'),
  [B.botById('sprint')], ['arena-7']);
eq('same version vs itself: difference 0', same.difference, 0);
eq('same version vs itself: no changed orders', same.changedOrders.length, 0);

// --- JSON export/import round-trip + tamper detection
const exported = R.exportDuelLogJSON(duel1);
const imported = R.importDuelLogJSON(exported);
eq('import(export(log)) hash identical', imported.hash, duel1.hash);
check('round-trip log identical', E.canonicalLogJson(imported) === E.canonicalLogJson(duel1));
const verdict = R.verifyDuelReplay(imported, id => B.botById(id));
check('verifyDuelReplay ok from seed', verdict.ok && verdict.rerunHash === duel1.hash);
let threw = false;
try { R.importDuelLogJSON(exported.replace('"profit": ' + duel1.legs[0].events.find(e => e.profit > 0).profit, '"profit": 999')); }
catch { threw = true; }
check('tampered log rejected by hash', threw);
threw = false;
try { R.importDuelLogJSON('{"app":"Other"}'); } catch { threw = true; }
check('foreign JSON rejected', threw);
const steps = R.replaySteps(duel1);
eq('replay timeline has 60 steps', steps.length, 60);
eq('final running score matches total (A)', steps[59].runningScore['taktik-v2'], duel1.totalScore['taktik-v2']);
eq('final running score matches total (B)', steps[59].runningScore.marge, duel1.totalScore.marge);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
