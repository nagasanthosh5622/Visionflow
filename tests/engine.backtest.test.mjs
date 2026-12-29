import test from "node:test"; import assert from "node:assert/strict";
import { summarize, wilson, maxDrawdown, bucket } from "../engine/backtest/stats.js";
import { backtest, simulate, decide, splitTest } from "../engine/backtest/backtest.js";
import { walkForward } from "../engine/backtest/walkforward.js";
import { runBacktest, parseQuery } from "../engine/backtest/request.js";
import { makeSettings } from "../engine/config/settings.js"; import { MARKETS } from "../engine/config/markets.js";
const M = MARKETS.NIFTY, near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
// regime-switching random walk on the 4H grid with a matching daily series
function data(n = 900, seed = 5) { let x = seed; const r = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5), cs = []; let px = 20000, drift = 0;
  for (let i = 0; i < n; i++) { if (i % 60 === 0) drift = r() * 0.006; const o = px * (1 + r() * 0.002), c = o * (1 + r() * 0.01 + drift), t = 1600000000 + i * 14400; cs.push({ t, closeT: t + 14400, o, h: Math.max(o, c) * (1 + Math.abs(r()) * 0.003), l: Math.min(o, c) * (1 - Math.abs(r()) * 0.003), c, v: 0, complete: true }); px = c; }
  const daily = []; for (let i = 0; i + 6 <= n; i += 6) { const s = cs.slice(i, i + 6); daily.push({ t: s[0].t, closeT: s[5].closeT, o: s[0].o, h: Math.max(...s.map((y) => y.h)), l: Math.min(...s.map((y) => y.l)), c: s[5].c, complete: true }); } return { cs, daily }; }
const S = makeSettings({ dailyMode: "off", minScore: 0 });

