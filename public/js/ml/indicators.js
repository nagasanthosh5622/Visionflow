// Market Lab indicators. Pure functions on plain arrays, no look-ahead (value at bar i uses bars <= i).
// Warm-up bars are NaN. Ported from the tested Python library in market-lab (lab/indicators.py);
// tests/ml.test.mjs cross-checks these against that library's output.
const NaNs = (n) => new Array(n).fill(NaN);

export function sma(x, n) {
  const o = NaNs(x.length);
  for (let i = n - 1; i < x.length; i++) {
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += x[j];
    o[i] = s / n; // NaN in window -> NaN
  }
  return o;
}
export function ema(x, n) {
  const o = NaNs(x.length), k = 2 / (n + 1);
  let s = -1, prev = NaN;
  for (let i = 0; i < x.length; i++) {
    if (Number.isNaN(x[i])) { if (s >= 0) o[i] = i >= s + n - 1 ? prev : NaN; continue; }
    if (s < 0) { s = i; prev = x[i]; } else prev = prev + k * (x[i] - prev);
    if (i >= s + n - 1) o[i] = prev;
  }
  return o;
}
export function wma(x, n) {
  const o = NaNs(x.length), w = n * (n + 1) / 2;
  for (let i = n - 1; i < x.length; i++) { let s = 0; for (let j = 0; j < n; j++) s += x[i - n + 1 + j] * (j + 1); o[i] = s / w; }
  return o;
}
export function rma(x, n) { // Wilder, seeded with the SMA of the first n values
  const o = NaNs(x.length);
  let s = x.findIndex((v) => !Number.isNaN(v));
  if (s < 0 || x.length - s < n) return o;
  let a = 0; for (let j = s; j < s + n; j++) a += x[j];
  o[s + n - 1] = a / n;
  for (let i = s + n; i < x.length; i++) o[i] = Number.isNaN(x[i]) ? o[i - 1] : (o[i - 1] * (n - 1) + x[i]) / n;
  return o;
}
const roll = (x, n, f) => { const o = NaNs(x.length); for (let i = n - 1; i < x.length; i++) o[i] = f(x, i - n + 1, i); return o; };
const hh = (x, n) => roll(x, n, (a, s, e) => { let m = -Infinity; for (let i = s; i <= e; i++) if (a[i] > m) m = a[i]; return m; });
const ll = (x, n) => roll(x, n, (a, s, e) => { let m = Infinity; for (let i = s; i <= e; i++) if (a[i] < m) m = a[i]; return m; });

export function trueRange(h, l, c) { return h.map((_, i) => { const pc = i ? c[i - 1] : c[0]; return Math.max(h[i] - l[i], Math.abs(h[i] - pc), Math.abs(l[i] - pc)); }); }
export const atr = (h, l, c, n = 14) => rma(trueRange(h, l, c), n);

