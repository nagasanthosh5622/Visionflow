// Build session-aligned higher-timeframe candles from lower-timeframe bars (e.g. Yahoo 60m -> NSE 4H).
// Candle times are UTC seconds of the candle OPEN. A candle is `complete` only once its scheduled end has passed,
// so the engine can never act on a half-formed candle (the main source of repainting).
const IST = 19800, hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
export function buildTF(bars, { open = "09:15", close = "15:30", tfMin = 240 }, now = Date.now() / 1000) {
  const o = hm(open), c = hm(close), out = []; let cur = null;
  for (const b of bars) {
    const loc = b.t + IST, day = Math.floor(loc / 86400), min = Math.floor((loc % 86400) / 60); if (min < o || min >= c) continue;
    const k = Math.floor((min - o) / tfMin), start = o + k * tfMin, end = Math.min(start + tfMin, c), key = day * 100 + k;
    if (!cur || cur.key !== key) { cur = { key, t: day * 86400 + start * 60 - IST, closeT: day * 86400 + end * 60 - IST, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0, n: 1 }; out.push(cur); }
    else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v || 0; cur.n++; }
  }
  return out.map(({ key, ...x }) => ({ ...x, complete: now >= x.closeT })).filter((x) => x.n > 0);
}
/** Daily candles from lower-timeframe bars (same session rules), used for the daily trend filter. */
export const buildDaily = (bars, session, now) => buildTF(bars, { ...session, tfMin: 24 * 60 }, now);
/** Only complete candles. The engine calls this before anything else. */
export const closedOnly = (cs) => cs.filter((x) => x.complete !== false);