test("stats: win rate, profit factor, average R, drawdown and Wilson interval on known trades", () => {
  const trades = [{ net: 3000, R: 2, fees: 10 }, { net: -1500, R: -1, fees: 10 }, { net: -1500, R: -1, fees: 10 }, { net: 3000, R: 2, fees: 10 }], curve = [100, 103, 101.5, 100, 103].map((e, i) => ({ t: i, equity: e * 1000 }));
  const s = summarize(trades, curve, 100000); assert.equal(s.trades, 4); assert.equal(s.winRate, 50); near(s.profitFactor, 2); near(s.avgR, 0.5); near(s.avgWinR, 2); near(s.avgLossR, -1); assert.equal(s.netPnl, 3000); assert.equal(s.longestLosingStreak, 2); near(s.returnPct, 3); near(s.maxDrawdown, 3000); near(s.maxDrawdownPct, (3000 / 103000) * 100);
  assert.ok(s.warnings.some((w) => /Only 4 trades/.test(w))); const [lo, hi] = wilson(5, 10); assert.ok(lo > 0.23 && lo < 0.24 && hi > 0.76 && hi < 0.77); assert.deepEqual(wilson(0, 0), [0, 0]);
  assert.equal(summarize([{ net: 5, R: 1, fees: 0 }], [], 0).profitFactorInfinite, true); assert.equal(summarize([], []).winRate, null); assert.deepEqual(maxDrawdown([{ equity: 1 }, { equity: 2 }, { equity: 1 }]), { maxDrawdown: 1, maxDrawdownPct: 50 });
  const b = bucket([{ net: 1, R: 1, score: 1 }, { net: -1, R: -1, score: 1 }], () => "a"); assert.equal(b.a.winRate, 50);
});
test("backtest: trades enter at the next open, size by risk, and 2R targets pay about +2R before costs", () => {
  const { cs, daily } = data(), z = makeSettings({ dailyMode: "off", minScore: 0, slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 } }), r = backtest({ candles: cs, daily, settings: z, market: M, marketId: "NIFTY" });
  assert.ok(r.stats.trades >= 5, "enough trades: " + r.stats.trades); for (const t of r.trades) { assert.ok(["stop", "target", "stop_gap", "target_gap"].includes(t.reason)); assert.equal(t.qty % M.lotSize, 0); if (t.reason === "target") near(t.R, 2, 1e-6); if (t.reason === "stop") near(t.R, -1, 1e-6); assert.ok(t.closeT > t.openT); }
  const first = r.trades[0], dec = decide(cs, daily, z, M, "NIFTY").find((d) => d.fired && d.key === first.key); const next = cs.find((c) => c.t >= dec.barCloseT); assert.equal(first.openT, next.t, "filled on the candle after the signal"); assert.ok(r.curve.length === cs.length);
});
test("costs reduce results one-for-one: net = gross - fees, and slippage hurts", () => {
  const { cs, daily } = data(), free = makeSettings({ dailyMode: "off", minScore: 0, slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 } }), paid = makeSettings({ dailyMode: "off", minScore: 0, slippageAtr: 0, fees: { perOrder: 50, taxPct: 0 } }), slip = makeSettings({ dailyMode: "off", minScore: 0, slippageAtr: 0.2, fees: { perOrder: 0, taxPct: 0 } });
  const a = backtest({ candles: cs, daily, settings: free, market: M, marketId: "NIFTY" }), b = backtest({ candles: cs, daily, settings: paid, market: M, marketId: "NIFTY" }), c = backtest({ candles: cs, daily, settings: slip, market: M, marketId: "NIFTY" });
  assert.equal(b.stats.trades, a.stats.trades); for (const t of b.trades) near(t.fees, 100, 1e-9); near(b.stats.netPnl, a.stats.netPnl - 100 * a.stats.trades, 1e-4 * a.stats.trades); assert.ok(c.stats.netPnl < a.stats.netPnl);
});
test("backtest has no lookahead: trades that closed inside a prefix are identical when the history is longer", () => {
  const { cs, daily } = data(), full = backtest({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY" }), n = 600, cut = cs[n - 1].closeT, pre = backtest({ candles: cs.slice(0, n), daily: daily.filter((d) => d.closeT <= cut), settings: S, market: M, marketId: "NIFTY" });
  const key = (t) => JSON.stringify([t.key, t.openT, t.closeT, +t.entry.toFixed(6), +t.exit.toFixed(6), t.reason, t.qty]); const a = pre.trades.map(key), b = full.trades.filter((t) => t.closeT <= cut).map(key); assert.ok(a.length >= 3); assert.deepEqual(a, b);
});
test("position sizing compounds with equity and respects one position at a time", () => {
  const { cs, daily } = data(), r = backtest({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY" }); for (let i = 1; i < r.trades.length; i++) assert.ok(r.trades[i].openT >= r.trades[i - 1].closeT, "no overlapping positions"); const risks = r.trades.map((t) => (t.qty * Math.abs(t.entry - t.stop) * M.pointValue) / 1e6); assert.ok(Math.max(...risks) < 0.05);
});
test("in-sample vs out-of-sample split: disjoint signal windows, both reported", () => {
  const { cs, daily } = data(), r = splitTest({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY", trainFrac: 0.7 }), all = backtest({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY" });
  assert.ok(r.cut.index > 300 && r.cut.index < cs.length); assert.ok(r.inSample.trades + r.outOfSample.trades >= all.stats.trades - 2 && r.inSample.trades + r.outOfSample.trades <= all.stats.trades + 2); assert.ok(r.inSample.trades > 0 && r.outOfSample.trades > 0);
  assert.equal(typeof r.degradation.avgR, "number");
  const dec = decide(cs, daily, S, M, "NIFTY"), oos = simulate({ candles: cs, decisions: dec, settings: S, market: M, marketId: "NIFTY", range: [r.cut.index, cs.length] }); assert.ok(oos.trades.every((t) => t.openT >= cs[r.cut.index].t));
});
test("walk-forward: windows roll without overlap, params come from training only, results are stitched from test windows", () => {
  const { cs, daily } = data(1300, 9), small = { ema: [[10, 30], [8, 21]], stopAtr: [1.4], convictionAtr: [0.35], rr: [2, 3] }, w = walkForward({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY", grid: small, trainBars: 400, testBars: 150, minTrades: 5 });
  assert.ok(w.windows.length >= 4); for (let i = 0; i < w.windows.length; i++) { const x = w.windows[i]; assert.ok(x.train.to < x.test.from); if (i) { assert.equal(x.test.from, w.windows[i - 1].test.to + 14400); assert.ok(x.test.from > w.windows[i - 1].test.to); } }
  assert.equal(w.combos, 4); assert.equal(w.outOfSample.trades, w.windows.reduce((s, x) => s + x.test.stats.trades, 0)); assert.ok(w.windows.every((x) => [8, 10].includes(x.params.emaFast)));
  const prefix = walkForward({ candles: cs.slice(0, 1000), daily: daily.filter((d) => d.closeT <= cs[999].closeT), settings: S, market: M, marketId: "NIFTY", grid: small, trainBars: 400, testBars: 150, minTrades: 5 });
  prefix.windows.forEach((x, i) => assert.deepEqual(x.params, w.windows[i].params, "a window's chosen params never depend on later data")); assert.deepEqual(w, walkForward({ candles: cs, daily, settings: S, market: M, marketId: "NIFTY", grid: small, trainBars: 400, testBars: 150, minTrades: 5 }), "deterministic");
});
test("request handling: validation, whitelist, size limits and the three modes", async () => {
  assert.equal(parseQuery({ market: "X" }).error, "unknown market"); assert.match(parseQuery({ riskPct: "50" }).error, /riskPct/); assert.match(parseQuery({ mode: "x" }).error, /mode/); assert.match(parseQuery({ dailyMode: "x" }).error, /dailyMode/); assert.match(parseQuery({ feeOrder: "-1" }).error, /feeOrder/); assert.equal(parseQuery({ emaFast: "3" }).settings.emaFast, 10, "non-whitelisted settings are ignored");
  const { cs } = data(2500, 3), IST = 19800, bars = []; for (const c of cs) for (let h = 0; h < 4; h++) bars.push({ t: c.t + h * 3600, o: c.o, h: c.h, l: c.l, c: c.c, v: 0 });
  // session-aligned hourly bars so buildTF produces candles: use 7 bars/day starting 09:15 IST over many days
  const hourly = [], day0 = Math.floor(1600000000 / 86400); let px = 20000, x = 11; const r = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5), daily = [];
  for (let d = 0; d < 700; d++) { const dayNo = day0 + d; if ([0, 6].includes(new Date(dayNo * 864e5).getUTCDay())) continue; const o0 = px; for (let h = 0; h < 7; h++) { const t = dayNo * 86400 + (555 + h * 60) * 60 - IST, o = px, c = o * (1 + r() * 0.006 + (Math.floor(d / 50) % 2 ? 0.0008 : -0.0006)); hourly.push({ t, o, h: Math.max(o, c) * 1.001, l: Math.min(o, c) * 0.999, c, v: 0 }); px = c; } daily.push({ t: dayNo * 86400 - IST + 4 * 3600, o: o0, h: Math.max(o0, px) * 1.002, l: Math.min(o0, px) * 0.998, c: px, v: 0 }); }
  const fetchBars = async (id, kind) => (kind === "intraday" ? hourly : daily), now = hourly.at(-1).t + 86400;
  for (const mode of ["single", "split", "walkforward"]) { const res = await runBacktest({ market: "NIFTY", mode }, fetchBars, now); assert.equal(res.status, 200, mode + JSON.stringify(res.body).slice(0, 200)); assert.equal(res.body.ok, true); assert.equal(res.body.meta.mode, mode); assert.ok(res.body.meta.candles > 900); }
  assert.equal((await runBacktest({ market: "NIFTY" }, async () => [], now)).status, 422); assert.equal((await runBacktest({ market: "ZZ" }, fetchBars, now)).status, 400);
});
