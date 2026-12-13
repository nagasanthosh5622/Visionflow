// Labelled fallback data. Everything produced here is SIMULATED and carries source:"simulated" so the UI can say so.
import { STOCKS, INDICES, SECTORS, bySym, peersOf } from "./universe.js";
export const hashStr = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
export const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const day = (t = Date.now()) => Math.floor((t + 19800000) / 86400000); // IST day number: simulated numbers are stable within a day
const ref = (sym) => bySym(sym) || INDICES.find((i) => i.sym === sym) || { sym, name: sym, px: 1000, sector: "Other", mc: 50000 };

export function quoteSim(sym) {
  const r = rng(hashStr(sym + day())), b = ref(sym), pct = (r() - 0.5) * 4.4, px = b.px * (1 + (r() - 0.5) * 0.05), prev = px / (1 + pct / 100);
  const open = prev * (1 + (r() - 0.5) * 0.008), high = Math.max(px, open) * (1 + r() * 0.008), low = Math.min(px, open) * (1 - r() * 0.008), avg = Math.round(2e6 * (0.3 + r() * 3));
  return { sym, name: b.name, px, chg: px - prev, pct, open, high, low, prevClose: prev, volume: Math.round(avg * (0.5 + r() * 2.2)), avgVol: avg, vwap: (high + low + px) / 3, mcap: (b.mc || 50000) * 1e7,
    w52Low: px * (0.62 + r() * 0.15), w52High: px * (1.08 + r() * 0.25), lower: prev * 0.8, upper: prev * 1.2 };
}
export function overviewSim() {
  const indices = INDICES.map((i) => { const q = quoteSim(i.sym); return { sym: i.sym, name: i.name, px: q.px, chg: q.chg, pct: i.sym === "INDIAVIX" ? q.pct * 2 : q.pct * 0.35 }; });
  const stocks = STOCKS.map((s) => { const q = quoteSim(s.sym); return { sym: s.sym, name: s.name, sector: s.sector, px: q.px, chg: q.chg, pct: q.pct, volume: q.volume, avgVol: q.avgVol, rvol: q.volume / q.avgVol }; });
  return { source: "simulated", asOf: Date.now(), indices, stocks, sectors: sectorsFrom(stocks) };
}
export function sectorsFrom(stocks) {
  return SECTORS.map((name) => { const m = stocks.filter((s) => s.sector === name); return { name, pct: m.reduce((a, s) => a + s.pct, 0) / (m.length || 1), top: m.slice().sort((a, b) => b.px * b.volume - a.px * a.volume).slice(0, 3).map((s) => s.sym) }; });
}
// Bars for a yahoo-style interval. Deterministic random walk ending near the reference price.
const SEC = { "1m": 60, "2m": 120, "5m": 300, "15m": 900, "30m": 1800, "60m": 3600, "1h": 3600, "1d": 86400, "1wk": 604800, "1mo": 2592000 };
export function barsSim(sym, interval = "5m", n = 300) {
  const step = SEC[interval] || 300, q = quoteSim(sym), r = rng(hashStr(sym + interval)), intraday = step < 86400, bars = []; let px = q.px * (1 - (r() - 0.5) * 0.06);
  let t = Math.floor(Date.now() / 1000 / step) * step - n * step; const vol = q.avgVol / (intraday ? 75 : 1), vp = step >= 86400 ? 0.012 : 0.0016 * Math.sqrt(step / 300);
  for (let i = 0; i < n; i++, t += step) {
    if (intraday) { const m = ((t + 19800) % 86400) / 60; if (m < 555 || m > 930) { n++; continue; } } // keep 09:15-15:30 IST only
    const o = px, c = o * (1 + (r() - 0.5) * 2 * vp * 1.6), h = Math.max(o, c) * (1 + r() * vp * 0.6), l = Math.min(o, c) * (1 - r() * vp * 0.6);
    bars.push({ t, o, h, l, c, v: Math.round(vol * (0.4 + r() * 1.6) * (1 + (Math.abs(c - o) / o) * 80))}); px = c;
    if (bars.length >= 600) break;
  }
  const k = q.px / bars[bars.length - 1].c; return bars.map((b) => ({ t: b.t, o: b.o * k, h: b.h * k, l: b.l * k, c: b.c * k, v: b.v })); // end exactly at the simulated LTP
}
export function depthSim(px, levels = 20, seed = 1) {
  const r = rng(hashStr("d" + Math.round(px * 100) + seed)), tick = px > 1000 ? 0.5 : px > 200 ? 0.1 : 0.05, bids = [], asks = [];
  for (let i = 0; i < levels; i++) { bids.push({ p: +(px - tick * (i + 1)).toFixed(2), q: Math.round(200 + r() * 4000), o: 1 + Math.floor(r() * 24) }); asks.push({ p: +(px + tick * (i + 1)).toFixed(2), q: Math.round(200 + r() * 4000), o: 1 + Math.floor(r() * 24) }); }
  return { bids, asks, totalBuy: bids.reduce((a, x) => a + x.q, 0) * 6, totalSell: asks.reduce((a, x) => a + x.q, 0) * 6 };
}
export function summarySim(sym) {
  const b = ref(sym), q = quoteSim(sym), r = rng(hashStr(sym + "fund")), sect = b.sector;
  const ratio = (lo, hi, d = 2) => +(lo + r() * (hi - lo)).toFixed(d);
  const ratios = { pe: ratio(10, 45), pb: ratio(1, 8), roa: ratio(2, 14), roe: ratio(8, 28), roce: ratio(8, 30), quick: ratio(0.5, 2.2), evEbitda: ratio(6, 26), de: ratio(0.05, 1.6), divYield: ratio(0.2, 3.5), eps: ratio(10, 160), mcap: q.mcap };
  const baseRev = (b.mc || 50000) * 0.09 * 1e7, mk = (n, g, lab) => Array.from({ length: n }, (_, i) => { const f = Math.pow(1 + g, i - n + 1) * (0.94 + r() * 0.12), rev = baseRev * f, op = rev * (0.16 + r() * 0.08), net = op * (0.5 + r() * 0.2); return { label: lab(i, n), rev, op, net }; });
  const qlab = (i, n) => { const m = ((new Date().getUTCMonth() / 3) | 0) - (n - 1 - i); const y = new Date().getUTCFullYear() + Math.floor(m / 4), qq = ((m % 4) + 4) % 4; return `Q${qq + 1} ${String(y).slice(2)}`; };
  return { source: "simulated", symbol: sym, name: b.name, sector: sect, quote: q, ratios, holders: fixHolders({ promoters: ratio(40, 70, 1), fii: ratio(8, 22, 1), dii: ratio(8, 22, 1) }),
    income: { quarterly: mk(8, 0.035, qlab), annual: mk(5, 0.12, (i, n) => "FY" + String(new Date().getUTCFullYear() - (n - 1 - i)).slice(2)) },
    news: [{ title: `${b.name}: latest company news is unavailable on the free delayed feed`, publisher: "OrderLens (placeholder)", time: Date.now() / 1000, link: "" }],
    peers: peersOf(sym), simFields: ["all"] };
}
export function peerRatiosSim(sym) { const o = {}; for (const p of ["Sector", ...peersOf(sym)]) o[p] = summarySim(p === "Sector" ? sym + "_sector" : p).ratios; return o; }
export function fixHolders(h) { const o = { ...h }; o.public = +Math.max(0, 100 - o.promoters - o.fii - o.dii).toFixed(1); return o; }
