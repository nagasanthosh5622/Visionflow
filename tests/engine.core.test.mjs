import test from "node:test"; import assert from "node:assert/strict";
import { ema, rma, atr, buildTF, closedOnly, positionSize, evaluate, series, judge, signalKey } from "../engine/core/index.js";
import { makeSettings, settingsFromEnv, DEFAULTS } from "../engine/config/settings.js";
import { MARKETS } from "../engine/config/markets.js";
const S = makeSettings(), M = MARKETS.NIFTY, near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
// deterministic pseudo-random walk of candles on a 4H grid (IST sessions), all complete
function walk(n, seed = 1, drift = 0) { let x = seed, px = 20000; const r = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5), out = [];
  for (let i = 0; i < n; i++) { const o = px * (1 + r() * 0.004), c = o * (1 + r() * 0.012 + drift), h = Math.max(o, c) * (1 + Math.abs(r()) * 0.004), l = Math.min(o, c) * (1 - Math.abs(r()) * 0.004), t = 1700000000 + i * 14400; out.push({ t, closeT: t + 14400, o, h, l, c, v: 0, complete: true }); px = c; } return out; }

test("ema and rma use TradingView seeding (SMA of the first n values)", () => {
  const e = ema([1, 2, 3, 4, 5], 3); assert.ok(Number.isNaN(e[1])); near(e[2], 2); near(e[3], 3); near(e[4], 4);
  const r = rma([2, 4, 6, 8], 2); near(r[1], 3); near(r[2], 4.5); near(r[3], 6.25);
});
test("atr: first true range is high-low, later ones include gaps", () => {
  const b = [{ h: 10, l: 8, c: 9 }, { h: 12, l: 11, c: 11.5 }, { h: 13, l: 12, c: 12.5 }]; const a = atr(b, 2); near(a[1], 2.5); near(a[2], (2.5 * 1 + 1.5) / 2);
});
test("buildTF: NSE 4H candles are session-aligned and only complete after their end", () => {
  const day = Math.floor(1700000000 / 86400) * 86400, at = (h, m) => day + h * 3600 + m * 60 - 19800, bars = [[9, 15], [10, 15], [11, 15], [12, 15], [13, 15], [14, 15], [15, 15], [8, 0], [16, 0]].map(([h, m], i) => ({ t: at(h, m), o: 100 + i, h: 110 + i, l: 90 + i, c: 101 + i, v: 10 }));
  const c = buildTF(bars, { open: "09:15", close: "15:30", tfMin: 240 }, at(23, 0)); assert.equal(c.length, 2);
  assert.equal(c[0].t, at(9, 15)); assert.equal(c[0].closeT, at(13, 15)); assert.equal(c[0].n, 4); assert.equal(c[0].o, 100); assert.equal(c[0].c, 104); assert.equal(c[0].h, 113); assert.equal(c[0].l, 90);
  assert.equal(c[1].t, at(13, 15)); assert.equal(c[1].closeT, at(15, 30)); assert.equal(c[1].n, 3);
  const mid = buildTF(bars, { open: "09:15", close: "15:30", tfMin: 240 }, at(14, 0)); assert.deepEqual(mid.map((x) => x.complete), [true, false]); assert.equal(closedOnly(mid).length, 1);
  const early = buildTF(bars, { open: "09:15", close: "15:30", tfMin: 240 }, at(13, 14)); assert.equal(closedOnly(early).length, 0);
});
test("sizing: floors to whole lots, rejects zero, no float surprises", () => {
  let r = positionSize({ equity: 1000000, riskPct: 1, stopDistance: 100, pointValue: 1, lotSize: 50 }); assert.equal(r.qty, 100); assert.equal(r.lots, 2); assert.equal(r.actualRisk, 10000);
  r = positionSize({ equity: 1000000, riskPct: 1, stopDistance: 130, pointValue: 1, lotSize: 50 }); assert.equal(r.lots, 1); // raw 76.9 units -> 1 lot of 50
  r = positionSize({ equity: 100000, riskPct: 1, stopDistance: 400, pointValue: 1, lotSize: 75 }); assert.equal(r.ok, false); assert.equal(r.qty, 0); assert.match(r.reason, /Rejected/);
  assert.equal(positionSize({ equity: 0, riskPct: 1, stopDistance: 1, pointValue: 1, lotSize: 1 }).ok, false); assert.equal(positionSize({ equity: 1e6, riskPct: 1, stopDistance: NaN, pointValue: 1, lotSize: 1 }).ok, false);
  r = positionSize({ equity: 1e6, riskPct: 0.3, stopDistance: 10, pointValue: 1, lotSize: 100 }); assert.equal(r.lots, 3); // 3000/10 = 300 units exactly
});
test("settings: validation lists problems; env overrides", () => {
  assert.throws(() => makeSettings({ riskPct: 9, emaFast: 40 }), /riskPct.*emaFast must be smaller/s); assert.equal(settingsFromEnv({ ENGINE_RISK_PCT: "0.5", ENGINE_KILL_SWITCH: "1" }).riskPct, 0.5); assert.equal(settingsFromEnv({ ENGINE_KILL_SWITCH: "true" }).killSwitch, true);
});
// build a controlled series: gentle downtrend, then a strong up candle that flips the EMAs
function controlled() { const c = []; let px = 21000, t = 1700000000; const push = (o, cl, hi, lo) => { c.push({ t, closeT: t + 14400, o, h: hi ?? Math.max(o, cl) + 2, l: lo ?? Math.min(o, cl) - 2, c: cl, v: 0, complete: true }); t += 14400; px = cl; };
  for (let i = 0; i < 60; i++) push(px, px - 20 - (i % 3), undefined, undefined);
  for (let i = 0; i < 40; i++) { const o = px; push(o, o + 60, o + 62, o - 1); if (evaluate(c.slice(), S, M, { marketId: "NIFTY", all: true }).some((d) => d.fired)) break; }
  return c; }
