import test from "node:test"; import assert from "node:assert/strict";
import { run, volatility, dailyTrendSeries, dailyCheck, dailyTrendAt, blackoutCheck, scoreSignal, COMPONENTS, atr, series, evaluate } from "../engine/core/index.js";
import { makeSettings } from "../engine/config/settings.js"; import { MARKETS } from "../engine/config/markets.js";
const S = makeSettings(), M = MARKETS.NIFTY, near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const candle = (i, c, o = c, range = 4, step = 14400, t0 = 1700000000) => ({ t: t0 + i * step, closeT: t0 + (i + 1) * step, o, h: Math.max(o, c) + range / 2, l: Math.min(o, c) - range / 2, c, v: 0, complete: true });
function controlled(dir = 1) { const c = []; let px = 21000; const push = (o, cl, hi, lo) => c.push({ ...candle(c.length, cl, o), h: hi ?? Math.max(o, cl) + 2, l: lo ?? Math.min(o, cl) - 2 }), ev = () => evaluate(c.slice(), S, M, { all: true }).some((d) => d.fired);
  for (let i = 0; i < 60; i++) { const o = px; px = o - dir * (20 + (i % 3)); push(o, px); } for (let i = 0; i < 40; i++) { const o = px; px = o + dir * 60; push(o, px, dir > 0 ? o + 62 : o + 1, dir > 0 ? o - 1 : o - 62); if (ev()) break; } return c; }
const dailyOf = (cs, kind) => { const out = []; let px = kind === "up" ? 18000 : 24000; for (let i = 0; i < 80; i++) { px += kind === "up" ? 25 : -25; const t = cs[0].t - (80 - i) * 86400; out.push({ t, closeT: t + 86400 - 1, o: px - 5, h: px + 10, l: px - 10, c: px, complete: true }); } return out; };

