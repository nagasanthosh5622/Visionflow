// Mock market for the landing page. EVERYTHING here is simulated demo data (no live feed); the UI says so.
export const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
export const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// sym, name, price, % change vs previous close, decimals, group, per-tick volatility
const RAW = [
  ["NIFTY", "NIFTY 50", 24512.4, 0.42, 2, "idx", 0.00035], ["SENSEX", "SENSEX", 80650.3, 0.38, 2, "idx", 0.00035],
  ["BANKNIFTY", "BANK NIFTY", 52840.2, 0.61, 2, "idx", 0.0005], ["SPX", "S&P 500", 6120.5, -0.18, 2, "idx", 0.0003],
  ["NDX", "NASDAQ 100", 21980.4, -0.34, 2, "idx", 0.0004], ["GIFTNIFTY", "GIFT NIFTY", 24560, 0.47, 2, "idx", 0.0004],
  ["FTSE", "FTSE 100", 8420.3, 0.12, 2, "idx", 0.0003], ["USDINR", "USD/INR", 84.62, 0.05, 3, "fx", 0.00012],
  ["BTCUSD", "BTC/USD", 97480, 1.24, 0, "crypto", 0.0009], ["CRUDE", "Crude Oil", 71.35, -0.82, 2, "com", 0.0006],
  ["GOLD", "Gold", 2655.4, 0.27, 2, "com", 0.0003], ["NATGAS", "Natural Gas", 3.412, 1.9, 3, "com", 0.0012],
  ["COPPER", "Copper", 4.118, -0.45, 3, "com", 0.0006], ["RELIANCE", "Reliance Industries", 1292.6, 0.74, 2, "stk", 0.0006],
  ["HDFCBANK", "HDFC Bank", 1768.2, -0.21, 2, "stk", 0.0005], ["TCS", "Tata Consultancy", 4120.5, 0.33, 2, "stk", 0.0005],
  ["INFY", "Infosys", 1889.7, 0.58, 2, "stk", 0.0005],
];
export const MKT = new Map(RAW.map(([sym, name, px, chg, dec, kind, vol]) => [sym, { sym, name, px, prev: px / (1 + chg / 100), dec, kind, vol, dir: 0 }]));
export const get = (s) => MKT.get(s);
export const chg = (s) => { const m = MKT.get(s); return (m.px / m.prev - 1) * 100; };
export const fmt = (s, v = MKT.get(s).px) => { const d = MKT.get(s).dec; return v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }); };
export const fmtPct = (p) => (p >= 0 ? "+" : "") + p.toFixed(2) + "%";

const subs = new Set();
export const onTick = (f) => (subs.add(f), () => subs.delete(f));
let timer = null, rand = Math.random;
export function startTicks(ms = 1400) {
  if (timer) return;
  timer = setInterval(() => {
    const touched = [];
    for (const m of MKT.values()) {
      if (rand() > 0.45) continue;
      const old = m.px; m.px = old * (1 + (rand() - 0.5) * 2 * m.vol * 3); m.dir = Math.sign(m.px - old); touched.push(m.sym);
    }
    subs.forEach((f) => f(touched));
  }, ms);
}
export const stopTicks = () => { clearInterval(timer); timer = null; };

// Deterministic history that ends at the current price. Returns {v:[...], labels:[...]}.
export const TFS = { "1D": { n: 78, vol: 0.0012, label: (i, n) => { const m = 555 + Math.round((i / (n - 1)) * 375); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; } },
  "1W": { n: 70, vol: 0.0025, label: (i, n) => `Day ${1 + Math.floor((i / n) * 5)}` }, "1M": { n: 66, vol: 0.004, label: (i, n) => `Day ${1 + Math.floor((i / n) * 22)}` },
  "1Y": { n: 120, vol: 0.011, label: (i, n) => `Week ${1 + Math.floor((i / n) * 52)}` } };
const cache = new Map();
export function series(sym, tf) {
  const k = sym + tf, m = MKT.get(sym), T = TFS[tf]; let c = cache.get(k);
  if (!c) {
    const r = rng(hashStr(k)), v = new Array(T.n); let x = 0; const w = [0];
    for (let i = 1; i < T.n; i++) { x += (r() - 0.5) * 2 * T.vol + (tf === "1Y" ? 0.0012 : 0); w.push(x); }
    const target = tf === "1D" ? m.px / m.prev - 1 : tf === "1W" ? 0.012 : tf === "1M" ? 0.03 : 0.16;
    for (let i = 0; i < T.n; i++) v[i] = 1 + w[i] - (w[T.n - 1] - target) * (i / (T.n - 1)); // pin the final move to the period's return
    c = { rel: v, labels: v.map((_, i) => T.label(i, T.n)) }; cache.set(k, c);
  }
  const last = c.rel[c.rel.length - 1], v = c.rel.map((x) => (x / last) * m.px); // rescale so the last point is the live price
  return { v, labels: c.labels, change: (v[v.length - 1] / v[0] - 1) * 100 };
}
