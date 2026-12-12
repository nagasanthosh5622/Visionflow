// Market Lab order-flow engine: trade classification, delta/CVD, footprint, imbalances, profile, DOM tracking.
// Ported from market-lab's lab/orderflow.py. Works the same on a live broker feed and on the mock generator.
// Buy/sell is an ESTIMATE: a trade is a buy if it hit the offer, a sell if it hit the bid (tick rule if no book).
export const TICK = 0.05;
const DAY0 = 9 * 3600 + 15 * 60, IST = 19800;

export function bucket(t, tf = 1) { // start (epoch seconds) of the tf-minute bar, anchored to the 09:15 IST open
  const anchor = Math.floor((t + IST) / 86400) * 86400 + DAY0 - IST;
  return anchor + Math.floor((t - anchor) / (tf * 60)) * tf * 60;
}
export const dayKey = (t) => Math.floor((t + IST) / 86400);
export const key = (p, step = TICK) => Math.round(Math.round(p / step) * step * 100) / 100;

export function classify(price, lastPrice, lastSide, bid, ask) {
  if (bid && ask && ask >= bid && bid > 0) {
    if (price >= ask) return 1;
    if (price <= bid) return -1;
    const mid = (bid + ask) / 2;
    if (price > mid) return 1;
    if (price < mid) return -1;
  }
  if (lastPrice) { if (price > lastPrice) return 1; if (price < lastPrice) return -1; }
  return lastSide || 1;
}