test("volatility label: Compressed / Normal / Expanded against the 100-candle median ATR%", () => {
  const mk = (n, rng) => Array.from({ length: n }, (_, i) => candle(i, 20000 + (i % 2), 20000, rng)); const base = mk(150, 40);
  let v = volatility(base, S); assert.equal(v[149].label, "Normal"); near(v[149].ratio, 1, 1e-2); assert.equal(v[50].label, "Unknown");
  const big = base.concat(Array.from({ length: 30 }, (_, i) => candle(150 + i, 20000 + (i % 2), 20000, 120))); v = volatility(big, S); assert.equal(v.at(-1).label, "Expanded");
  const small = base.concat(Array.from({ length: 60 }, (_, i) => candle(150 + i, 20000 + (i % 2), 20000, 8))); v = volatility(small, S); assert.equal(v.at(-1).label, "Compressed");
});
test("volatility ratio equals ATR% / median(ATR% over 100)", () => {
  const cs = Array.from({ length: 160 }, (_, i) => candle(i, 20000 + ((i * 37) % 90), 20000, 30 + ((i * 13) % 50))), a = atr(cs, 14), v = volatility(cs, S, a), pct = cs.map((x, i) => (a[i] / x.c) * 100), w = pct.slice(160 - 100).sort((x, y) => x - y);
  near(v[159].ratio, pct[159] / ((w[49] + w[50]) / 2), 1e-12);
});
test("daily filter: aligned passes, opposed blocks, and a daily candle that closes after the decision is never used", () => {
  const c = controlled(1), idx = evaluate(c, S, M, { all: true }).find((x) => x.fired).index, bar = c[idx];
  let ok = run(c.slice(0, idx + 1), dailyOf(c, "up"), S, M, { all: true }).find((x) => x.index === idx); assert.equal(ok.fired, true); assert.equal(ok.filters.daily.trend, "bullish");
  const bad = run(c.slice(0, idx + 1), dailyOf(c, "down"), S, M, { all: true }).find((x) => x.index === idx); assert.equal(bad.blocked.code, "DAILY");
  const ds = dailyTrendSeries(dailyOf(c, "up"), S), last = ds.candles.at(-1); assert.equal(dailyTrendAt(ds, last.closeT - 1), dailyTrendAt(ds, ds.candles.at(-2).closeT)); assert.equal(dailyTrendAt(ds, ds.candles[0].closeT - 1), null);
  assert.equal(dailyCheck(ds, "long", last.closeT, "off").ok, true); assert.equal(dailyCheck(ds, "short", last.closeT, "not_against").ok, false);
  assert.equal(dailyCheck(dailyTrendSeries([], S), "long", 1, "aligned").ok, false);
});
test("blackout windows block when they overlap the order time; edges behave", () => {
  const T = Date.parse("2027-02-01T10:30:00+05:30") / 1000, w = [{ start: "2027-02-01T10:00+05:30", end: "2027-02-01T11:00+05:30", label: "RBI policy" }];
  assert.equal(blackoutCheck(w, T, 240).ok, false); assert.match(blackoutCheck(w, T, 240).msg, /RBI policy/);
  assert.equal(blackoutCheck(w, Date.parse("2027-02-01T11:00+05:30") / 1000, 240).ok, true); // window ended exactly at close
  const at = (x) => Date.parse(`2027-02-01T${x}+05:30`) / 1000;
  assert.equal(blackoutCheck(w, at("07:00"), 240).ok, false); // order window 07:00-11:00 overlaps 10:00-11:00
  assert.equal(blackoutCheck(w, at("05:30"), 240).ok, true); // order window 05:30-09:30 ends before the blackout
  assert.equal(blackoutCheck(w, at("06:00"), 240).ok, true); // 06:00-10:00 only touches the blackout start, no overlap
  assert.equal(blackoutCheck([], T, 240).ok, true);
  assert.throws(() => makeSettings({ blackouts: [{ start: "2027-02-02T10:00+05:30", end: "2027-02-01T10:00+05:30" }] }), /blackout/);
});
test("score: bounded 0-100, itemised, sums to the total, rewards stronger setups", () => {
  const base = { side: "long", candle: { h: 110, l: 100, c: 108 }, emaS: 104, emaSlope5: 3, atr: 4, gapAtr: 0.2, gapAtrLimit: 2.25, convictionAtr: 0.35, daily: { ok: true, trend: "bullish", msg: "Daily trend is bullish" }, vol: { label: "Normal", ratio: 1 }, size: { lots: 2, actualRisk: 9000 }, budget: 10000 };
  const a = scoreSignal(base); assert.ok(a.score > 0 && a.score <= 100); near(a.score, Math.round((a.items.reduce((s, x) => s + x.pts, 0) / a.assessedMax) * 100), 1e-9); assert.equal(a.items.length, Object.keys(COMPONENTS).length); assert.ok(a.items.every((x) => x.why.length > 10));
  const weak = scoreSignal({ ...base, candle: { h: 110, l: 100, c: 105 }, emaS: 104.6, vol: { label: "Expanded", ratio: 1.6 }, daily: { ok: true, trend: "neutral", msg: "Daily trend is neutral" }, gapAtr: 2 }); assert.ok(weak.score < a.score);
  const off = scoreSignal({ ...base, daily: { ok: true, trend: "off", msg: "Daily confirmation is off" } }); assert.equal(off.items.find((x) => x.key === "daily").assessed, false); assert.equal(off.assessedMax, 75); assert.match(off.note, /scaled/);
  assert.equal(scoreSignal({ ...base, candle: { h: 100, l: 100, c: 100 } }).score >= 0, true);
});
test("pipeline: min score gate blocks with a reason; fired signals carry score, label and reasons", () => {
  const c = controlled(1), d = run(c, dailyOf(c, "up"), S, M, { marketId: "NIFTY", all: true }).find((x) => x.fired); assert.ok(d, "fired"); assert.ok(d.signal.score >= S.minScore); assert.ok(d.signal.reasons.some((r) => /Daily trend/.test(r))); assert.ok(["Unknown", "Normal", "Compressed", "Expanded"].includes(d.signal.volatility));
  const strict = makeSettings({ minScore: 100 }), g = run(c, dailyOf(c, "up"), strict, M, { all: true }).find((x) => x.index === d.index); assert.equal(g.blocked.code, "SCORE"); assert.equal(g.fired, false); assert.equal(g.signal, undefined);
  const bo = makeSettings({ blackouts: [{ start: new Date((d.barCloseT - 60) * 1000).toISOString(), end: new Date((d.barCloseT + 60) * 1000).toISOString(), label: "test" }] }); assert.equal(run(c, dailyOf(c, "up"), bo, M, { all: true }).find((x) => x.index === d.index).blocked.code, "BLACKOUT");
  assert.equal(run(c, dailyOf(c, "up"), makeSettings({ dailyMode: "off" }), M, { all: true }).find((x) => x.index === d.index).filters.daily.trend, "off");
});
test("pipeline stays non-repainting with daily data and filters", () => {
  let x = 7; const r = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5), cs = []; let px = 20000;
  for (let i = 0; i < 600; i++) { const o = px * (1 + r() * 0.003), c = o * (1 + r() * 0.012), t = 1700000000 + i * 14400; cs.push({ t, closeT: t + 14400, o, h: Math.max(o, c) * 1.002, l: Math.min(o, c) * 0.998, c, complete: true }); px = c; }
  const daily = []; for (let i = 0; i < 100; i++) { const sl = cs.slice(i * 6, i * 6 + 6); if (sl.length < 6) break; daily.push({ t: sl[0].t, closeT: sl[5].closeT, o: sl[0].o, h: Math.max(...sl.map((y) => y.h)), l: Math.min(...sl.map((y) => y.l)), c: sl[5].c, complete: true }); }
  const lenient = makeSettings({ minScore: 0, dailyMode: "off" }), cfgs = [S, lenient, makeSettings({ dailyMode: "not_against", minScore: 30 })];
  for (const cfg of cfgs) { const ref = run(cs, daily, cfg, M, { all: true }); assert.ok(ref.length > 5);
    for (const n of [150, 300, 450]) { const cut = cs.slice(0, n), pre = run(cut, daily.filter((d) => d.closeT <= cut.at(-1).closeT), cfg, M, { all: true }), want = ref.filter((d) => d.index < n); assert.deepEqual(JSON.parse(JSON.stringify(pre)), JSON.parse(JSON.stringify(want)), "prefix " + n); } }
});