export function rsi(c, n = 14) {
  const g = NaNs(c.length), L = NaNs(c.length);
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g[i] = d > 0 ? d : 0; L[i] = d < 0 ? -d : 0; }
  const ag = rma(g, n), al = rma(L, n);
  return ag.map((a, i) => Number.isNaN(a) ? NaN : al[i] === 0 ? 100 : 100 - 100 / (1 + a / al[i]));
}
export function macd(c, fast = 12, slow = 26, sig = 9) {
  const f = ema(c, fast), s = ema(c, slow), m = f.map((v, i) => v - s[i]);
  const e = ema(m.map((v) => (Number.isNaN(v) ? 0 : v)), sig);
  const signal = e.map((v, i) => (i < slow - 1 + sig - 1 ? NaN : v));
  return { macd: m, signal, hist: m.map((v, i) => v - signal[i]) };
}
export function stoch(h, l, c, k = 14, d = 3, smooth = 3) {
  const H = hh(h, k), Lo = ll(l, k);
  const raw = c.map((v, i) => (H[i] === Lo[i] ? NaN : 100 * (v - Lo[i]) / (H[i] - Lo[i])));
  const kk = smooth > 1 ? sma(raw, smooth) : raw;
  return { k: kk, d: sma(kk, d) };
}
export function cci(h, l, c, n = 20) {
  const tp = c.map((_, i) => (h[i] + l[i] + c[i]) / 3), o = NaNs(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let m = 0; for (let j = i - n + 1; j <= i; j++) m += tp[j]; m /= n;
    let d = 0; for (let j = i - n + 1; j <= i; j++) d += Math.abs(tp[j] - m); d /= n;
    o[i] = (tp[i] - m) / (0.015 * d);
  }
  return o;
}
export function adx(h, l, c, n = 14) {
  const pdm = NaNs(c.length), mdm = NaNs(c.length), tr = trueRange(h, l, c);
  tr[0] = NaN;
  for (let i = 1; i < c.length; i++) { const u = h[i] - h[i - 1], d = l[i - 1] - l[i]; pdm[i] = u > d && u > 0 ? u : 0; mdm[i] = d > u && d > 0 ? d : 0; }
  const a = rma(tr, n), pd = rma(pdm, n).map((v, i) => 100 * v / a[i]), md = rma(mdm, n).map((v, i) => 100 * v / a[i]);
  const dx = pd.map((v, i) => 100 * Math.abs(v - md[i]) / (v + md[i]));
  return { adx: rma(dx, n), plusDI: pd, minusDI: md };
}
export function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n), up = NaNs(c.length), lo = NaNs(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let v = 0; for (let j = i - n + 1; j <= i; j++) v += (c[j] - mid[i]) ** 2;
    const sd = Math.sqrt(v / n); up[i] = mid[i] + k * sd; lo[i] = mid[i] - k * sd;
  }
  return { mid, upper: up, lower: lo };
}
export function keltner(h, l, c, n = 20, k = 1.5, an = 10) {
  const mid = ema(c, n), a = atr(h, l, c, an);
  return { mid, upper: mid.map((v, i) => v + k * a[i]), lower: mid.map((v, i) => v - k * a[i]) };
}
export function supertrend(h, l, c, n = 10, mult = 3) {
  const a = atr(h, l, c, n), m = c.length, up = NaNs(m), dn = NaNs(m), fu = NaNs(m), fd = NaNs(m), d = new Array(m).fill(1);
  for (let i = 0; i < m; i++) { const hl2 = (h[i] + l[i]) / 2; up[i] = hl2 - mult * a[i]; dn[i] = hl2 + mult * a[i]; fu[i] = up[i]; fd[i] = dn[i]; }
  for (let i = 1; i < m; i++) {
    if (Number.isNaN(a[i])) continue;
    fu[i] = c[i - 1] > fu[i - 1] && !Number.isNaN(fu[i - 1]) ? Math.max(up[i], fu[i - 1]) : up[i];
    fd[i] = c[i - 1] < fd[i - 1] && !Number.isNaN(fd[i - 1]) ? Math.min(dn[i], fd[i - 1]) : dn[i];
    d[i] = c[i] > fd[i - 1] ? 1 : c[i] < fu[i - 1] ? -1 : d[i - 1];
  }
  return { dir: d, line: d.map((x, i) => (Number.isNaN(a[i]) ? NaN : x > 0 ? fu[i] : fd[i])) };
}
export function pivotLevels(H, L, C, kind = "standard") {
  const p = (H + L + C) / 3, r = H - L;
  if (kind === "fibonacci") return { P: p, R1: p + .382 * r, R2: p + .618 * r, R3: p + r, S1: p - .382 * r, S2: p - .618 * r, S3: p - r };
  return { P: p, R1: 2 * p - L, R2: p + r, R3: H + 2 * (p - L), S1: 2 * p - H, S2: p - r, S3: L - 2 * (H - p) };
}
// Pivot levels per bar from the PREVIOUS day (IST). `day` = array of day keys per bar.
export function pivotSeries(h, l, c, day, kind = "standard") {
  const out = {}, order = [], agg = {};
  day.forEach((d, i) => { if (!agg[d]) { agg[d] = { h: -Infinity, l: Infinity, c: 0 }; order.push(d); } const a = agg[d]; a.h = Math.max(a.h, h[i]); a.l = Math.min(a.l, l[i]); a.c = c[i]; });
  const prev = {}; order.forEach((d, i) => (prev[d] = i ? pivotLevels(agg[order[i - 1]].h, agg[order[i - 1]].l, agg[order[i - 1]].c, kind) : null));
  for (const k of ["P", "R1", "R2", "R3", "S1", "S2", "S3"]) out[k] = day.map((d) => (prev[d] ? prev[d][k] : NaN));
  return out;
}
// Session VWAP, resets each day, with +-1/2 standard-deviation bands.
export function vwap(h, l, c, v, day) {
  const vw = NaNs(c.length), sd = NaNs(c.length);
  let cd = null, cv = 0, cpv = 0, cp2 = 0;
  for (let i = 0; i < c.length; i++) {
    if (day[i] !== cd) { cd = day[i]; cv = cpv = cp2 = 0; }
    const tp = (h[i] + l[i] + c[i]) / 3; cv += v[i]; cpv += tp * v[i]; cp2 += tp * tp * v[i];
    vw[i] = cv ? cpv / cv : NaN; sd[i] = cv ? Math.sqrt(Math.max(cp2 / cv - vw[i] ** 2, 0)) : NaN;
  }
  return { vwap: vw, upper1: vw.map((x, i) => x + sd[i]), lower1: vw.map((x, i) => x - sd[i]), upper2: vw.map((x, i) => x + 2 * sd[i]), lower2: vw.map((x, i) => x - 2 * sd[i]) };
}
export function anchoredVwap(h, l, c, v, anchor) {
  const o = NaNs(c.length); let cv = 0, cpv = 0;
  for (let i = Math.max(0, anchor); i < c.length; i++) { cv += v[i]; cpv += (h[i] + l[i] + c[i]) / 3 * v[i]; o[i] = cv ? cpv / cv : NaN; }
  return o;
}
export function obv(c, v) { const o = new Array(c.length).fill(0); for (let i = 1; i < c.length; i++) o[i] = o[i - 1] + Math.sign(c[i] - c[i - 1]) * v[i]; return o; }
export function cmf(h, l, c, v, n = 20) {
  const mfv = c.map((_, i) => (h[i] === l[i] ? 0 : ((c[i] - l[i]) - (h[i] - c[i])) / (h[i] - l[i]) * v[i]));
  const a = sma(mfv, n), b = sma(v, n);
  return a.map((x, i) => x / b[i]);
}
export function rvol(v, n = 20) { const m = sma(v, n); return v.map((x, i) => (i ? x / m[i - 1] : NaN)); }
export function heikinAshi(o, h, l, c) {
  const ho = [], hc = c.map((_, i) => (o[i] + h[i] + l[i] + c[i]) / 4);
  c.forEach((_, i) => ho.push(i ? (ho[i - 1] + hc[i - 1]) / 2 : (o[0] + c[0]) / 2));
  return { o: ho, c: hc, h: h.map((x, i) => Math.max(x, ho[i], hc[i])), l: l.map((x, i) => Math.min(x, ho[i], hc[i])) };
}

