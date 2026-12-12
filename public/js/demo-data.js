// DEMO DATA ONLY. Replace with a licensed market-data feed (e.g. Kite Connect) via a Cloud Function.
const SYMBOLS = [
  ["RELIANCE", "Energy", 2900], ["TCS", "IT", 4000], ["HDFCBANK", "Banking", 1650], ["INFY", "IT", 1750],
  ["ICICIBANK", "Banking", 1250], ["SBIN", "Banking", 820], ["BHARTIARTL", "Telecom", 1500], ["ITC", "FMCG", 440],
  ["LT", "Infra", 3600], ["AXISBANK", "Banking", 1150], ["MARUTI", "Auto", 12500], ["SUNPHARMA", "Pharma", 1800],
  ["TATAMOTORS", "Auto", 980], ["TATASTEEL", "Metals", 160], ["WIPRO", "IT", 560], ["ONGC", "Energy", 270],
  ["NTPC", "Power", 380], ["ADANIENT", "Infra", 2500], ["BAJFINANCE", "NBFC", 7000], ["TITAN", "Consumer", 3500],
  ["HINDUNILVR", "FMCG", 2400], ["COALINDIA", "Metals", 450], ["DRREDDY", "Pharma", 6200], ["ZOMATO", "Internet", 260],
];

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function hash(str) { let h = 7; for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

export function genCandles(symbol, n = 90) {
  const meta = SYMBOLS.find((s) => s[0] === symbol) || SYMBOLS[0];
  const r = rng(hash(symbol));
  let price = meta[2] * (0.85 + r() * 0.1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = price;
    const drift = (r() - 0.46) * 0.025;
    const c = o * (1 + drift);
    const h = Math.max(o, c) * (1 + r() * 0.01);
    const l = Math.min(o, c) * (1 - r() * 0.01);
    const vol = Math.round(1e5 + r() * 9e5);
    const buyShare = Math.min(0.9, Math.max(0.1, 0.5 + drift * 12 + (r() - 0.5) * 0.2));
    const buy = Math.round(vol * buyShare);
    out.push({ o, h, l, c, vol, buy, sell: vol - buy, delta: buy - (vol - buy) });
    price = c;
  }
  let cvd = 0;
  out.forEach((k) => { cvd += k.delta; k.cvd = cvd; });
  return out;
}

export function buildScanRows() {
  return SYMBOLS.map(([sym, sector]) => {
    const k = genCandles(sym, 60);
    const last = k[k.length - 1], prev = k[k.length - 2];
    const avgVol = k.slice(-21, -1).reduce((a, b) => a + b.vol, 0) / 20;
    const hi52 = Math.max(...k.map((x) => x.h));
    return {
      sym, sector, price: last.c,
      chg: ((last.c - prev.c) / prev.c) * 100,
      volX: last.vol / avgVol,
      delta: last.delta,
      cvdUp: last.cvd > k[k.length - 11].cvd,
      nearHigh: (last.c / hi52) * 100,
      delivery: 30 + (hash(sym) % 45),
    };
  });
}
export { SYMBOLS };
