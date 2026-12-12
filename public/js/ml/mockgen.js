// Deterministic mock market: a believable order book + trade stream, used when no live feed is connected
// (and in tests). It emits the same tick shape a broker adapter would: {t, ltp, vol, bids, asks}, so the order-flow
// engine classifies trades from the book exactly as it does on live data. SIMULATED: not real prices.
export const TICK = 0.05;
// [symbol, sector, price, typical print size (shares/lots)]
export const UNIVERSE = [
  ["NIFTY-FUT", "Index", 24500, 150], ["BANKNIFTY-FUT", "Index", 52000, 60],
  ["RELIANCE", "Energy", 2900, 70], ["TCS", "IT", 4000, 30], ["HDFCBANK", "Banking", 1650, 110], ["INFY", "IT", 1750, 80],
  ["ICICIBANK", "Banking", 1250, 120], ["SBIN", "Banking", 820, 200], ["BHARTIARTL", "Telecom", 1500, 70], ["ITC", "FMCG", 440, 300],
  ["LT", "Infra", 3600, 40], ["AXISBANK", "Banking", 1150, 110], ["MARUTI", "Auto", 12500, 10], ["SUNPHARMA", "Pharma", 1800, 60],
  ["TATAMOTORS", "Auto", 980, 150], ["TATASTEEL", "Metals", 160, 700], ["WIPRO", "IT", 560, 200], ["ONGC", "Energy", 270, 400],
  ["NTPC", "Power", 380, 350], ["ADANIENT", "Infra", 2500, 50], ["BAJFINANCE", "NBFC", 7000, 20], ["TITAN", "Consumer", 3500, 35],
  ["HINDUNILVR", "FMCG", 2400, 45], ["COALINDIA", "Metals", 450, 300], ["DRREDDY", "Pharma", 6200, 15], ["ZOMATO", "Internet", 260, 600],
];
export const SECTOR = Object.fromEntries(UNIVERSE.map((u) => [u[0], u[1]]));

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const r2 = (x) => Math.round(x * 100) / 100;
export function niceStep(price) { // ladder row height for the footprint: ~0.012% of price, rounded to a tradable-looking step
  const raw = price * 0.00012;
  return [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25].find((s) => s >= raw) || 25;
}

export class SymGen {
  constructor(sym, price, liq, seed = 1) {
    this.sym = sym; this.liq = liq; this.r = rng(hashStr(sym) ^ seed); this.u = Math.max(1, Math.round(price * 2e-5 / TICK)); // ticks per price unit
    this.bidT = Math.round(price / TICK); this.vol = 0; this.bias = 0; this.t = 0; this.ice = null; this.open = price; this.base = 2; this.sessionStart = 0;
    this.bids = Array.from({ length: 10 }, () => this._size()); this.asks = Array.from({ length: 10 }, () => this._size());
  }
  _size() { return Math.max(10, Math.round(this.liq * 3 * Math.exp(gauss(this.r) * 0.7))); }
  get askT() { return this.bidT + this.u; }
  book() {
    const bids = [], asks = [], u = this.u, ls = this.liq * 2;
    for (let i = 0; i < 10; i++) {
      bids.push([r2((this.bidT - i * u) * TICK), this.bids[i], Math.max(1, Math.round(this.bids[i] / ls))]);
      asks.push([r2((this.askT + i * u) * TICK), this.asks[i], Math.max(1, Math.round(this.asks[i] / ls))]);
    }
    return { bids, asks };
  }
  intensity(t) { // trades/second, busier at the open and the close
    const m = Math.max(0, (t - this.sessionStart) / 60);
    return this.base * (1 + 1.3 * Math.exp(-m / 25) + 1.0 * Math.exp(-(375 - m) / 25));
  }
  // advance to time t and return one tick (the trade that happened at t)
  step(t) {
    const r = this.r, u = this.u;
    this.bias += -0.002 * this.bias + 0.02 * gauss(r); this.bias = Math.max(-1, Math.min(1, this.bias));
    if (!this.ice && r() < 0.0025 && Math.abs(this.bias) > 0.35) { // a hidden order absorbing the move
      const side = this.bias < 0 ? "bid" : "ask";
      this.ice = { side, disp: this.liq * 4, hidden: this.liq * (120 + Math.round(r() * 120)), price: side === "bid" ? this.bidT : this.askT };
    }
    let buy = r() < 0.5 + 0.3 * this.bias;
    if (this.ice) { const atBest = this.ice.price === (this.ice.side === "bid" ? this.bidT : this.askT); if (!atBest) this.ice = null; else if (r() < 0.75) buy = this.ice.side === "ask"; }
    let q = Math.max(1, Math.round(this.liq * Math.exp(gauss(r) * 0.8)));
    const block = r() < 0.015; if (block) q *= 20 + Math.floor(r() * 25); // block print: sweeps several levels
    const arr = buy ? this.asks : this.bids, hitsIce = this.ice && ((buy && this.ice.side === "ask") || (!buy && this.ice.side === "bid"));
    let px;
    if (hitsIce) {
      q = Math.min(q, this.ice.disp); px = r2((buy ? this.askT : this.bidT) * TICK);
      this.ice.hidden -= q; arr[0] = this.ice.disp; // the displayed size refills after every hit
      if (this.ice.hidden <= 0) this.ice = null;
    } else {
      px = r2((buy ? this.askT : this.bidT) * TICK);
      if (!block) q = Math.min(q, arr[0] + (r() < 0.05 ? arr[1] : 0));
      arr[0] -= q;
      const moves = block ? 1 + Math.floor(r() * 3) : arr[0] <= 0 || r() < 0.06 ? 1 : 0; // a broken level (or a sweep) moves price
      for (let m = 0; m < moves; m++) {
        const same = buy ? this.asks : this.bids, opp = buy ? this.bids : this.asks;
        same.shift(); same.push(this._size()); opp.unshift(this._size()); opp.pop();
        this.bidT += buy ? u : -u;
      }
    }
    for (let k = 0; k < 2; k++) { const a = r() < 0.5 ? this.bids : this.asks, i = Math.floor(r() * 10); a[i] = Math.max(10, Math.round(a[i] * (0.7 + 0.65 * r()))); } // adds / cancels
    this.vol += q; this.t = t;
    const { bids, asks } = this.book();
    return { t, ltp: px, vol: this.vol, bids, asks };
  }
}

