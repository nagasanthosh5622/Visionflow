// Swing (multi-day, delivery) backtest on daily bars. Port of market-lab lab/swing.py: signal at the close, entry next open,
// stop set before entry, gaps through the stop fill at the open, delivery costs included. Longs only.
import { istDay } from "./smc.js";
const NaNs = (n) => new Array(n).fill(NaN), fin = Number.isFinite;
export const shift = (x, k = 1, fill = NaN) => x.map((_, i) => (i - k >= 0 ? x[i - k] : fill));
const ewm = (x, alpha) => { const o = []; let a = 0; x.forEach((v, i) => { a = i ? a + alpha * (v - a) : v; o.push(a); }); return o; };
export const ema = (x, n) => ewm(x, 2 / (n + 1)), rma = (x, n) => ewm(x, 1 / n);
const roll = (x, n, f) => x.map((_, i) => { if (i < n - 1) return NaN; const w = x.slice(i - n + 1, i + 1); return w.every(fin) ? f(w) : NaN; });
const rmax = (x, n) => roll(x, n, (w) => Math.max(...w)), rmin = (x, n) => roll(x, n, (w) => Math.min(...w)), rmean = (x, n) => roll(x, n, (w) => w.reduce((a, b) => a + b, 0) / n);
const rstd = (x, n) => roll(x, n, (w) => { const m = w.reduce((a, b) => a + b, 0) / n; return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)); });
const pct = (x, n) => x.map((v, i) => (i >= n ? v / x[i - n] - 1 : NaN));
const X = (a) => a.map((v) => v === true || (typeof v === "number" && v > 0));
const and = (...a) => a[0].map((_, i) => a.every((x) => x[i])), cmp = (a, b, f) => a.map((v, i) => { const w = Array.isArray(b) ? b[i] : b; return fin(v) && fin(w) ? f(v, w) : false; });
const gt = (a, b) => cmp(a, b, (x, y) => x > y), lt = (a, b) => cmp(a, b, (x, y) => x < y), ge = (a, b) => cmp(a, b, (x, y) => x >= y), le = (a, b) => cmp(a, b, (x, y) => x <= y);
const mul = (a, k) => a.map((v) => v * k), add = (a, b) => a.map((v, i) => v + (Array.isArray(b) ? b[i] : b)), sub = (a, b) => a.map((v, i) => v - (Array.isArray(b) ? b[i] : b));
const fmin = (a, b) => a.map((v, i) => (fin(v) && fin(b[i]) ? Math.min(v, b[i]) : fin(v) ? v : b[i]));
export function supertrend(h, l, c, atr, mult = 3) {
  const n = c.length, up = h.map((v, i) => (v + l[i]) / 2 - mult * atr[i]), dn = h.map((v, i) => (v + l[i]) / 2 + mult * atr[i]), fu = up.slice(), fd = dn.slice(), d = new Array(n).fill(1);
  for (let i = 1; i < n; i++) { fu[i] = c[i - 1] > fu[i - 1] ? Math.max(up[i], fu[i - 1]) : up[i]; fd[i] = c[i - 1] < fd[i - 1] ? Math.min(dn[i], fd[i - 1]) : dn[i]; d[i] = c[i] > fd[i - 1] ? 1 : c[i] < fu[i - 1] ? -1 : d[i - 1]; }
  return { d, line: d.map((x, i) => (x > 0 ? fu[i] : fd[i])) };
}
// Delivery (CNC) round-trip cost as a fraction (STT, stamp, exchange, SEBI, DP charge, GST, slippage).
export function costFrac(notional = 100000) { const stt = 0.002, stamp = 0.00015, txn = 2 * 0.0000297, sebi = 2 * 0.000001, dp = 15.93 / notional, slip = 0.001, gst = 0.18 * (txn + sebi + dp); return stt + stamp + txn + sebi + dp + gst + slip; }
export const COST = costFrac();
/** nifty: {date: {c, sma200, roc63}} built by niftyTable(bars). */
export function niftyTable(bars) { const c = bars.map((b) => b.c), s = rmean(c, 200), r = pct(c, 63).map((v) => v * 100), t = {}; bars.forEach((b, i) => (t[istDay(b.t)] = { c: c[i], sma200: s[i], roc63: r[i] })); return t; }
export function features(bars, nifty) {
  const o = bars.map((b) => b.o), h = bars.map((b) => b.h), l = bars.map((b) => b.l), c = bars.map((b) => b.c), v = bars.map((b) => b.v), n = c.length, f = { o, h, l, c, v, n, date: bars.map((b) => istDay(b.t)) };
  const c1 = shift(c, 1, c[0]), tr = h.map((x, i) => Math.max(x - l[i], Math.abs(x - c1[i]), Math.abs(l[i] - c1[i])));
  f.atr = rma(tr, 14); for (const k of [5, 10, 20, 50, 100, 200]) f["sma" + k] = rmean(c, k); for (const k of [10, 20, 50]) f["ema" + k] = ema(c, k);
  const dlt = c.map((x, i) => (i ? x - c[i - 1] : 0));
  for (const k of [2, 14]) { const u = rma(dlt.map((x) => Math.max(x, 0)), k), d = rma(dlt.map((x) => Math.max(-x, 0)), k); f["rsi" + k] = u.map((x, i) => 100 - 100 / (1 + x / Math.max(d[i], 1e-12))); }
  const sd = rstd(c, 20); f.bbu = f.sma20.map((m, i) => m + 2 * sd[i]); f.bbl = f.sma20.map((m, i) => m - 2 * sd[i]); f.bbw = sd.map((s, i) => (4 * s) / f.sma20[i]); f.bbwMin = rmin(f.bbw, 120);
  f.hh20 = shift(rmax(h, 20)); f.hh55 = shift(rmax(h, 55)); f.hh252 = shift(rmax(h, 252)); f.ll10 = rmin(l, 10); f.ll20 = rmin(l, 20); f.vavg = shift(rmean(v, 50));
  const e12 = ema(c, 12), e26 = ema(c, 26); f.macd = e12.map((x, i) => x - e26[i]); f.macds = ema(f.macd, 9);
  const st = supertrend(h, l, c, rma(tr, 10), 3); f.st = st.d; f.stl = st.line;
  const h1 = shift(h, 1, h[0]), l1 = shift(l, 1, l[0]), up = h.map((x, i) => x - h1[i]), dn = l.map((x, i) => l1[i] - x);
  const pdm = up.map((u, i) => (u > dn[i] && u > 0 ? u : 0)), mdm = dn.map((d, i) => (d > up[i] && d > 0 ? d : 0)), a = f.atr.map((x) => Math.max(x, 1e-12));
  const pdi = rma(pdm, 14).map((x, i) => (100 * x) / a[i]), mdi = rma(mdm, 14).map((x, i) => (100 * x) / a[i]);
  f.adx = rma(pdi.map((p, i) => (100 * Math.abs(p - mdi[i])) / Math.max(p + mdi[i], 1e-12)), 14); f.pdi = pdi; f.mdi = mdi;
  const rng = h.map((x, i) => x - l[i]), rm7 = rmin(rng, 7); f.nr7 = rng.map((x, i) => fin(rm7[i]) && x <= rm7[i]);
  const hp = shift(h), lp = shift(l), cp = shift(c); f.inside = h.map((x, i) => x < hp[i] && l[i] > lp[i]);
  f.roc63 = pct(c, 63).map((x) => x * 100); f.roc126 = pct(c, 126).map((x) => x * 100); f.gap = o.map((x, i) => (x / cp[i] - 1) * 100); f.chg = c.map((x, i) => (x / cp[i] - 1) * 100);
  const op = shift(o), body = c.map((x, i) => Math.abs(x - o[i]));
  f.bullEngulf = c.map((x, i) => x > o[i] && cp[i] < op[i] && x >= op[i] && o[i] <= cp[i]);
  f.hammer = c.map((x, i) => Math.min(o[i], x) - l[i] >= 2 * body[i] && h[i] - Math.max(o[i], x) <= 0.3 * Math.max(rng[i], 1e-9));
  const nx = f.date.map((d) => nifty[d] || { c: NaN, sma200: NaN, roc63: NaN });
  f.mktUp = nx.map((x) => fin(x.c) && fin(x.sma200) && x.c > x.sma200); f.rs63 = f.roc63.map((x, i) => x - nx[i].roc63);
  f.uptrend = c.map((x, i) => x > f.sma200[i] && f.sma50[i] > f.sma200[i] && f.ema20[i] > f.sma50[i]);
  return f;
}
const k0 = (f, a, k) => mul(a, k);
const S = {
  "20-day breakout": [(f) => [and(gt(f.c, f.hh20), f.uptrend), sub(f.c, mul(f.atr, 2))], "trend"],
  "55-day breakout (Turtle)": [(f) => [and(gt(f.c, f.hh55), f.uptrend), sub(f.c, mul(f.atr, 2.5))], "trend"],
  "52-week high + volume": [(f) => [and(gt(f.c, f.hh252), gt(f.v, mul(f.vavg, 1.5))), sub(f.c, mul(f.atr, 2.5))], "trend"],
  "Pullback to 20 EMA": [(f) => [and(le(f.l, f.ema20), gt(f.c, f.ema20), gt(f.c, f.o), f.uptrend), sub(fmin(f.l, shift(f.l)), mul(f.atr, 0.5))], "trend"],
  "Pullback to 50 SMA": [(f) => [and(le(f.l, mul(f.sma50, 1.01)), gt(f.c, f.sma50), gt(f.c, f.o), gt(f.c, f.sma200), gt(f.sma50, f.sma200)), sub(f.l, mul(f.atr, 0.5))], "trend"],
  "RSI(2) dip": [(f) => [and(lt(f.rsi2, 10), gt(f.c, f.sma200)), sub(f.c, mul(f.atr, 2.5))], "mr"],
  "3 down days in uptrend": [(f) => { const c1 = shift(f.c), c2 = shift(f.c, 2), c3 = shift(f.c, 3); return [and(lt(f.c, c1), lt(c1, c2), lt(c2, c3), f.uptrend), sub(f.c, mul(f.atr, 2.5))]; }, "mr"],
  "Close under lower Bollinger": [(f) => [and(lt(f.c, f.bbl), gt(f.c, f.sma200)), sub(f.c, mul(f.atr, 2.5))], "mr"],
  "Volatility squeeze break": [(f) => [and(le(shift(f.bbw), mul(shift(f.bbwMin), 1.1)), gt(f.c, f.bbu), gt(f.c, f.sma200)), sub(f.sma20, mul(f.atr, 0.5))], "trend"],
  "NR7 breakout": [(f) => [and(shift(f.nr7.map(Number), 1, 0).map((x) => x > 0), gt(f.c, shift(f.h)), f.uptrend), sub(shift(f.l), mul(f.atr, 0.3))], "trend"],
  "Inside-day breakout": [(f) => [and(shift(f.inside.map(Number), 1, 0).map((x) => x > 0), gt(f.c, shift(f.h, 2)), f.uptrend), sub(shift(f.l), mul(f.atr, 0.3))], "trend"],
  "Bull flag": [(f) => { const pole = shift(f.c, 5).map((x, i) => (x / shift(f.c, 15)[i] - 1) * 100), fh = shift(rmax(f.h, 5)), fl = shift(rmin(f.l, 5)); return [and(gt(pole, 12), lt(sub(fh, fl), mul(f.atr, 2)), gt(f.c, fh), gt(f.c, f.sma50)), sub(fl, mul(f.atr, 0.3))]; }, "trend"],
  "EMA20/SMA50 cross": [(f) => [and(gt(f.ema20, f.sma50), le(shift(f.ema20), shift(f.sma50)), gt(f.c, f.sma200)), sub(f.c, mul(f.atr, 2.5))], "trend"],
  "Golden cross": [(f) => [and(gt(f.sma50, f.sma200), le(shift(f.sma50), shift(f.sma200))), sub(f.c, mul(f.atr, 3))], "trend"],
  "MACD cross > 0": [(f) => [and(gt(f.macd, f.macds), le(shift(f.macd), shift(f.macds)), gt(f.macd, 0), f.uptrend), sub(f.c, mul(f.atr, 2.5))], "trend"],
  "Supertrend flip": [(f) => [and(f.st.map((x) => x > 0), shift(f.st).map((x) => x < 0), gt(f.c, f.sma200)), f.stl], "trend"],
  "ADX trend dip-buy": [(f) => [and(gt(f.adx, 25), gt(f.pdi, f.mdi), gt(f.c, f.ema10), le(shift(f.c), shift(f.ema10)), f.uptrend), sub(f.ll10, mul(f.atr, 0.3))], "trend"],
  "Bullish engulfing @EMA": [(f) => [and(f.bullEngulf, le(f.l, mul(f.ema20, 1.01)), f.uptrend), sub(fmin(f.l, shift(f.l)), mul(f.atr, 0.3))], "trend"],
  "Hammer @MA": [(f) => { const a = le(f.l, mul(f.sma50, 1.01)), b = le(f.l, f.ema20); return [and(f.hammer, a.map((x, i) => x || b[i]), f.uptrend), sub(f.l, mul(f.atr, 0.3))]; }, "trend"],
  "Pocket pivot": [(f) => { const c1 = shift(f.c), dv = f.v.map((x, i) => (f.c[i] < c1[i] ? x : 0)), mx = shift(rmax(dv, 10)); return [and(gt(f.c, c1), gt(f.v, mx), gt(f.c, f.ema10), f.uptrend, le(f.l, mul(f.sma50, 1.05))), sub(f.c, mul(f.atr, 2))]; }, "trend"],
  "Earnings-style gap & go": [(f) => [and(gt(f.gap, 3), gt(f.v, mul(f.vavg, 2.5)), gt(f.c, f.o), gt(f.c, f.sma50)), sub(f.l, mul(f.atr, 0.3))], "trend"],
  "VCP tightening break": [(f) => { const mx = shift(rmax(f.h, 10)), mn = shift(rmin(f.l, 10)), r10 = sub(mx, mn); return [and(lt(r10, mul(f.atr, 3.6)), ge(f.c, mul(f.hh252, 0.92)), gt(f.c, mx), f.uptrend, gt(f.v, mul(f.vavg, 1.3))), sub(mn, mul(f.atr, 0.3))]; }, "trend"],
  "RS leader dip-buy": [(f) => [and(gt(f.c, f.ema10), le(shift(f.c), shift(f.ema10)), gt(f.rs63, 15), f.uptrend), sub(f.ll10, mul(f.atr, 0.3))], "trend"],
};
export const STRATS = Object.fromEntries(Object.entries(S).map(([k, [fn, kind]]) => [k, { fn, kind }]));
export const EXITS = { trail3: "Trail 3 ATR", ema20: "Close under 20 EMA", rr2_20: "2R target (20d)", rr3_40: "3R target (40d)", time5: "Time 5d", time10: "Time 10d", mr5: "Mean-revert (close > 5 SMA)" };
const MAXD = { rr2_20: 20, rr3_40: 40, time5: 5, time10: 10, mr5: 10, trail3: 120, ema20: 120 };
export function follow(f, ie, stop, mode) {
  const { o, h, l, c, atr, n } = f, e = o[ie], r = e - stop, tgt = mode === "rr2_20" ? e + 2 * r : mode === "rr3_40" ? e + 3 * r : null, maxd = MAXD[mode]; let st = stop, peak = e;
  for (let j = ie; j < Math.min(n, ie + maxd); j++) {
    if (j > ie && o[j] <= st) return [j, o[j]]; if (l[j] <= st) return [j, st];
    if (tgt !== null && h[j] >= tgt) return [j, j > ie ? Math.max(tgt, o[j]) : tgt];
    if (mode === "mr5" && c[j] > f.sma5[j]) return [j, c[j]]; if (mode === "ema20" && c[j] < f.ema20[j] && j > ie) return [j, c[j]];
    if (mode === "trail3") { peak = Math.max(peak, c[j]); if (peak >= e + r) st = Math.max(st, e); st = Math.max(st, peak - 3 * atr[j]); }
  }
  const j = Math.min(n - 1, ie + maxd - 1); return [j, c[j]];
}
export function runSymbol(sym, bars, nifty, start = 260) {
  let d = bars.filter((b) => b.v > 0); if (d.length < 400) return []; const f = features(d, nifty), bad = f.chg.map((x) => Math.abs(fin(x) ? x : 0) > 35), rows = [];
  for (const [name, { fn, kind }] of Object.entries(STRATS)) {
    const [sg, stop] = fn(f), sig = sg.map(Boolean); for (let i = 0; i < Math.min(start, sig.length); i++) sig[i] = false;
    for (const mode of Object.keys(EXITS)) {
      if (kind === "trend" && mode === "mr5") continue; let busy = -1;
      for (let i = 0; i < sig.length; i++) {
        if (!sig[i]) continue; const ie = i + 1; if (ie >= f.n - 1 || ie <= busy || !fin(stop[i])) continue;
        const e = f.o[ie], r = e - stop[i]; if (r <= 0 || r / e > 0.25 || bad.slice(Math.max(0, i - 5), ie + 1).some(Boolean)) continue;
        const [j, px] = follow(f, ie, stop[i], mode); if (bad.slice(ie, j + 1).some(Boolean)) continue; busy = j;
        const g = (px - e) / e; rows.push({ sym, strat: name, exit: mode, dIn: f.date[ie], dOut: f.date[j], days: j - ie + 1, gross: g * 100, net: (g - COST) * 100, R: ((g - COST) * e) / r, risk: (r / e) * 100, mktUp: f.mktUp[i], rs63: fin(f.rs63[i]) ? f.rs63[i] : NaN });
      }
    }
  }
  return rows;
}
/** Strategy x exit statistics. */
export function summarise(rows, { minTrades = 1 } = {}) {
  const g = {}; for (const r of rows) (g[r.strat + "|" + r.exit] ||= []).push(r);
  return Object.entries(g).map(([k, a]) => { const [strat, exit] = k.split("|"), w = a.filter((x) => x.net > 0), gl = a.filter((x) => x.net <= 0), sw = w.reduce((s, x) => s + x.net, 0), sl = -gl.reduce((s, x) => s + x.net, 0);
    return { strat, exit, n: a.length, win: (w.length / a.length) * 100, avgNet: a.reduce((s, x) => s + x.net, 0) / a.length, expR: a.reduce((s, x) => s + x.R, 0) / a.length, pf: sl ? sw / sl : sw ? Infinity : 0, days: a.reduce((s, x) => s + x.days, 0) / a.length, syms: new Set(a.map((x) => x.sym)).size }; }).filter((r) => r.n >= minTrades);
}
/** Strategies firing on the most recent completed bar (the "radar"): signal today, entry at tomorrow's open. */
export function signalsNow(bars, nifty) {
  const d = bars.filter((b) => b.v > 0); if (d.length < 260) return []; const f = features(d, nifty), i = f.n - 1, out = [];
  for (const [name, { fn, kind }] of Object.entries(STRATS)) { const [sg, stop] = fn(f); if (sg[i] && fin(stop[i]) && f.c[i] > stop[i] && (f.c[i] - stop[i]) / f.c[i] <= 0.25) out.push({ strat: name, kind, close: f.c[i], stop: stop[i], riskPct: ((f.c[i] - stop[i]) / f.c[i]) * 100 }); }
  return out;
}