test("a long signal fires with correct stop, target and size", () => {
  const c = controlled(), d = evaluate(c, S, M, { marketId: "NIFTY", all: true }).find((x) => x.fired); assert.ok(d, "expected a fired signal"); const g = d.signal, b = c[d.index];
  assert.equal(g.side, "long"); assert.ok(b.c >= (b.h + b.l) / 2); near(g.entry, b.c); near(g.stopDistance, 1.4 * g.atr); near(g.entry - g.stop, g.stopDistance); near(g.target - g.entry, 2 * g.stopDistance);
  assert.equal(g.qty % M.lotSize, 0); assert.ok(g.qty > 0); assert.ok(g.riskAmount <= S.equity * S.riskPct / 100 + 1e-6); assert.equal(g.key, signalKey("NIFTY", 240, b.closeT, "long")); assert.ok(g.reasons.length >= 4);
});
test("an opening gap over 2.25 ATR blocks the signal", () => {
  const c = controlled(), idx = evaluate(c, S, M, { all: true }).find((x) => x.fired).index, ind = series(c, S); const gap = 2.3 * ind.atr[idx - 1];
  const o = c.map((x) => ({ ...x })); o[idx].o = o[idx - 1].c + gap; o[idx].l = Math.min(o[idx].l, o[idx].o - 1); const d = evaluate(o, S, M, { all: true }).find((x) => x.index === idx); assert.equal(d.fired, false); assert.equal(d.blocked.code, "GAP");
  const ok = c.map((x) => ({ ...x })); ok[idx].o = ok[idx - 1].c + 2.1 * ind.atr[idx - 1]; assert.notEqual(evaluate(ok, S, M, { all: true }).find((x) => x.index === idx)?.blocked?.code, "GAP");
});
test("close in the lower half or without the 0.35 ATR buffer blocks the flip", () => {
  const c = controlled(), idx = evaluate(c, S, M, { all: true }).find((x) => x.fired).index, b = c[idx];
  let o = c.map((x) => ({ ...x })); o[idx].h = b.c + 100; o[idx].l = b.c - 5; assert.equal(evaluate(o, S, M, { all: true }).find((x) => x.index === idx)?.blocked?.code, "HALF");
  // BUFFER rule on hand-set indicator values: ATR 10, EMA30 100 -> bull close must exceed 103.5
  const cs = [{ t: 0, closeT: 1, o: 100, h: 101, l: 99, c: 100, complete: true }, { t: 1, closeT: 2, o: 100, h: 104, l: 100, c: 103, complete: true }], ind = { emaF: [99, 101], emaS: [100, 100], atr: [10, 10] };
  assert.equal(judge(cs, ind, 1, S, M).blocked.code, "BUFFER"); cs[1].c = 103.6; cs[1].h = 104; assert.equal(judge(cs, ind, 1, S, M).fired, true); cs[1].c = 103.5; assert.equal(judge(cs, ind, 1, S, M).blocked.code, "BUFFER");
});
test("shorts mirror longs", () => {
  const c = controlled(), flip = c.map((x) => ({ ...x, o: 42000 - x.o, c: 42000 - x.c, h: 42000 - x.l, l: 42000 - x.h })), d = evaluate(flip, S, M, { all: true }).find((x) => x.fired); assert.ok(d); assert.equal(d.signal.side, "short"); assert.ok(d.signal.stop > d.signal.entry && d.signal.target < d.signal.entry);
});
test("a signal that sizes to zero lots is rejected with a reason", () => {
  const c = controlled(), tiny = makeSettings({ equity: 20000 }), d = evaluate(c, tiny, M, { all: true }).find((x) => x.blocked?.code === "SIZE"); assert.ok(d); assert.equal(d.fired, false); assert.equal(d.size.qty, 0);
});
test("no repainting: decisions on a prefix equal the decisions on the full history", () => {
  for (const seed of [1, 2, 3]) { const full = walk(500, seed), ref = evaluate(full, S, M, { all: true }); assert.ok(ref.length > 3, "need some flips");
    for (const n of [80, 150, 260, 400]) { const pre = evaluate(full.slice(0, n), S, M, { all: true }), want = ref.filter((d) => d.index < n); assert.deepEqual(JSON.parse(JSON.stringify(pre)), JSON.parse(JSON.stringify(want)), `seed ${seed} prefix ${n}`); } }
});
test("the still-forming candle is never evaluated", () => {
  const c = controlled(), idx = evaluate(c, S, M, { all: true }).find((x) => x.fired).index, cut = c.slice(0, idx + 1); assert.ok(evaluate(cut, S, M)?.fired); cut[idx] = { ...cut[idx], complete: false }; assert.equal(evaluate(cut, S, M)?.fired ?? false, false);
});