export class Bar {
  constructor(t, price) { this.t = t; this.o = this.h = this.l = this.c = price; this.buy = 0; this.sell = 0; this.dmax = 0; this.dmin = 0; this.trades = 0; this.levels = new Map(); }
  add(price, size, side) {
    this.h = Math.max(this.h, price); this.l = Math.min(this.l, price); this.c = price;
    const k = key(price); let lv = this.levels.get(k); if (!lv) this.levels.set(k, (lv = [0, 0]));
    if (side > 0) { this.buy += size; lv[1] += size; } else { this.sell += size; lv[0] += size; }
    const d = this.buy - this.sell; this.dmax = Math.max(this.dmax, d); this.dmin = Math.min(this.dmin, d); this.trades++;
  }
  get v() { return this.buy + this.sell; }
  get delta() { return this.buy - this.sell; }
}
export function merge(bars, t) {
  const o = new Bar(t, bars[0].o);
  for (const b of bars) {
    o.h = Math.max(o.h, b.h); o.l = Math.min(o.l, b.l); o.c = b.c;
    const run = o.buy - o.sell; o.dmax = Math.max(o.dmax, run + b.dmax); o.dmin = Math.min(o.dmin, run + b.dmin);
    o.buy += b.buy; o.sell += b.sell; o.trades += b.trades;
    for (const [p, [s, bu]] of b.levels) { let lv = o.levels.get(p); if (!lv) o.levels.set(p, (lv = [0, 0])); lv[0] += s; lv[1] += bu; }
  }
  return o;
}
// levels: Map price -> volume. Returns {poc, val, vah}: busiest price and the range holding `pct` of volume.
export function valueArea(levels, pct = 0.7) {
  const ps = [...levels.keys()].sort((a, b) => a - b);
  if (!ps.length) return { poc: null, val: null, vah: null };
  const vs = ps.map((p) => levels.get(p));
  let i = 0; vs.forEach((v, k) => { if (v > vs[i]) i = k; });
  let lo = i, hi = i, acc = vs[i]; const tot = vs.reduce((a, b) => a + b, 0);
  while (acc < pct * tot && (lo > 0 || hi < ps.length - 1)) {
    const up = hi < ps.length - 1 ? vs[hi + 1] : -1, dn = lo > 0 ? vs[lo - 1] : -1;
    if (up >= dn) acc += vs[++hi]; else acc += vs[--lo];
  }
  return { poc: ps[i], val: ps[lo], vah: ps[hi] };
}
// Diagonal imbalances: buy at p vs sell one step below; sell at p vs buy one step above. Edge levels are never flagged.
export function imbalances(levels, ratio = 3, minVol = 1) {
  const ps = [...levels.keys()].sort((a, b) => a - b), imb = new Map();
  let step = TICK; for (let i = 1; i < ps.length; i++) step = i === 1 ? ps[1] - ps[0] : Math.min(step, ps[i] - ps[i - 1]);
  ps.forEach((p, i) => {
    const [sell, buy] = levels.get(p);
    const below = (levels.get(Math.round((p - step) * 100) / 100) || [0, 0])[0], above = (levels.get(Math.round((p + step) * 100) / 100) || [0, 0])[1];
    if (i > 0 && buy >= minVol && buy >= ratio * Math.max(below, 1)) imb.set(p, 1);
    else if (i < ps.length - 1 && sell >= minVol && sell >= ratio * Math.max(above, 1)) imb.set(p, -1);
  });
  const stacked = []; let run = [];
  const flush = () => { if (run.length >= 3) stacked.push({ side: run[0][1], from: run[0][0], to: run[run.length - 1][0], n: run.length }); };
  for (const p of ps) {
    const s = imb.get(p);
    if (s && run.length && run[run.length - 1][1] === s) run.push([p, s]); else { flush(); run = s ? [[p, s]] : []; }
  }
  flush();
  return { imb, stacked };
}
// Per-bar footprint facts for drawing: coarsened ladder, imbalances, POC, finished/unfinished auctions, absorption, exhaustion.
export function annotate(bar, { step = TICK, ratio = 3, avgVol = 0, avgRange = 0 } = {}) {
  const lv = new Map();
  for (const [p, [s, b]] of bar.levels) { const k = key(p, step); const x = lv.get(k) || [0, 0]; x[0] += s; x[1] += b; lv.set(k, x); }
  const tot = new Map([...lv].map(([p, [s, b]]) => [p, s + b]));
  const { imb, stacked } = imbalances(lv, ratio, Math.max(1, (bar.v / Math.max(lv.size, 1)) * 0.15));
  const { poc } = valueArea(tot);
  const ps = [...lv.keys()].sort((a, b) => a - b), hi = ps[ps.length - 1], lo = ps[0];
  const top = lv.get(hi) || [0, 0], bot = lv.get(lo) || [0, 0];
  // finished auction: the extreme ends with one side only (high: no sells traded; low: no buys). Otherwise unfinished.
  const unfinishedHigh = top[0] > 0, unfinishedLow = bot[1] > 0;
  const maxLv = Math.max(1, ...tot.values()), tail = (a) => a.reduce((s, p) => s + (tot.get(p) || 0), 0);
  const topTail = tail(ps.slice(-2)), botTail = tail(ps.slice(0, 2));
  // exhaustion: strong one-sided delta into the extreme but only a thin tail of volume printed there
  const strong = bar.v > 0 && Math.abs(bar.delta) >= 0.3 * bar.v;
  const exhaustion = strong && bar.delta > 0 && ps.length > 4 && topTail <= 0.12 * maxLv * 2 ? "high" : strong && bar.delta < 0 && ps.length > 4 && botTail <= 0.12 * maxLv * 2 ? "low" : null;
  // absorption: heavy volume, narrow range, large delta, price held against it
  let absorption = 0;
  if (avgVol && avgRange && bar.v >= 1.5 * avgVol && bar.h - bar.l <= 0.7 * avgRange && Math.abs(bar.delta) >= 0.25 * bar.v) {
    const mid = (bar.h + bar.l) / 2;
    if (bar.delta < 0 && bar.c >= mid) absorption = 1; else if (bar.delta > 0 && bar.c <= mid) absorption = -1;
  }
  return { levels: lv, ps, imb, stacked, poc, unfinishedHigh, unfinishedLow, exhaustion, absorption, max: maxLv };
}
// Volume profile over many bars: POC, value area, and high/low volume nodes.
export function profile(bars, step = 0.5) {
  const lv = new Map();
  for (const b of bars) for (const [p, [s, bu]] of b.levels) { const k = key(p, step); const x = lv.get(k) || [0, 0]; x[0] += s; x[1] += bu; lv.set(k, x); }
  const ps = [...lv.keys()].sort((a, b) => a - b), vol = ps.map((p) => lv.get(p)[0] + lv.get(p)[1]);
  const tot = new Map(ps.map((p, i) => [p, vol[i]])), va = valueArea(tot);
  const avg = vol.length ? vol.reduce((a, b) => a + b, 0) / vol.length : 0, hvn = [], lvn = [];
  const sm = vol.map((_, i) => (vol[i - 1] ?? vol[i]) * 0.25 + vol[i] * 0.5 + (vol[i + 1] ?? vol[i]) * 0.25); // light smoothing
  for (let i = 1; i < sm.length - 1; i++) {
    if (sm[i] > sm[i - 1] && sm[i] >= sm[i + 1] && sm[i] >= 1.25 * avg) hvn.push(ps[i]);
    if (sm[i] < sm[i - 1] && sm[i] <= sm[i + 1] && sm[i] <= 0.5 * avg) lvn.push(ps[i]);
  }
  return { ...va, hvn, lvn, step, levels: ps.map((p, i) => ({ p, sell: lv.get(p)[0], buy: lv.get(p)[1], v: vol[i] })), max: Math.max(1, ...vol) };
}
// Delta divergence: new price high with a lower CVD high (bearish) / new low with a higher CVD low (bullish).
export function divergences(bars, lookback = 12) {
  const out = [];
  for (let i = 3; i < bars.length; i++) {
    const s = Math.max(0, i - lookback); let mh = -Infinity, ml = Infinity, mc = -Infinity, nc = Infinity;
    for (let j = s; j < i; j++) { mh = Math.max(mh, bars[j].h); ml = Math.min(ml, bars[j].l); mc = Math.max(mc, bars[j].cvd); nc = Math.min(nc, bars[j].cvd); }
    if (bars[i].h >= mh && bars[i].cvd < mc) out.push({ i, side: -1 });
    else if (bars[i].l <= ml && bars[i].cvd > nc) out.push({ i, side: 1 });
  }
  return out;
}

