// Phase 1 signal rules. Pure functions over CLOSED candles: candle i is only judged after it has closed, using data up to and including i.
import { ema, atr } from "./indicators.js";
import { closedOnly } from "./tf.js";
import { positionSize } from "./sizing.js";
export const RULES_VERSION = "1";
export const signalKey = (market, tfMin, barCloseT, side) => `${market}|${tfMin}|${barCloseT}|${side}|v${RULES_VERSION}`;
/** Indicator series for a candle array. */
export function series(candles, s) { const c = candles.map((x) => x.c); return { emaF: ema(c, s.emaFast), emaS: ema(c, s.emaSlow), atr: atr(candles, s.atrLen) }; }
/**
 * Judge candle i. Returns null when there is no EMA flip, otherwise a decision:
 *  { fired: true, signal } or { fired: false, blocked: {code, msg}, side }.
 * Flip: EMAfast crosses EMAslow on this closed candle (previous diff <= 0 and now > 0, or the reverse).
 * Conviction (bull): close in the upper half of the candle AND close > EMAslow + convictionAtr x ATR. Bear is the mirror.
 * Gap guard: |open - previous close| > gapAtr x ATR measured on the previous candle (known before the open).
 */
export function judge(candles, ind, i, s, market, equity = s.equity) {
  if (i < 1 || ![ind.emaF[i], ind.emaS[i], ind.emaF[i - 1], ind.emaS[i - 1], ind.atr[i], ind.atr[i - 1]].every(Number.isFinite)) return null;
  const d = ind.emaF[i] - ind.emaS[i], p = ind.emaF[i - 1] - ind.emaS[i - 1], side = p <= 0 && d > 0 ? "long" : p >= 0 && d < 0 ? "short" : null; if (!side) return null;
  const b = candles[i], mid = (b.h + b.l) / 2, a = ind.atr[i], base = { side, t: b.t, barCloseT: b.closeT, close: b.c, atr: a };
  const block = (code, msg) => ({ fired: false, ...base, blocked: { code, msg } });
  const gap = Math.abs(b.o - candles[i - 1].c);
  if (gap > s.gapAtr * ind.atr[i - 1]) return block("GAP", `Opening gap ${(gap / ind.atr[i - 1]).toFixed(2)} ATR exceeds ${s.gapAtr} ATR`);
  if (b.h === b.l) return block("NO_RANGE", "Candle has no range");
  const buf = s.convictionAtr * a;
  if (side === "long") { if (!(b.c >= mid)) return block("HALF", "Close is in the lower half of the candle"); if (!(b.c > ind.emaS[i] + buf)) return block("BUFFER", `Close is not ${s.convictionAtr} ATR above EMA${s.emaSlow}`); }
  else { if (!(b.c <= mid)) return block("HALF", "Close is in the upper half of the candle"); if (!(b.c < ind.emaS[i] - buf)) return block("BUFFER", `Close is not ${s.convictionAtr} ATR below EMA${s.emaSlow}`); }
  const dir = side === "long" ? 1 : -1, entry = b.c, stopDistance = s.stopAtr * a, stop = entry - dir * stopDistance, target = entry + dir * s.rr * stopDistance;
  const size = positionSize({ equity, riskPct: s.riskPct, stopDistance, pointValue: market.pointValue, lotSize: market.lotSize });
  const reasons = [`EMA${s.emaFast} crossed ${side === "long" ? "above" : "below"} EMA${s.emaSlow} on a closed candle`, `Close in the ${side === "long" ? "upper" : "lower"} half of the candle`, `Close ${(Math.abs(b.c - ind.emaS[i]) / a).toFixed(2)} ATR ${side === "long" ? "above" : "below"} EMA${s.emaSlow} (needs ${s.convictionAtr})`, `Opening gap ${(gap / ind.atr[i - 1]).toFixed(2)} ATR (limit ${s.gapAtr})`];
  if (!size.ok) return { fired: false, ...base, blocked: { code: "SIZE", msg: size.reason }, size };
  return { fired: true, ...base, signal: { ...base, entry, stop, target, stopDistance, rr: s.rr, size, qty: size.qty, lots: size.lots, riskAmount: size.actualRisk, reasons } };
}
/**
 * Evaluate the last CLOSED candle of a market. Incomplete candles are dropped first.
 * Pass `all: true` to get decisions for every candle (backtesting).
 */
export function evaluate(rawCandles, s, market, { marketId = "MKT", equity = s.equity, all = false } = {}) {
  const candles = closedOnly(rawCandles); if (candles.length < s.emaSlow + 2) return all ? [] : null; const ind = series(candles, s), out = [];
  for (let i = all ? 1 : candles.length - 1; i < candles.length; i++) { const d = judge(candles, ind, i, s, market, equity); if (d) { d.market = marketId; d.key = signalKey(marketId, s.timeframeMin, d.barCloseT, d.side); if (d.signal) { d.signal.key = d.key; d.signal.market = marketId; } d.index = i; out.push(d); } }
  return all ? out : out[0] || null;
}
