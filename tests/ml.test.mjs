// Cross-checks the browser indicator/order-flow code against the tested Python library (fixtures built from it).
// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as I from "../public/js/ml/indicators.js";
import * as OF from "../public/js/ml/orderflow.js";

const FX = JSON.parse(readFileSync(new URL("./fixture-indicators.json", import.meta.url)));
const FL = JSON.parse(readFileSync(new URL("./fixture-flow.json", import.meta.url)));
const B = FX.bars, E = FX.expected;
const c = B.map((x) => x.c), h = B.map((x) => x.h), l = B.map((x) => x.l), o = B.map((x) => x.o), v = B.map((x) => x.v), day = B.map((x) => x.day);

function same(name, got, want, tol = 1e-6) {
  assert.equal(got.length, want.length, name + " length");
  got.forEach((g, i) => {
    const w = want[i];
    if (w === null) return assert.ok(Number.isNaN(g), `${name}[${i}] should be warm-up NaN, got ${g}`);
    assert.ok(Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)), `${name}[${i}]: ${g} vs ${w}`);
  });
}
test("moving averages", () => {
  same("sma", I.sma(c, 20), E.sma20); same("ema", I.ema(c, 20), E.ema20); same("wma", I.wma(c, 20), E.wma20);
});
test("momentum", () => {
  same("rsi", I.rsi(c, 14), E.rsi14); same("cci", I.cci(h, l, c, 20), E.cci20);
  const m = I.macd(c); for (const k of ["macd", "signal", "hist"]) same("macd." + k, m[k], E.macd[k]);
  const s = I.stoch(h, l, c); same("stoch.k", s.k, E.stoch.k); same("stoch.d", s.d, E.stoch.d);
  const a = I.adx(h, l, c); same("adx", a.adx, E.adx.adx); same("+di", a.plusDI, E.adx.plus_di); same("-di", a.minusDI, E.adx.minus_di);
});
test("volatility and levels", () => {
  same("atr", I.atr(h, l, c, 14), E.atr14);
  const b = I.bollinger(c, 20, 2); for (const k of ["mid", "upper", "lower"]) same("bb." + k, b[k], E.bb[k]);
  const k = I.keltner(h, l, c, 20, 1.5, 10); for (const n of ["mid", "upper", "lower"]) same("keltner." + n, k[n], E.keltner[n]);
  same("supertrend", I.supertrend(h, l, c, 10, 3).line, E.supertrend);
  const p = I.pivotSeries(h, l, c, day, "standard"); for (const n of Object.keys(E.pivots)) same("pivot." + n, p[n], E.pivots[n]);
});
test("volume and transforms", () => {
  same("obv", I.obv(c, v), E.obv); same("cmf", I.cmf(h, l, c, v, 20), E.cmf20); same("rvol", I.rvol(v, 20), E.rvol);
  const w = I.vwap(h, l, c, v, day); for (const n of Object.keys(E.vwap)) same("vwap." + n, w[n], E.vwap[n]);
  same("avwap", I.anchoredVwap(h, l, c, v, 100), E.avwap);
  const ha = I.heikinAshi(o, h, l, c); for (const [a, b] of [["o", "open"], ["h", "high"], ["l", "low"], ["c", "close"]]) same("ha." + a, ha[a], E.ha[b]);
});
test("no look-ahead: every catalog indicator is unchanged when later bars are removed", () => {
  const cut = 200, full = B, part = B.slice(0, cut), ctx = (b) => ({ day: b.map((x) => x.day), anchors: [50] });
  for (const [name, it] of Object.entries(I.CATALOG)) {
    const a = it.run(full, it.params, ctx(full)), p = it.run(part, it.params, ctx(part));
    for (const k of Object.keys(p)) a[k].slice(0, cut).forEach((x, i) => {
      if (Number.isNaN(p[k][i])) return assert.ok(Number.isNaN(x), `${name}.${k}[${i}] warm-up differs`);
      assert.ok(Math.abs(x - p[k][i]) < 1e-6 * Math.max(1, Math.abs(x)), `${name}.${k}[${i}] looks ahead`);
    });
  }
});
test("order flow engine matches the Python engine tick for tick", () => {
  const fb = new OF.FlowBook("X");
  FL.ticks.forEach((t) => fb.onTick(t));
  const bars = fb.bars(5, 200);
  assert.equal(bars.length, FL.bars.length);
  bars.forEach((b, i) => {
    const w = FL.bars[i];
    for (const k of ["t", "o", "h", "l", "c", "buy", "sell", "dmax", "dmin"]) assert.ok(Math.abs(b[k] - w[k]) < 1e-6, `bar ${i}.${k}: ${b[k]} vs ${w[k]}`);
    assert.ok(Math.abs(b.cvd - w.cvd) < 1e-6, `bar ${i}.cvd`);
  });
  assert.equal(fb.buy - fb.sell, FL.summary.delta);
  assert.ok(fb.buy > 0 && fb.sell > 0, "fixture should contain both sides");
});
test("footprint ladder, imbalances and stacked runs match (tick resolution; coarse steps differ only in rounding ties)", () => {
  const fb = new OF.FlowBook("X"); FL.ticks.forEach((t) => fb.onTick(t));
  const bar = fb.bars(5, 200)[FL.fp.index], lv = new Map();
  for (const [p, [s, b]] of bar.levels) lv.set(OF.key(p, 0.05), [s, b]);
  const { imb, stacked } = OF.imbalances(lv, FL.fp.ratio, 1);
  assert.equal(lv.size, FL.fp.levels.length);
  assert.ok(FL.fp.levels.some((w) => w.imb !== 0), "fixture should contain imbalances");
  for (const w of FL.fp.levels) { assert.deepEqual(lv.get(w.p), [w.sell, w.buy], "level " + w.p); assert.equal(imb.get(w.p) || 0, w.imb, "imb " + w.p); }
  assert.deepEqual(stacked.map((x) => [x.side, x.from, x.to, x.n]), FL.fp.stacked.map((x) => [x.side, x.from, x.to, x.n]));
  const coarse = new Map(); for (const [p, [s, b]] of bar.levels) { const k = OF.key(p, 0.5), x = coarse.get(k) || [0, 0]; x[0] += s; x[1] += b; coarse.set(k, x); }
  assert.equal([...coarse.values()].reduce((a, [s, b]) => a + s + b, 0), bar.v, "coarsening conserves volume");
});
test("bucket anchors to the 09:15 IST open", () => {
  const open = Date.parse("2026-12-11T09:15:00+05:30") / 1000;
  assert.equal(OF.bucket(open + 10, 1), open); assert.equal(OF.bucket(open + 301, 5), open + 300); assert.equal(OF.bucket(open + 3601, 60), open + 3600);
});
test("value area, profile nodes, stacked imbalances, divergence", () => {
  assert.deepEqual(Object.values(OF.valueArea(new Map([[100, 5], [101, 20], [102, 50], [103, 20], [104, 5]]))), [102, 102, 103]);
  const { imb, stacked } = OF.imbalances(new Map([[100, [5, 5]], [100.05, [2, 30]], [100.1, [2, 40]], [100.15, [1, 50]], [100.2, [3, 4]]]), 3, 5);
  assert.equal(imb.get(100.05), 1); assert.equal(stacked[0].n, 3); assert.equal(stacked[0].from, 100.05);
  const mk = (t, p, buy, sell) => { const b = new OF.Bar(t, p); b.add(p, buy, 1); b.add(p, sell, -1); return b; };
  const bars = []; let cvd = 0;
  [[100, 50, 10], [101, 50, 10], [102, 50, 10], [103, 50, 10], [104, 50, 10], [105, 5, 30]].forEach(([p, bu, se], i) => { const b = mk(i * 60, p, bu, se); cvd += b.delta; b.cvd = cvd; bars.push(b); });
  assert.deepEqual(OF.divergences(bars, 12).map((d) => [d.i, d.side]), [[5, -1]]); // new high, CVD fell
  const b = new OF.Bar(0, 100); for (let i = 0; i < 40; i++) { b.add(100 + 0.05 * (i % 8), 20 + (i % 8) * 5, 1); b.add(100 + 0.05 * (i % 8), 5, -1); }
  const pr = OF.profile([b], 0.05); assert.ok(pr.val <= pr.poc && pr.poc <= pr.vah);
});
test("DOM tracker: additions, cancellations and an iceberg cue", () => {
  const d = new OF.DomTracker();
  d.update([[100, 500, 3]], [[100.05, 300, 2]]);
  d.update([[100, 400, 3]], [[100.05, 300, 2]]);
  assert.equal(d.bids.get(100).delta, -100);
  for (let i = 0; i < 6; i++) { d.trade(100.05, 400, 1); d.update([[100, 400, 3]], [[100.05, 300, 2]]); }
  assert.equal(d.asks.get(100.05).iceberg, true);
  d.update([[100, 400, 3]], []); assert.equal(d.asks.size, 0);
});

