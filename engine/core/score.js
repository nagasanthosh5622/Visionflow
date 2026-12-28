// Signal score 0-100 with an itemised explanation. Weights are heuristics, not statistical findings: they exist to rank and explain
// setups, and the backtest (phase 4) is where you check whether a higher score actually helped on your data.
export const COMPONENTS = { conviction: 25, daily: 25, volatility: 20, trend: 15, cleanliness: 10, riskFit: 5 };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export function scoreSignal({ side, candle, emaS, emaSlope5, atr, gapAtr, gapAtrLimit, convictionAtr, daily, vol, size, budget }) {
  const dir = side === "long" ? 1 : -1, items = [], add = (k, pts, why, assessed = true) => items.push({ key: k, max: COMPONENTS[k], pts: assessed ? +pts.toFixed(1) : 0, assessed, why });
  const range = candle.h - candle.l, pos = range > 0 ? (side === "long" ? (candle.c - candle.l) / range : (candle.h - candle.c) / range) : 0.5, over = (dir * (candle.c - emaS)) / atr;
  const halfPts = clamp((pos - 0.5) / 0.5) * 10, bufPts = clamp((over - convictionAtr) / 1) * 15;
  add("conviction", halfPts + bufPts, `Close at ${(pos * 100).toFixed(0)}% of the candle range (${halfPts.toFixed(1)}/10) and ${over.toFixed(2)} ATR beyond EMA30 (${bufPts.toFixed(1)}/15)`);
  if (daily.trend === "off" || daily.trend === "unknown") add("daily", 0, daily.msg, false); else add("daily", daily.ok ? (daily.trend === (side === "long" ? "bullish" : "bearish") ? 25 : 10) : 0, daily.msg);
  if (vol.label === "Unknown") add("volatility", 0, "Not enough history to label volatility", false); else add("volatility", { Normal: 20, Compressed: 10, Expanded: 8 }[vol.label], `Volatility is ${vol.label} (ATR% is ${vol.ratio.toFixed(2)}x its median): ${vol.label === "Normal" ? "full marks" : vol.label === "Compressed" ? "breakouts from quiet markets often fail to follow through" : "stops are wide and moves are less predictable"}`);
  const al = clamp((dir * emaSlope5) / atr / 1) * 15; add("trend", al, `EMA30 moved ${(dir * emaSlope5 / atr).toFixed(2)} ATR in the signal's direction over the last 5 candles`);
  add("cleanliness", (1 - clamp(gapAtr / gapAtrLimit)) * 10, `Opening gap is ${gapAtr.toFixed(2)} ATR of a ${gapAtrLimit} ATR limit (smaller is cleaner)`);
  add("riskFit", clamp(size.actualRisk / budget) * 5, `${size.lots} lot(s) use ${((size.actualRisk / budget) * 100).toFixed(0)}% of the risk budget`);
  const got = items.reduce((a, x) => a + x.pts, 0), possible = items.filter((x) => x.assessed).reduce((a, x) => a + x.max, 0), score = possible ? Math.round((got / possible) * 100) : 0;
  return { score, items, assessedMax: possible, note: items.some((x) => !x.assessed) ? "Some components could not be assessed and are left out; the score is scaled to what was assessed." : "" };
}