// Generate `seconds` of ticks starting at t0, calling emit(tick) for each. Returns the end time.
export function run(gen, t0, seconds, emit, rate = null) {
  let t = t0; const end = t0 + seconds;
  while (t < end) { const lam = rate || gen.intensity(t); t += -Math.log(gen.r() || 1e-9) / lam; if (t >= end) break; emit(gen.step(t)); }
  return end;
}

// ---- daily history for the scanner and the 1D chart (simulated) -------------------------------------------------
export function weekdayStart(nowMs = Date.now(), back = 0) { // epoch seconds of 09:15 IST on the latest weekday, `back` weekdays earlier
  const IST = 19800; let day = Math.floor((nowMs / 1000 + IST) / 86400);
  const wd = (d) => (((d + 4) % 7) + 7) % 7; // 0 = Sunday for epoch day d (1970-01-01 was a Thursday)
  const prev = (d) => { do d--; while (wd(d) === 0 || wd(d) === 6); return d; };
  while (wd(day) === 0 || wd(day) === 6) day--;
  for (let i = 0; i < back; i++) day = prev(day);
  return day * 86400 + 9 * 3600 + 15 * 60 - IST;
}
export function genDaily(sym, price, days = 300, seed = 1, endStart = weekdayStart()) {
  const r = rng(hashStr(sym) ^ (seed * 7919)), out = []; let p = price * (0.75 + r() * 0.15), t = endStart;
  const stamps = []; for (let i = 0; i < days; i++) { t = weekdayStart(endStart * 1000, i + 1); stamps.push(t); }
  stamps.reverse();
  let trend = 0; const base = 1e5 + r() * 9e5;
  for (const ts of stamps) {
    trend += -0.05 * trend + 0.004 * gauss(r);
    const o = p, c = o * (1 + trend * 0.15 + 0.012 * gauss(r));
    const h = Math.max(o, c) * (1 + Math.abs(gauss(r)) * 0.006), l = Math.min(o, c) * (1 - Math.abs(gauss(r)) * 0.006);
    const v = Math.round(base * Math.exp(gauss(r) * 0.35) * (1 + Math.abs(c / o - 1) * 25));
    out.push({ t: ts, o, h, l, c, v, delivery: Math.round(30 + r() * 45), day: Math.floor((ts + 19800) / 86400) }); p = c;
  }
  return out;
}
