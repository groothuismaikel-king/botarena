// BotArena UI — five screens, all driven live by the real duel engine.
// Arena (play/pause/step/back), Replay (seed + log hash + why each order
// was won/lost), Leaderboard (round-robin league), Version comparison
// (same opponents, same seeds, changed orders), Developer (bot interface,
// custom bot, JSON export/import of the full duel log).
// Screenshot poses: ?shot=arena|replay|leaderboard|compare renders the
// matching screen mid-action from the same engine code paths.
(function () {
  'use strict';
  var engine = window.BotArenaEngine;
  var botsApi = window.BotArenaBots;
  var leagueApi = window.BotArenaLeaderboard;
  var compareApi = window.BotArenaCompare;
  var replayApi = window.BotArenaReplay;

  var LEAGUE_SEEDS = ['arena-7', 'duel-42', 'seed-99'];
  var customBots = [];

  function allBots() { return botsApi.allReferenceBots().concat(customBots); }
  function findBot(id) {
    var bots = allBots();
    for (var i = 0; i < bots.length; i++) if (bots[i].id === id) return bots[i];
    return bots[0];
  }
  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function botOptions(selectedId, nameOnly) {
    return allBots().map(function (bot) {
      return '<option value="' + esc(bot.id) + '"' + (bot.id === selectedId ? ' selected' : '') +
        '>' + esc(bot.name) + (nameOnly ? '' : ' — ' + esc(bot.tagline)) + '</option>';
    }).join('');
  }
  function capacityBar(left) {
    var cells = '';
    for (var i = 0; i < engine.RULES.startCapacity; i++) {
      cells += '<i class="' + (i < left ? 'full' : '') + '"></i>';
    }
    return '<div class="capacity-bar" aria-label="capacity ' + left + ' of 24">' + cells + '</div>';
  }
  function timelineHtml(log, currentStep) {
    var cells = '';
    var step = 0;
    log.legs.forEach(function (leg) {
      leg.events.forEach(function (event) {
        var cls = event.winnerSeat === 'A' ? 'won-a' : event.winnerSeat === 'B' ? 'won-b' : 'won-none';
        if (step === currentStep) cls += ' current';
        if (leg.leg === 2 && event.index === 0) cls += ' leg-break';
        cells += '<i class="' + cls + '" data-step="' + step + '" title="Leg ' + leg.leg +
          ' order ' + (event.index + 1) + '"></i>';
        step++;
      });
    });
    return '<div class="timeline" aria-label="60 order timeline">' + cells + '</div>';
  }
  function seedHashBar(log, extra) {
    return '<div class="seed-hash-bar"><div class="seed-hash-big mono">SEED ' + esc(log.seed) +
      ' · LOG HASH <b>' + esc(log.hash) + '</b></div><small>' + esc(extra || '') + '</small></div>';
  }

  // ---------------- Arena screen ----------------
  var arena = { botA: 'taktik-v2', botB: 'marge', seed: 'arena-7', step: 42, playing: false, timer: null, log: null };
  function arenaLog() {
    arena.log = engine.runDuel(arena.seed, findBot(arena.botA), findBot(arena.botB));
    return arena.log;
  }
  function botPanel(seat, bot, event, runningScore, ordersWon) {
    var bid = event.bids[seat];
    var isPass = bid === null || bid === undefined || bid === 'pass';
    var note, noteCls;
    if (event.winnerSeat === seat) { note = '★ WINS ORDER · +' + event.profit + ' pts'; noteCls = 'good'; }
    else if (isPass) { note = 'passed — capacity saved'; noteCls = ''; }
    else if (!event.valid[seat]) { note = 'invalid: ' + event.invalidReason[seat]; noteCls = 'bad'; }
    else { note = 'valid, but outbid (lowest wins)'; noteCls = ''; }
    var capLeft = event.capacityAfter[seat];
    return '<div class="bot-panel seat-' + seat.toLowerCase() + (event.winnerSeat === seat ? ' winner' : '') + '">' +
      '<span class="seat-badge">SEAT ' + seat + (seat === 'A' ? ' · WINS TIES' : '') + '</span>' +
      '<div class="bot-name">' + esc(bot.name) + '</div>' +
      '<div class="bot-tagline">' + esc(bot.tagline) + '</div>' +
      '<div class="bid-row"><span class="bid-label">SEALED<br>BID</span>' +
      '<span class="bid-value' + (isPass ? ' pass' : '') + '">' + (isPass ? 'PASS' : bid) + '</span>' +
      '<span class="bid-note ' + noteCls + '">' + esc(note) + '</span></div>' +
      '<div class="meter-label"><span>CAPACITY LEFT</span><span>' + capLeft + ' / 24 units</span></div>' +
      capacityBar(capLeft) +
      '<div class="score-row"><div><strong>' + runningScore + '</strong><small>running score</small></div>' +
      '<div><strong>' + ordersWon + '</strong><small>orders won</small></div>' +
      '<div><strong>' + (24 - capLeft) + '</strong><small>capacity spent</small></div></div></div>';
  }
  function renderArena() {
    var log = arenaLog();
    var steps = replayApi.replaySteps(log);
    arena.step = Math.max(0, Math.min(59, arena.step));
    var current = steps[arena.step];
    var event = current.event;
    var seatBotA = findBot(current.seats.A);
    var seatBotB = findBot(current.seats.B);
    var won = { A: 0, B: 0 };
    steps.slice(0, arena.step + 1).forEach(function (s) {
      if (s.event.winnerBotId === current.seats.A) won.A++;
      if (s.event.winnerBotId === current.seats.B) won.B++;
    });
    var sizeBoxes = '';
    for (var i = 0; i < 5; i++) {
      sizeBoxes += '<i class="' + (i < event.size ? '' : 'empty') + '">' + (i < event.size ? '▣' : '·') + '</i>';
    }
    var profitIfWin = event.winnerSeat ? '+' + event.profit : '—';
    document.getElementById('screen-arena').innerHTML =
      '<div class="controls">' +
      '<label>Bot A (seat A, leg 1)<select id="arena-bot-a">' + botOptions(arena.botA) + '</select></label>' +
      '<label>Bot B<select id="arena-bot-b">' + botOptions(arena.botB) + '</select></label>' +
      '<label>Seed<input type="text" id="arena-seed" value="' + esc(arena.seed) + '" size="12"></label>' +
      '<button class="btn primary" id="arena-play">' + (arena.playing ? '⏸ Pause' : '▶ Play') + '</button>' +
      '<button class="btn" id="arena-back">⏮ Back</button>' +
      '<button class="btn" id="arena-step">Step ⏭</button>' +
      '<button class="btn" id="arena-restart">↺ Restart</button>' +
      '<label style="flex:1">Order ' + (arena.step + 1) + ' / 60<input type="range" id="arena-range" min="0" max="59" value="' + arena.step + '"></label>' +
      '</div>' +
      '<div class="stage">' +
      botPanel('A', seatBotA, event, current.runningScore[current.seats.A], won.A) +
      '<div class="order-card">' +
      '<div class="order-head">LEG ' + event.leg + ' OF 2' + (event.leg === 2 ? ' · SEATS SWAPPED' : '') +
      ' · ORDER ' + (event.index + 1) + ' / 30</div>' +
      '<div class="order-size">Delivery order · ' + event.size + ' unit' + (event.size > 1 ? 's' : '') + '</div>' +
      '<div class="size-boxes">' + sizeBoxes + '</div>' +
      '<div class="order-nums">' +
      '<div><strong>' + event.ceiling + '</strong><small>price ceiling</small></div>' +
      '<div><strong>' + event.cost + '</strong><small>cost 3×' + event.size + '</small></div>' +
      '<div><strong>' + profitIfWin + '</strong><small>winner profit</small></div></div>' +
      '<div class="verdict' + (event.winnerSeat ? '' : ' none') + '">' +
      esc(event.winnerSeat
        ? (event.winnerSeat === 'A' ? seatBotA.name : seatBotB.name) + ' wins this order (' +
          event.why + '): +' + event.profit + ' pts, spends ' + event.size + ' capacity.'
        : 'No valid bid — order goes to nobody, no capacity spent.') + '</div></div>' +
      botPanel('B', seatBotB, event, current.runningScore[current.seats.B], won.B) +
      '</div>' + timelineHtml(log, arena.step) +
      seedHashBar(log, 'final: ' + findBot(log.bots.A).name + ' ' + log.totalScore[log.bots.A] +
        ' — ' + log.totalScore[log.bots.B] + ' ' + findBot(log.bots.B).name +
        (log.winnerBotId ? ' · ' + findBot(log.winnerBotId).name + ' wins the duel' : ' · draw'));
    document.getElementById('foot-hash').textContent = 'seed ' + log.seed + ' · hash ' + log.hash;
    bindArenaControls();
  }
  function stopArenaTimer() {
    arena.playing = false;
    if (arena.timer) { clearInterval(arena.timer); arena.timer = null; }
  }
  function bindArenaControls() {
    document.getElementById('arena-bot-a').onchange = function (e) { arena.botA = e.target.value; arena.step = 0; stopArenaTimer(); renderArena(); };
    document.getElementById('arena-bot-b').onchange = function (e) { arena.botB = e.target.value; arena.step = 0; stopArenaTimer(); renderArena(); };
    document.getElementById('arena-seed').onchange = function (e) { arena.seed = e.target.value || 'arena-7'; arena.step = 0; stopArenaTimer(); renderArena(); };
    document.getElementById('arena-back').onclick = function () { stopArenaTimer(); arena.step--; renderArena(); };
    document.getElementById('arena-step').onclick = function () { stopArenaTimer(); arena.step++; renderArena(); };
    document.getElementById('arena-restart').onclick = function () { stopArenaTimer(); arena.step = 0; renderArena(); };
    document.getElementById('arena-range').oninput = function (e) { stopArenaTimer(); arena.step = Number(e.target.value); renderArena(); };
    document.getElementById('arena-play').onclick = function () {
      if (arena.playing) { stopArenaTimer(); renderArena(); return; }
      if (arena.step >= 59) arena.step = 0;
      arena.playing = true;
      arena.timer = setInterval(function () {
        arena.step++;
        if (arena.step >= 59) { arena.step = 59; stopArenaTimer(); }
        renderArena();
      }, 750);
      renderArena();
    };
    document.querySelectorAll('#screen-arena .timeline i').forEach(function (cell) {
      cell.onclick = function () { stopArenaTimer(); arena.step = Number(cell.dataset.step); renderArena(); };
    });
  }

  // ---------------- Replay screen ----------------
  var replay = { botA: 'taktik-v2', botB: 'marge', seed: 'arena-7', step: 42, importedLog: null };
  function renderReplay() {
    var log = replay.importedLog || engine.runDuel(replay.seed, findBot(replay.botA), findBot(replay.botB));
    var steps = replayApi.replaySteps(log);
    replay.step = Math.max(0, Math.min(59, replay.step));
    var current = steps[replay.step];
    var event = current.event;
    var seatBotA = findBot(current.seats.A);
    var seatBotB = findBot(current.seats.B);
    var verdict = replayApi.verifyDuelReplay(log, function (id) {
      var bots = allBots();
      for (var i = 0; i < bots.length; i++) if (bots[i].id === id) return bots[i];
      return null;
    });
    document.getElementById('screen-replay').innerHTML =
      '<div class="controls">' +
      '<label>Bot A<select id="replay-bot-a">' + botOptions(replay.botA) + '</select></label>' +
      '<label>Bot B<select id="replay-bot-b">' + botOptions(replay.botB) + '</select></label>' +
      '<label>Open duel from seed<input type="text" id="replay-seed" value="' + esc(replay.seed) + '" size="12"></label>' +
      '<button class="btn" id="replay-back">⏮ Back</button>' +
      '<button class="btn primary" id="replay-step">Step ⏭</button>' +
      '<label style="flex:1">Step ' + (replay.step + 1) + ' / 60 · leg ' + event.leg + ' order ' + (event.index + 1) +
      '<input type="range" id="replay-range" min="0" max="59" value="' + replay.step + '"></label></div>' +
      '<div class="replay-grid">' +
      '<div class="hash-card"><small>SEED</small><div class="seed-huge">' + esc(log.seed) + '</div>' +
      '<small>DUEL-LOG HASH</small><div class="hash-huge">' + esc(log.hash) + '</div>' +
      '<span class="verify-badge">' + (verdict.ok ? '✓ DETERMINISTIC — re-run from seed, identical log' : '✗ ' + esc(verdict.reason)) + '</span>' +
      '<div style="margin-top:8px;color:var(--muted);font-weight:700;font-size:13.5px">Same seed + same two bots always rebuilds this exact 60-order log, hash included.</div></div>' +
      '<div class="why-panel"><h3>Why this order was ' + (event.winnerSeat ? 'won' : 'lost by both') +
      ' — leg ' + event.leg + ', order ' + (event.index + 1) + ' of 30</h3>' +
      '<div class="why-text">' + esc(engine.explainOrder(event, { A: seatBotA.name, B: seatBotB.name })) + '</div>' +
      '<div class="order-nums" style="margin-top:12px">' +
      '<div><strong>' + event.size + '</strong><small>order size</small></div>' +
      '<div><strong>' + event.ceiling + '</strong><small>ceiling</small></div>' +
      '<div><strong>' + event.cost + '</strong><small>cost</small></div></div>' +
      timelineHtml(log, replay.step) + '</div>' +
      '<div class="side-panel"><h3>Running duel</h3>' +
      '<div class="side-row"><span style="color:var(--amber)">■ ' + esc(seatBotA.name) + ' (seat A)</span><span>' + current.runningScore[current.seats.A] + ' pts</span></div>' +
      '<div class="side-row"><span>capacity left</span><span>' + event.capacityAfter.A + ' / 24</span></div>' +
      '<div class="side-row"><span style="color:var(--cyan)">■ ' + esc(seatBotB.name) + ' (seat B)</span><span>' + current.runningScore[current.seats.B] + ' pts</span></div>' +
      '<div class="side-row"><span>capacity left</span><span>' + event.capacityAfter.B + ' / 24</span></div>' +
      '<div class="side-row" style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px"><span>Final</span><span>' +
      log.totalScore[log.bots.A] + ' — ' + log.totalScore[log.bots.B] + '</span></div>' +
      '<div style="color:var(--muted);font-weight:700;font-size:13px;margin-top:6px">' +
      (log.winnerBotId ? esc(findBot(log.winnerBotId).name) + ' wins the duel' : 'Draw') +
      ' · leg 2 replays the same 30 orders with seats swapped.</div></div></div>';
    document.getElementById('replay-bot-a').onchange = function (e) { replay.botA = e.target.value; replay.importedLog = null; renderReplay(); };
    document.getElementById('replay-bot-b').onchange = function (e) { replay.botB = e.target.value; replay.importedLog = null; renderReplay(); };
    document.getElementById('replay-seed').onchange = function (e) { replay.seed = e.target.value || 'arena-7'; replay.importedLog = null; renderReplay(); };
    document.getElementById('replay-back').onclick = function () { replay.step--; renderReplay(); };
    document.getElementById('replay-step').onclick = function () { replay.step++; renderReplay(); };
    document.getElementById('replay-range').oninput = function (e) { replay.step = Number(e.target.value); renderReplay(); };
    document.querySelectorAll('#screen-replay .timeline i').forEach(function (cell) {
      cell.onclick = function () { replay.step = Number(cell.dataset.step); renderReplay(); };
    });
  }

  // ---------------- Leaderboard screen ----------------
  function renderLeaderboard() {
    var result = leagueApi.runRoundRobin(botsApi.allReferenceBots(), LEAGUE_SEEDS);
    var medals = ['🥇', '🥈', '🥉', '4', '5', '6'];
    var rows = result.table.map(function (row, i) {
      return '<tr' + (i === 0 ? ' class="champion"' : '') + '><td><span class="rank-medal">' + medals[i] + '</span></td>' +
        '<td>' + esc(row.name) + ' <span style="color:var(--muted);font-size:12.5px">· ' + esc(row.tagline) + '</span></td>' +
        '<td>' + row.played + '</td><td>' + row.wins + '</td><td>' + row.draws + '</td><td>' + row.losses + '</td>' +
        '<td class="pts">' + row.points + '</td><td>' + row.averageScore.toFixed(1) + '</td>' +
        '<td>' + row.scoreFor + ' : ' + row.scoreAgainst + '</td></tr>';
    }).join('');
    document.getElementById('screen-leaderboard').innerHTML =
      '<div class="screen-head"><h2>🏆 Round-robin league — 6 built-in bots</h2>' +
      '<p>' + result.duelCount + ' duels · every pair, both seat orders · seeds ' + LEAGUE_SEEDS.join(', ') +
      ' · ' + (result.duelCount * 60) + ' sealed orders · 3 pts win / 1 pt draw</p></div>' +
      '<table class="league"><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League pts</th><th>Avg score</th><th>Score for : against</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p style="color:var(--muted);font-weight:700;margin:8px 0 0">Sprint wins orders and loses duels: cost+1 burns 24 capacity for +1 a time. ' +
      'Taktik v2 prices capacity against orders left — that is the whole game.</p>';
  }

  // ---------------- Version comparison screen ----------------
  var compare = { versionX: 'taktik-v1', versionY: 'taktik-v2' };
  function renderCompare() {
    var opponents = ['sprint', 'marge', 'zufall-fix'].map(findBot);
    var report = compareApi.compareBotVersions(findBot(compare.versionX), findBot(compare.versionY), opponents, LEAGUE_SEEDS);
    var rows = report.perOpponent.map(function (row) {
      return '<tr><td>vs ' + esc(row.opponentName) + '</td><td>' + row.scoreX + '</td><td>' + row.scoreY + '</td>' +
        '<td style="color:' + (row.difference >= 0 ? 'var(--green)' : 'var(--red)') + '">' +
        (row.difference >= 0 ? '+' : '') + row.difference + '</td><td>' + row.changed.length + ' orders</td></tr>';
    }).join('');
    var changed = report.changedOrders.slice(0, 3).map(function (c) {
      function label(outcome, versionName) {
        return outcome.winner === 'version' ? esc(versionName) + ' wins +' + outcome.profit
          : outcome.winner === 'opponent' ? esc(c.opponentName) + ' wins +' + outcome.profit : 'nobody wins';
      }
      return '<div><b>' + esc(c.seed) + ' vs ' + esc(c.opponentName) + ' · L' + c.leg + ' #' + c.order + '</b>' +
        ' size ' + c.size + ' ceiling ' + c.ceiling + ' cost ' + c.cost + '<br>' +
        'with ' + esc(report.versionX.name) + ': ' + label(c.before, report.versionX.name) +
        ' → with ' + esc(report.versionY.name) + ': ' + label(c.after, report.versionY.name) + '</div>';
    }).join('');
    document.getElementById('screen-compare').innerHTML =
      '<div class="controls">' +
      '<label>Version X (old)<select id="compare-x">' + botOptions(compare.versionX, true) + '</select></label>' +
      '<label>Version Y (new)<select id="compare-y">' + botOptions(compare.versionY, true) + '</select></label>' +
      '<span style="color:var(--muted);font-weight:700;font-size:13px">' + esc(findBot(compare.versionX).tagline) +
      ' → ' + esc(findBot(compare.versionY).tagline) + '</span>' +
      '<span style="color:var(--muted);font-weight:700">Same 3 opponents (Sprint, Marge, Zufall-fix) · same seeds ' +
      LEAGUE_SEEDS.join(', ') + ' · ' + report.duelCount + ' duels</span></div>' +
      '<div class="diff-banner"><div class="big">' + (report.difference >= 0 ? '+' : '') + report.difference + ' pts</div>' +
      '<div class="vs">' + esc(report.versionY.name) + ' ' + report.totalY + ' vs ' + esc(report.versionX.name) + ' ' + report.totalX +
      ' total score<br><small style="color:var(--muted)">duel wins ' + report.winsY + ' vs ' + report.winsX +
      ' · ' + report.changedOrders.length + ' of ' + (report.duelCount / 2 * 60) + ' orders changed result</small></div></div>' +
      '<div class="compare-grid"><div><table class="league"><thead><tr><th>Opponent</th><th>' + esc(report.versionX.name) +
      '</th><th>' + esc(report.versionY.name) + '</th><th>Difference</th><th>Changed</th></tr></thead><tbody>' + rows +
      '</tbody></table></div>' +
      '<div><h3 style="margin:0 0 6px;color:var(--muted);font-size:13px;letter-spacing:1px">ORDERS WHERE THE RESULT CHANGED (first 3 of ' + report.changedOrders.length + ')</h3>' +
      '<div class="changed-list">' + changed + '</div></div></div>' +
      '<div class="dev-strip"><code>bid(state) → integer | null</code>' +
      '<span>Developer page: bot interface, add your own bot, JSON export/import of the full duel log with hash check.</span></div>';
    document.getElementById('compare-x').onchange = function (e) { compare.versionX = e.target.value; renderCompare(); };
    document.getElementById('compare-y').onchange = function (e) { compare.versionY = e.target.value; renderCompare(); };
  }

  // ---------------- Developer screen ----------------
  var INTERFACE_CODE = [
    '// A bot is a JS function/module: visible state in, bid or pass out.',
    'const myBot = {',
    "  id: 'my-bot', name: 'My Bot',",
    '  bid(state) {',
    '    // state.order {size, ceiling, cost} · state.capacityLeft (of 24)',
    '    // state.ordersLeft (30..1) · state.leg · state.seat · state.score',
    '    if (state.capacityLeft < state.order.size) return null; // pass',
    '    const bid = state.order.cost + 2;   // integer, > cost, <= ceiling',
    '    return bid <= state.order.ceiling ? bid : null;',
    '  }',
    '};',
    '// Add it: drop a file in game/src/, register its factory in',
    '// bots-reference.js BOT_FACTORIES — or paste a bid function below.'
  ].join('\n');
  function renderDeveloper(statusHtml) {
    var log = engine.runDuel(arena.seed, findBot(arena.botA), findBot(arena.botB));
    document.getElementById('screen-developer').innerHTML =
      '<div class="screen-head"><h2>&lt;/&gt; Developer — bot interface &amp; duel-log JSON</h2>' +
      '<p>exportDuelLogJSON / importDuelLogJSON / verifyDuelReplay in replay-export-import.js</p></div>' +
      '<div class="dev-grid"><div><pre class="code">' + esc(INTERFACE_CODE) + '</pre>' +
      '<label style="display:block;margin-top:10px;color:var(--muted);font-weight:800;font-size:12px;letter-spacing:.8px">TRY A CUSTOM BOT — PASTE A BID FUNCTION BODY</label>' +
      '<textarea class="logbox" id="dev-custom" style="min-height:64px">if (state.capacityLeft &lt; state.order.size) return null;\nreturn Math.min(state.order.ceiling, state.order.cost + 2);</textarea>' +
      '<button class="btn primary" id="dev-add-bot" style="margin-top:8px">Add custom bot to Arena</button>' +
      '<div class="status-line" id="dev-status">' + (statusHtml || '') + '</div></div>' +
      '<div><label style="color:var(--muted);font-weight:800;font-size:12px;letter-spacing:.8px">FULL DUEL LOG — SEED ' +
      esc(log.seed) + ' · HASH ' + esc(log.hash) + ' · ' + log.totalScore[log.bots.A] + '–' + log.totalScore[log.bots.B] + '</label>' +
      '<textarea class="logbox" id="dev-log" style="min-height:190px">' + esc(replayApi.exportDuelLogJSON(log).slice(0, 2600)) + '\n… (export downloads the full log)</textarea>' +
      '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
      '<button class="btn primary" id="dev-export">⬇ Export duel log JSON</button>' +
      '<button class="btn" id="dev-import">⬆ Import pasted log &amp; replay it</button>' +
      '<input type="file" id="dev-file" accept=".json,application/json"></div>' +
      '<div class="status-line" id="dev-import-status"></div></div></div>';
    document.getElementById('dev-export').onclick = function () {
      var blob = new Blob([replayApi.exportDuelLogJSON(log)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'botarena-duel-' + log.seed + '-' + log.hash + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
    };
    function importText(text) {
      var status = document.getElementById('dev-import-status');
      try {
        var imported = replayApi.importDuelLogJSON(text);
        var verdict = replayApi.verifyDuelReplay(imported, function (id) {
          var bots = allBots();
          for (var i = 0; i < bots.length; i++) if (bots[i].id === id) return bots[i];
          return null;
        });
        replay.importedLog = imported;
        replay.seed = imported.seed; replay.botA = imported.bots.A; replay.botB = imported.bots.B; replay.step = 0;
        status.className = 'status-line ok';
        status.textContent = '✓ Imported seed ' + imported.seed + ' hash ' + imported.hash + ' — ' +
          (verdict.ok ? 'replay verified identical. Open the Replay tab.' : verdict.reason);
        renderReplay();
      } catch (err) {
        status.className = 'status-line err';
        status.textContent = '✗ ' + err.message;
      }
    }
    document.getElementById('dev-import').onclick = function () {
      importText(document.getElementById('dev-log').value);
    };
    document.getElementById('dev-file').onchange = function (e) {
      var file = e.target.files[0];
      if (file) file.text().then(importText);
    };
    document.getElementById('dev-add-bot').onclick = function () {
      var status = document.getElementById('dev-status');
      try {
        var body = document.getElementById('dev-custom').value;
        var fn = new Function('state', body);
        var id = 'custom-' + (customBots.length + 1);
        var bot = botsApi.botFromBidFunction(id, 'Custom ' + (customBots.length + 1), fn);
        // Smoke-test the custom bot against the interface before registering.
        engine.runDuel('smoke-test', bot, findBot('sprint'));
        customBots.push(bot);
        arena.botB = id;
        status.className = 'status-line ok';
        status.textContent = '✓ ' + bot.name + ' added and seated as Bot B in the Arena.';
        renderArena();
      } catch (err) {
        status.className = 'status-line err';
        status.textContent = '✗ Custom bot rejected: ' + err.message;
      }
    };
  }

  // ---------------- Tabs + screenshot poses ----------------
  var renderers = {
    arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
    compare: renderCompare, developer: function () { renderDeveloper(''); }
  };
  function showScreen(name) {
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('active', tab.dataset.screen === name);
    });
    document.querySelectorAll('.screen').forEach(function (section) {
      section.classList.toggle('active', section.id === 'screen-' + name);
    });
    renderers[name]();
  }
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.onclick = function () { showScreen(tab.dataset.screen); };
  });

  var params = new URLSearchParams(location.search);
  if (params.get('seed')) { arena.seed = params.get('seed'); replay.seed = params.get('seed'); }
  var shot = params.get('shot');
  if (shot === 'replay') { replay.step = 42; showScreen('replay'); }
  else if (shot === 'leaderboard') showScreen('leaderboard');
  else if (shot === 'compare') showScreen('compare');
  else if (shot === 'developer') showScreen('developer');
  else { arena.step = 42; showScreen('arena'); }
})();
