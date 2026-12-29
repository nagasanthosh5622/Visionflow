// Walk-forward: repeatedly (1) pick the best parameters on a TRAIN window, (2) trade them on the next unseen TEST window, then roll forward.
// Parameters are chosen using only candles before the test window starts. The stitched test windows are the honest result.
import { makeSettings } from "../config/settings.js";
import { closedOnly } from "../core/tf.js";
import { decide, simulate } from "./backtest.js";
import { summarize } from "./stats.js";
export const DEFAULT_GRID = { ema: [[10, 30], [8, 21], [12, 34]], stopAtr: [1, 1.4, 1.8], convictionAtr: [0.2, 0.35, 0.5], rr: [1.5, 2, 3] };
const combos = (g) => g.ema.flatMap(([f, sl]) => g.stopAtr.flatMap((st) => g.convictionAtr.flatMap((c) => g.rr.map((rr) => ({ emaFast: f, emaSlow: sl, stopAtr: st, convictionAtr: c, rr })))));
export function walkForward({ candles, daily, settings, market, marketId, grid = DEFAULT_GRID, trainBars = 400, testBars = 150, minTrades = 10 }) {
  const cs = closedOnly(candles), warm = 130, list = combos(grid), cache = list.map((p) => { const st = makeSettings({ ...settings, ...p }); return { p, st, dec: decide(cs, daily, st, market, marketId) }; });
  const windows = [], testTrades = []; let testCurve = [];
  for (let s0 = warm; s0 + trainBars + testBars <= cs.length; s0 += testBars) {
    const tr = [s0, s0 + trainBars], te = [s0 + trainBars, s0 + trainBars + testBars]; let best = null;
    for (const c of cache) { const r = simulate({ candles: cs.slice(0, te[0]), decisions: c.dec.filter((d) => d.index < te[0]), settings: c.st, market, marketId, range: tr }); if (r.stats.trades < minTrades) continue; const score = r.stats.avgR; if (!best || score > best.score) best = { c, score, trades: r.stats.trades }; }
    const chosen = best?.c ?? cache.find((c) => c.p.emaFast === settings.emaFast && c.p.emaSlow === settings.emaSlow && c.p.stopAtr === settings.stopAtr && c.p.convictionAtr === settings.convictionAtr && c.p.rr === settings.rr) ?? cache[0];
    const test = simulate({ candles: cs.slice(0, te[1]), decisions: chosen.dec.filter((d) => d.index < te[1]), settings: chosen.st, market, marketId, range: te });
    windows.push({ train: { from: cs[tr[0]].t, to: cs[tr[1] - 1].t, bars: trainBars, bestAvgR: best?.score ?? null, trades: best?.trades ?? 0 }, test: { from: cs[te[0]].t, to: cs[te[1] - 1].t, bars: testBars, stats: test.stats }, params: chosen.p, fellBack: !best }); testTrades.push(...test.trades); testCurve = testCurve.concat(test.curve.slice(te[0]));
  }
  const oos = summarize(testTrades, testCurve, settings.equity), isAvg = windows.filter((w) => w.train.bestAvgR !== null).map((w) => w.train.bestAvgR), isMean = isAvg.length ? isAvg.reduce((a, b) => a + b, 0) / isAvg.length : null;
  return { windows, outOfSample: oos, inSampleAvgR: isMean, efficiency: isMean && oos.avgR !== null ? oos.avgR / isMean : null, paramChanges: windows.slice(1).filter((w, i) => JSON.stringify(w.params) !== JSON.stringify(windows[i].params)).length, combos: list.length, trades: testTrades,
    note: windows.length < 3 ? "Fewer than 3 windows fit in the available history, so this walk-forward is only indicative." : "" };
}
