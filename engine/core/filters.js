// Phase 2 filters. Every function only looks at candles that had CLOSED at or before the decision time.
import { ema, atr, median } from "./indicators.js";
/** Daily trend per daily candle: 1 bullish (fast>slow and close>slow), -1 bearish (mirror), 0 neutral. */
export function dailyTrendSeries(daily, s) { const d = daily.filter((x) => x.complete !== false), c = d.map((x) => x.c), f = ema(c, s.emaFast), sl = ema(c, s.emaSlow);
  return { candles: d, trend: d.map((x, i) => (!Number.isFinite(sl[i]) ? null : f[i] > sl[i] && x.c > sl[i] ? 1 : f[i] < sl[i] && x.c < sl[i] ? -1 : 0)) }; }
/** Trend of the last daily candle whose close time is <= decisionT. null when there is not enough daily history. */
export function dailyTrendAt(ds, decisionT) { let lo = 0, hi = ds.candles.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ds.candles[m].closeT <= decisionT) { k = m; lo = m + 1; } else hi = m - 1; } return k < 0 ? null : ds.trend[k]; }
export const DAILY_NAME = { 1: "bullish", [-1]: "bearish", 0: "neutral" };
/** @returns {{ok:boolean, trend:string, msg:string}} */
export function dailyCheck(ds, side, decisionT, mode) {
  if (mode === "off") return { ok: true, trend: "off", msg: "Daily confirmation is off" };
  const t = dailyTrendAt(ds, decisionT); if (t === null) return { ok: false, trend: "unknown", msg: "Not enough daily history to confirm the trend" };
  const want = side === "long" ? 1 : -1, name = DAILY_NAME[t], ok = mode === "aligned" ? t === want : t !== -want;
  return { ok, trend: name, msg: ok ? `Daily trend is ${name}, ${t === want ? "agrees with" : "does not oppose"} the ${side}` : `Daily trend is ${name}; a ${side} needs ${mode === "aligned" ? "a " + (want > 0 ? "bullish" : "bearish") + " daily trend" : "a daily trend that is not " + (want > 0 ? "bearish" : "bullish")}` };
}
/** ATR% (ATR / close x 100) per candle and its ratio to the median of the last `volLen` ATR% values (current included). */
export function volatility(candles, s, atrArr = atr(candles, s.atrLen)) {
  const pct = candles.map((x, i) => (Number.isFinite(atrArr[i]) ? (atrArr[i] / x.c) * 100 : NaN));
  return candles.map((_, i) => { if (i + 1 < s.volLen) return { label: "Unknown", ratio: NaN, atrPct: pct[i] }; const w = pct.slice(i + 1 - s.volLen, i + 1); if (w.some((v) => !Number.isFinite(v))) return { label: "Unknown", ratio: NaN, atrPct: pct[i] };
    const r = pct[i] / median(w); return { label: r < s.volLow ? "Compressed" : r > s.volHigh ? "Expanded" : "Normal", ratio: r, atrPct: pct[i] }; });
}
/** Blackout windows: a signal is blocked when the window overlaps the time the order would go in, [barCloseT, barCloseT + one candle). */
export function blackoutCheck(windows, barCloseT, tfMin) {
  const a = barCloseT, b = barCloseT + tfMin * 60;
  for (const w of windows || []) { const ws = Date.parse(w.start) / 1000, we = Date.parse(w.end) / 1000; if (ws < b && we > a) return { ok: false, label: w.label || "blackout", msg: `Inside news blackout "${w.label || "blackout"}"` }; }
  return { ok: true, msg: "No blackout window" };
}
