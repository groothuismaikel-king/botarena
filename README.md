# BotArena — bid low enough to win, high enough to profit

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/groothuismaikel-king/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/groothuismaikel-king/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A replayable sealed-bid duel arena for autonomous bots. Two bots contest
**30 delivery orders** (1–5 capacity units each, price ceiling 8–28 points,
cost 3 points/unit), then the **same 30 orders are played again with seats
swapped**. Each bot starts each leg with **24 capacity units**. On every
order both bots submit one hidden integer bid or pass; a bid counts only if
it is above cost, at or below the ceiling, and the bot's remaining capacity
covers the order. **Lowest valid bid wins** (ties go to seat A — fixed seat
priority, shown in the UI); the winner spends capacity and earns
`bid − cost`. Higher total score over both legs wins the duel; equal is a
draw. An order with no valid bid goes to nobody.

## Open it

Static files under `game/`, no build step, no network requests, no external
fonts or scripts. Open `game/index.html` in desktop Chrome, or serve it:

```sh
node serve.ts        # http://localhost:8080
```

## The five screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back through all 60 orders with both sealed bids revealed, the
   winner, capacity bars, running score and a 60-order timeline.
2. **Replay** — open any finished duel from its seed, step every order, read
   why it was won or lost. Seed and short duel-log hash are shown large, and
   the screen re-runs the duel from the seed live to prove the log is
   identical (determinism check).
3. **Leaderboard** — round-robin of all 6 built-in bots: every pair, both
   seat orders, 3 seeds = 90 duels / 5,400 sealed orders, with W/D/L, league
   points (3 per win, 1 per draw) and average score.
4. **Version comparison** — bot version X vs Y (default Taktik v1 → v2)
   against the same three opponents on the same seeds: score difference per
   opponent plus the list of orders whose result changed.
5. **Developer** — the bot interface, a paste-a-bid-function custom bot, and
   JSON export/import of the full duel log (import verifies the log hash and
   replays it).

## Reference bots (all deterministic)

- **Sprint** — volume: bids cost+1 on everything; burns capacity for +1s.
- **Marge** — margin: passes thin orders, asks for most of the headroom.
- **Taktik v2** — adaptive: prices capacity against orders left; spends late.
- **Taktik v1** — the old fixed-markup version, kept for comparison.
- **Zufall-fix** — seeded pseudo-random bids (same seed, same "random").
- **Sparsam** — small orders and fat margin only.

## Bot interface — add your own bot

A bot is a JavaScript function/module that receives the visible state and
returns one integer bid, or `null` / `'pass'`:

```js
const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  bid(state) {
    // state.order        { size, ceiling, cost }  cost = 3 * size
    // state.capacityLeft your capacity this leg (starts at 24)
    // state.ordersLeft   orders left this leg, including this one (30..1)
    // state.leg, state.seat ('A'|'B'), state.hasSeatPriority, state.score
    // state.seed, state.botId, state.orderIndex
    if (state.capacityLeft < state.order.size) return null; // pass
    const bid = state.order.cost + 2;
    return bid <= state.order.ceiling ? bid : null;
  }
};
```

The opponent's bid and capacity are hidden. To ship a bot in the app, add
its factory to `BOT_FACTORIES` in `game/src/bots-reference.js`; or paste a
bid-function body on the Developer screen to try one immediately.

## Determinism & duel logs

Orders depend only on the seed; bots are pure functions of visible state
(Zufall-fix derives its stream from seed+leg+order, never `Math.random`).
Same seed + same two bots ⇒ byte-identical duel log, verified by its short
hash (`duelLogHash`). `exportDuelLogJSON` / `importDuelLogJSON` /
`verifyDuelReplay` live in `game/src/replay-export-import.js`; import rejects
a log whose hash does not match its contents.

## Source layout

- `game/src/engine-duel-rules.js` — orders, bid validity, resolution, duel log + hash
- `game/src/bots-reference.js` — bot interface + 6 reference bots
- `game/src/leaderboard-round-robin.js` — league table (W/D/L, 3/1 points, average)
- `game/src/compare-versions.js` — version comparison + changed orders
- `game/src/replay-export-import.js` — JSON log export/import, replay verification
- `game/src/ui-arena-screens.js` — the five screens, driven by the engine
- `game/src/arena.css` — arena styling
- `tests/engine.test.mjs` — 67 engine checks: `node tests/engine.test.mjs`
- `main.ts` — hands in `game/`, `screenshots/`, `dossier.json` to `/output`

No real money, tokens, wallets, payments or sign-in anywhere in the app.
MIT licensed (see `LICENSE`). No third-party libraries.

---

<sub>Entered on [make.fun](https://make.fun/?ref=dfj529tr&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