test("psar, donchian, ichimoku, mfi match the Python library", () => {
  const p = I.psar(h, l); same("psar", p.sar, E.psar); same("psar.dir", p.dir, E.psar_dir);
  const d = I.donchian(h, l, 20); for (const k of ["upper", "lower", "mid"]) same("donchian." + k, d[k], E.donchian[k]);
  const k = I.ichimoku(h, l, c); for (const n of ["tenkan", "kijun", "span_a", "span_b", "chikou"]) same("ichimoku." + n, k[n], E.ichimoku[n]);
  same("mfi", I.mfi(h, l, c, v, 14), E.mfi14);
});
test("estimated delta and OHLC profile behave", () => {
  const up = { h: 10, l: 0, c: 10, v: 100 }, dn = { h: 10, l: 0, c: 0, v: 100 }, flat = { h: 5, l: 5, c: 5, v: 50 };
  assert.deepEqual(I.estDelta([up, dn, flat]), [100, -100, 0]);
  const pr = I.ohlcProfile([{ h: 11, l: 9, v: 100 }, { h: 10.5, l: 9.5, v: 300 }, { h: 20, l: 18, v: 10 }], 20);
  assert.ok(pr.poc > 9 && pr.poc < 10.6 && pr.val <= pr.poc && pr.vah >= pr.poc);
});