// One symbol: ingest ticks, expose bars for any timeframe, big prints, depth.
export class FlowBook {
  constructor(sym, bigSize = 5000) {
    this.sym = sym; this.bigSize = bigSize; this.min = new Map(); this.lastPrice = null; this.lastVol = null; this.lastSide = 0; this.q = null;
    this.depth = null; this.prints = []; this.buy = 0; this.sell = 0; this.cvdMin = new Map(); this.tLast = 0; this.version = 0; this.avgSize = null; this.n = 0;
    this.day = null; this.onTrade = null;
  }
  // tick: {t (s), ltp, vol (cumulative) | ltq, bids, asks: [[price, qty, orders]...]}
  onTick(k) {
    if (!k.ltp) return; const t = k.t;
    if (this.tLast && t < this.tLast - 1) return;
    this.tLast = Math.max(this.tLast, t); this.n++;
    const d = dayKey(t); if (this.day !== null && d !== this.day) { this.buy = this.sell = 0; this.lastVol = null; } this.day = d;
    if (k.bids || k.asks) this.depth = { bids: k.bids || [], asks: k.asks || [], t };
    let size = 0;
    if (k.vol != null) { size = this.lastVol == null || k.vol < this.lastVol ? 0 : k.vol - this.lastVol; this.lastVol = k.vol; } else size = k.ltq || 0;
    const bid = k.bids && k.bids.length ? k.bids[0][0] : null, ask = k.asks && k.asks.length ? k.asks[0][0] : null;
    if (size > 0) {
      const [qb, qa] = this.q || [bid, ask];
      const side = classify(k.ltp, this.lastPrice, this.lastSide, qb, qa);
      this._trade(t, k.ltp, size, side); this.lastSide = side;
    }
    if (bid && ask) this.q = [bid, ask];
    this.lastPrice = k.ltp; this.version++;
  }
  _trade(t, price, size, side) {
    const m = bucket(t, 1); let b = this.min.get(m); if (!b) this.min.set(m, (b = new Bar(m, price)));
    b.add(price, size, side); if (side > 0) this.buy += size; else this.sell += size; this.cvdMin.set(m, this.buy - this.sell);
    if (this.onTrade) this.onTrade(price, size, side, t);
    if (size >= this.bigSize) this.prints.push({ t, price, size, side }); if (this.prints.length > 300) this.prints.shift();
  }
  // bars of tf minutes (1,5,15), oldest first, each with .cvd (session-reset) and .day
  bars(tf = 1, n = 600) {
    const groups = new Map();
    for (const m of [...this.min.keys()].sort((a, b) => a - b)) { const k = bucket(m, tf); (groups.get(k) || groups.set(k, []).get(k)).push(this.min.get(m)); }
    const keys = [...groups.keys()].sort((a, b) => a - b).slice(-n), out = []; let cd = null, run = 0;
    for (const k of keys) {
      const g = groups.get(k), b = tf > 1 ? merge(g, k) : g[0]; const dk = dayKey(k);
      if (dk !== cd) { cd = dk; run = 0; } run += b.delta; b.cvd = run; b.day = dk; out.push(b);
    }
    return out;
  }
}

// DOM tracker: resting size per level, additions/cancellations since the last snapshot, and iceberg cues
// (a level that keeps trading far more than it ever displays and keeps refilling).
export class DomTracker {
  constructor() { this.bids = new Map(); this.asks = new Map(); }
  trade(price, size, side) { const m = side > 0 ? this.asks : this.bids, L = m.get(price); if (L) { L.traded += size; L.hits++; } }
  update(bids, asks) { this._side(this.bids, bids); this._side(this.asks, asks); }
  _side(m, list) {
    const seen = new Set();
    for (const [p, q, n] of list) {
      seen.add(p); const L = m.get(p);
      if (!L) m.set(p, { size: q, delta: q, orders: n, maxShown: q, traded: 0, hits: 0, refills: 0, iceberg: false });
      else {
        if (L.traded > 0 && q >= 0.7 * L.maxShown && q > L.size - 1) L.refills = Math.min(L.refills + (q > L.size ? 1 : 0), 99);
        L.delta = q - L.size; L.size = q; L.orders = n; L.maxShown = Math.max(L.maxShown, q);
        L.iceberg = L.traded >= 2.5 * L.maxShown && L.hits >= 3;
      }
    }
    for (const p of [...m.keys()]) if (!seen.has(p)) m.delete(p);
  }
  view(bids, asks) {
    const f = (m, list) => list.map(([p]) => ({ p, ...(m.get(p) || { size: 0, delta: 0, orders: 0, iceberg: false, refills: 0 }) }));
    return { bids: f(this.bids, bids), asks: f(this.asks, asks) };
  }
}
