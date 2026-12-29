// Backtest: replays closed candles through the SAME pipeline, risk guard and paper broker used live. Costs: per-order fee, tax on turnover, ATR-based slippage.
import { run } from "../core/pipeline.js";
import { closedOnly } from "../core/tf.js";
import { positionSize } from "../core/sizing.js";
import { checkRisk } from "../risk/guard.js";
import { newAccount, queueOrder, applyCandle, equityOf, openCount, hasPositionOrOrder, unrealised } from "../paper/broker.js";
import { summarize, bucket } from "./stats.js";
/** Decisions for every candle (can be reused across windows). */
export const decide = (candles, daily, settings, market, marketId) => run(closedOnly(candles), daily, settings, market, { marketId, all: true });
/**
 * range = [from, to): only signals whose candle index is inside are taken (indicators still warm up on earlier candles, never on later ones).
 * Open positions at the end are marked but excluded from the trade statistics.
 */
export function simulate({ candles, decisions, settings: s, market, marketId, equity = s.equity, range = [0, Infinity] }) {
  const cs = closedOnly(candles), mk = { [marketId]: market }, a = newAccount(equity, cs[0]?.t ?? 0), byIdx = new Map(decisions.map((d) => [d.index, d])), trades = [], curve = [], skipped = { risk: {}, size: 0 };
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i]; for (const e of applyCandle(a, marketId, c, s, market)) if (e.type === "exit") trades.push(e);
    const d = byIndex(byIdx, i);
    if (d?.fired && i >= range[0] && i < range[1]) {
      const eq = equityOf(a, mk), v = checkRisk({ settings: s, killSwitch: false, market: marketId, account: { equity: eq, dayStartEquity: a.day.startEquity, openCount: openCount(a), hasPositionOrOrder: (m) => hasPositionOrOrder(a, m) } });
      if (!v.ok) skipped.risk[v.code] = (skipped.risk[v.code] || 0) + 1; else { const sz = positionSize({ equity: eq, riskPct: s.riskPct, stopDistance: d.signal.stopDistance, pointValue: market.pointValue, lotSize: market.lotSize }); if (!sz.ok) skipped.size++; else queueOrder(a, { id: d.key, signal: { ...d.signal, qty: sz.qty, lots: sz.lots }, market: marketId }); }
    }
    curve.push({ t: c.closeT, equity: equityOf(a, mk) });
  }
  const inRange = trades.filter((t) => t.openT >= (cs[Math.max(0, Math.min(range[0], cs.length - 1))]?.t ?? 0)), stats = summarize(inRange, curve, equity);
  return { trades: inRange, curve, stats, openAtEnd: Object.keys(a.positions).length, skipped, analysis: { byScore: bucket(inRange, (t) => (t.score >= 85 ? "85+" : t.score >= 70 ? "70-84" : "<70")), bySide: bucket(inRange, (t) => t.side), byExit: bucket(inRange, (t) => t.reason) } };
}
const byIndex = (m, i) => m.get(i);
export function backtest(opts) { const decisions = opts.decisions || decide(opts.candles, opts.daily, opts.settings, opts.market, opts.marketId); return { ...simulate({ ...opts, decisions }), decisions: undefined }; }
/** Fixed rules, split in time: in-sample (first trainFrac) vs out-of-sample (the rest). No parameters are fitted here, so this checks whether the rules behaved differently on data they were not examined on. */
export function splitTest({ candles, daily, settings, market, marketId, trainFrac = 0.7, warmup }) {
  const cs = closedOnly(candles), w = warmup ?? Math.max(settings.emaSlow + 2, settings.volLen), cut = Math.floor(w + (cs.length - w) * trainFrac), decisions = decide(cs, daily, settings, market, marketId);
  const is = simulate({ candles: cs, decisions, settings, market, marketId, range: [w, cut] }), oos = simulate({ candles: cs, decisions, settings, market, marketId, range: [cut, cs.length] });
  return { cut: { index: cut, t: cs[cut]?.t }, inSample: { stats: is.stats, trades: is.trades.length }, outOfSample: { stats: oos.stats, trades: oos.trades.length, curve: oos.curve.filter((_, i) => i >= cut) }, degradation: { avgR: (oos.stats.avgR ?? 0) - (is.stats.avgR ?? 0), winRate: (oos.stats.winRate ?? 0) - (is.stats.winRate ?? 0) } };
}
