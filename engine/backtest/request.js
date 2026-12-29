// Backtest request handling shared by the API route and tests. Only whitelisted settings can be changed by a request.
import { makeSettings } from "../config/settings.js";
import { MARKETS } from "../config/markets.js";
import { buildTF, buildDaily } from "../core/tf.js";
import { backtest, splitTest } from "./backtest.js";
import { walkForward } from "./walkforward.js";
const ALLOWED = { riskPct: [0.1, 5], stopAtr: [0.5, 5], rr: [0.5, 6], convictionAtr: [0, 2], gapAtr: [0.5, 10], minScore: [0, 100], slippageAtr: [0, 1], equity: [100000, 1e9] };
export function parseQuery(q) {
  const market = String(q.market || "NIFTY"); if (!MARKETS[market]) return { error: "unknown market" }; const mode = String(q.mode || "single"); if (!["single", "split", "walkforward"].includes(mode)) return { error: "mode must be single, split or walkforward" };
  const over = {}; for (const [k, [lo, hi]] of Object.entries(ALLOWED)) if (q[k] !== undefined && q[k] !== "") { const v = Number(q[k]); if (!Number.isFinite(v) || v < lo || v > hi) return { error: `${k} must be between ${lo} and ${hi}` }; over[k] = v; }
  if (q.dailyMode !== undefined) { if (!["aligned", "not_against", "off"].includes(q.dailyMode)) return { error: "bad dailyMode" }; over.dailyMode = q.dailyMode; }
  for (const k of ["feeOrder", "feeTaxPct"]) if (q[k] !== undefined && q[k] !== "") { const v = Number(q[k]); if (!(v >= 0 && v <= 1000)) return { error: k + " out of range" }; }
  const fees = {}; if (q.feeOrder !== undefined && q.feeOrder !== "") fees.perOrder = Number(q.feeOrder); if (q.feeTaxPct !== undefined && q.feeTaxPct !== "") fees.taxPct = Number(q.feeTaxPct); if (Object.keys(fees).length) over.fees = fees;
  try { return { market, mode, settings: makeSettings(over) }; } catch (e) { return { error: e.message }; }
}
export async function runBacktest(query, fetchBars, now = Math.floor(Date.now() / 1000)) {
  const p = parseQuery(query); if (p.error) return { status: 400, body: { ok: false, error: p.error } };
  const { market, mode, settings } = p, mk = MARKETS[market], [intra, dly] = await Promise.all([fetchBars(market, "intraday"), fetchBars(market, "daily")]);
  const candles = buildTF(intra, { ...mk.session, tfMin: settings.timeframeMin }, now).filter((c) => c.complete), daily = dly.map((b) => ({ t: b.t, closeT: b.t + 86400, o: b.o, h: b.h, l: b.l, c: b.c, complete: true }));
  if (candles.length < 200) return { status: 422, body: { ok: false, error: `Only ${candles.length} 4H candles available; need at least 200 for a meaningful test` } };
  const args = { candles, daily, settings, market: mk, marketId: market }, meta = { market, mode, candles: candles.length, from: candles[0].t, to: candles.at(-1).closeT, source: "Yahoo delayed 60m, aggregated to 4H", settings: { riskPct: settings.riskPct, stopAtr: settings.stopAtr, rr: settings.rr, convictionAtr: settings.convictionAtr, dailyMode: settings.dailyMode, minScore: settings.minScore, fees: settings.fees, slippageAtr: settings.slippageAtr, equity: settings.equity } };
  const slim = (r) => ({ ...r, curve: r.curve ? thin(r.curve) : undefined, trades: r.trades?.slice(-200) });
  if (mode === "single") return { status: 200, body: { ok: true, meta, result: slim(backtest(args)) } };
  if (mode === "split") { const r = splitTest(args); r.outOfSample.curve = thin(r.outOfSample.curve); return { status: 200, body: { ok: true, meta, result: r } }; }
  const wf = walkForward(args); return { status: 200, body: { ok: true, meta, result: { ...wf, trades: wf.trades.slice(-200) } } };
}
const thin = (c, n = 300) => (c.length <= n ? c : c.filter((_, i) => i % Math.ceil(c.length / n) === 0 || i === c.length - 1));