// ---------------------------------------------------------------------------------------------- catalog
// Every indicator the UI can add. pane: "overlay" draws on price, "sub" gets its own pane.
// run(bars, params, ctx) -> { label: array }. ctx = { day: [...], anchors: [barIndex] }
const col = (b, k) => b.map((x) => x[k]);
export const CATALOG = {
  sma: { label: "SMA", group: "Moving averages", pane: "overlay", params: [20], run: (b, [n]) => ({ sma: sma(col(b, "c"), n) }) },
  ema: { label: "EMA", group: "Moving averages", pane: "overlay", params: [20], run: (b, [n]) => ({ ema: ema(col(b, "c"), n) }) },
  wma: { label: "WMA", group: "Moving averages", pane: "overlay", params: [20], run: (b, [n]) => ({ wma: wma(col(b, "c"), n) }) },
  vwap: { label: "VWAP (session)", group: "Moving averages", pane: "overlay", params: [], run: (b, p, x) => vwap(col(b, "h"), col(b, "l"), col(b, "c"), col(b, "v"), x.day) },
  avwap: { label: "Anchored VWAP", group: "Moving averages", pane: "overlay", params: [], run: (b, p, x) => Object.fromEntries((x.anchors || []).map((a, i) => ["avwap" + (i + 1), anchoredVwap(col(b, "h"), col(b, "l"), col(b, "c"), col(b, "v"), a)])) },
  bb: { label: "Bollinger Bands", group: "Volatility & levels", pane: "overlay", params: [20, 2], run: (b, [n, k]) => bollinger(col(b, "c"), n, k) },
  keltner: { label: "Keltner Channels", group: "Volatility & levels", pane: "overlay", params: [20, 1.5, 10], run: (b, [n, k, a]) => keltner(col(b, "h"), col(b, "l"), col(b, "c"), n, k, a) },
  supertrend: { label: "Supertrend", group: "Volatility & levels", pane: "overlay", params: [10, 3], run: (b, [n, m]) => ({ supertrend: supertrend(col(b, "h"), col(b, "l"), col(b, "c"), n, m).line }) },
  pivots: { label: "Pivot points (standard)", group: "Volatility & levels", pane: "overlay", params: [], run: (b, p, x) => pivotSeries(col(b, "h"), col(b, "l"), col(b, "c"), x.day, "standard") },
  fibpivots: { label: "Pivot points (Fibonacci)", group: "Volatility & levels", pane: "overlay", params: [], run: (b, p, x) => pivotSeries(col(b, "h"), col(b, "l"), col(b, "c"), x.day, "fibonacci") },
  rsi: { label: "RSI", group: "Momentum", pane: "sub", params: [14, 30, 70], levels: (p) => [p[1], p[2]], run: (b, [n]) => ({ rsi: rsi(col(b, "c"), n) }) },
  macd: { label: "MACD", group: "Momentum", pane: "sub", params: [12, 26, 9], levels: () => [0], run: (b, [f, s, g]) => macd(col(b, "c"), f, s, g) },
  stoch: { label: "Stochastic", group: "Momentum", pane: "sub", params: [14, 3, 3], levels: () => [20, 80], run: (b, [k, d, s]) => stoch(col(b, "h"), col(b, "l"), col(b, "c"), k, d, s) },
  cci: { label: "CCI", group: "Momentum", pane: "sub", params: [20], levels: () => [-100, 100], run: (b, [n]) => ({ cci: cci(col(b, "h"), col(b, "l"), col(b, "c"), n) }) },
  adx: { label: "ADX / DI", group: "Momentum", pane: "sub", params: [14], levels: () => [25], run: (b, [n]) => adx(col(b, "h"), col(b, "l"), col(b, "c"), n) },
  atr: { label: "ATR", group: "Volatility & levels", pane: "sub", params: [14], levels: () => [], run: (b, [n]) => ({ atr: atr(col(b, "h"), col(b, "l"), col(b, "c"), n) }) },
  obv: { label: "OBV", group: "Volume", pane: "sub", params: [], levels: () => [], run: (b) => ({ obv: obv(col(b, "c"), col(b, "v")) }) },
  cmf: { label: "Chaikin Money Flow", group: "Volume", pane: "sub", params: [20], levels: () => [0], run: (b, [n]) => ({ cmf: cmf(col(b, "h"), col(b, "l"), col(b, "c"), col(b, "v"), n) }) },
  rvol: { label: "Relative volume", group: "Volume", pane: "sub", params: [20], levels: () => [1, 2, 3], run: (b, [n]) => ({ rvol: rvol(col(b, "v"), n) }) },
  delivery: { label: "Delivery % (daily)", group: "Volume", pane: "sub", params: [], levels: () => [50], run: (b) => ({ delivery: b.map((x) => (x.delivery == null ? NaN : x.delivery)) }) },
};
export const GROUPS = ["Moving averages", "Volatility & levels", "Momentum", "Volume"];
