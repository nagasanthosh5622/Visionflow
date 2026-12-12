// Market Lab scanner: classic conditions from daily history + live order-flow conditions from the tick engine.
// All conditions combine with AND. Daily history/delivery % are SIMULATED until a real end-of-day source is connected.
import { sma, ema, rsi } from "./indicators.js";
import { divergences } from "./orderflow.js";

export const CONDITIONS = [
  { id: "golden", label: "Golden cross (50/200 SMA, last 5 days)", group: "Trend" },
  { id: "death", label: "Death cross (50/200 SMA, last 5 days)", group: "Trend" },
  { id: "above200", label: "Price above 200 EMA", group: "Trend" },
  { id: "below200", label: "Price below 200 EMA", group: "Trend" },
  { id: "rsiOB", label: "RSI(14) ≥", group: "Momentum", param: 70 },
  { id: "rsiOS", label: "RSI(14) ≤", group: "Momentum", param: 30 },
  { id: "near52H", label: "Within % of 52-week high", group: "Range", param: 3 },
  { id: "near52L", label: "Within % of 52-week low", group: "Range", param: 5 },
  { id: "volShock", label: "Volume shocker: RVOL ≥ ×", group: "Volume", param: 2 },
  { id: "delivery", label: "Delivery % ≥", group: "Volume", param: 60 },
  { id: "deltaPos", label: "Positive order-flow delta (today)", group: "Order flow" },
  { id: "deltaNeg", label: "Negative order-flow delta (today)", group: "Order flow" },
  { id: "divBull", label: "Bullish delta divergence (last 30 min)", group: "Order flow" },
  { id: "divBear", label: "Bearish delta divergence (last 30 min)", group: "Order flow" },
  { id: "bigBuy", label: "Big buy trade (last 30 min)", group: "Order flow" },
  { id: "bigSell", label: "Big sell trade (last 30 min)", group: "Order flow" },
];

const dailyCache = new Map();
function dailyMetrics(sym, daily) {
  const key = sym + daily.length + (daily.at(-1) ? daily.at(-1).t : 0); let m = dailyCache.get(sym); if (m && m.key === key) return m;
  const c = daily.map((d) => d.c), s50 = sma(c, 50), s200 = sma(c, 200), e200 = ema(c, 200), r = rsi(c, 14), n = c.length;
  let golden = false, death = false;
  for (let i = Math.max(1, n - 5); i < n; i++) { if (s50[i - 1] <= s200[i - 1] && s50[i] > s200[i]) golden = true; if (s50[i - 1] >= s200[i - 1] && s50[i] < s200[i]) death = true; }
  const last252 = daily.slice(-252), hi52 = Math.max(...last252.map((d) => d.h)), lo52 = Math.min(...last252.map((d) => d.l));
  const avgV = daily.slice(-21, -1).reduce((a, d) => a + d.v, 0) / 20;
  m = { key, golden, death, e200: e200[n - 1], rsi: r[n - 1], hi52, lo52, delivery: daily[n - 1].delivery, lastClose: c[n - 1], avgV, dailyRvol: daily[n - 1].v / avgV };
  dailyCache.set(sym, m); return m;
}
export function scanRow(sym, meta, daily, eng) {
  const dm = dailyMetrics(sym, daily), price = eng && eng.lastPrice ? eng.lastPrice : dm.lastClose;
  const bars5 = eng ? eng.bars(5, 120) : [], bars1 = eng ? eng.bars(1, 400) : [];
  const open = bars1.length ? bars1[0].o : dm.lastClose, tNow = eng ? eng.tLast : 0;
  // RVOL: last 15 minutes of volume vs the average 15-minute volume so far today
  let rvol = null; if (bars1.length >= 30) { const tot = bars1.reduce((a, b) => a + b.v, 0), last15 = bars1.slice(-15).reduce((a, b) => a + b.v, 0); rvol = last15 / ((tot / bars1.length) * 15 || 1); }
  const divs = divergences(bars5, 12).filter((d) => bars5[d.i] && bars5[d.i].t >= tNow - 1800);
  const prints = eng ? eng.prints.filter((p) => p.t >= tNow - 1800) : [];
  return {
    sym, sector: meta.sector, price, chg: (price / dm.lastClose - 1) * 100, rvol, dailyRvol: dm.dailyRvol, delivery: dm.delivery, rsi: dm.rsi, e200: dm.e200,
    pctFromHigh: (dm.hi52 - price) / dm.hi52 * 100, pctFromLow: (price - dm.lo52) / dm.lo52 * 100, golden: dm.golden, death: dm.death,
    delta: eng ? eng.buy - eng.sell : 0, vol: eng ? eng.buy + eng.sell : 0, divBull: divs.some((d) => d.side > 0), divBear: divs.some((d) => d.side < 0),
    bigBuy: prints.some((p) => p.side > 0), bigSell: prints.some((p) => p.side < 0), open,
  };
}
export const TESTS = {
  golden: (r) => r.golden, death: (r) => r.death, above200: (r) => r.price > r.e200, below200: (r) => r.price < r.e200,
  rsiOB: (r, p) => r.rsi >= p, rsiOS: (r, p) => r.rsi <= p, near52H: (r, p) => r.pctFromHigh <= p, near52L: (r, p) => r.pctFromLow <= p,
  volShock: (r, p) => (r.rvol ?? r.dailyRvol) >= p, delivery: (r, p) => r.delivery >= p,
  deltaPos: (r) => r.delta > 0, deltaNeg: (r) => r.delta < 0, divBull: (r) => r.divBull, divBear: (r) => r.divBear, bigBuy: (r) => r.bigBuy, bigSell: (r) => r.bigSell,
};
export function filterRows(rows, filters) { // filters: {id: param|true}
  const act = Object.entries(filters).filter(([id]) => TESTS[id]);
  return rows.filter((r) => act.every(([id, p]) => TESTS[id](r, +p)));
}
