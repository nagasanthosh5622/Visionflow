// Smart-money read of one chart. Port of market-lab sm/smc.py + sm/structure.py (swings, BOS/CHoCH, order blocks, fair value gaps, liquidity).
// Bars: [{t (UTC seconds), o, h, l, c, v}] ascending.
export const istDay = (t) => Math.floor((t + 19800) / 86400);
export const hm = (t) => { const m = Math.floor(((t + 19800) % 86400) / 60); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
export function atrSeries(b, n = 14) { // pandas ewm(alpha=1/n, adjust=False) of the true range
  const out = []; let a = 0;
  b.forEach((x, i) => { const pc = i ? b[i - 1].c : null, tr = pc === null ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - pc), Math.abs(x.l - pc)); a = i ? a + (tr - a) / n : tr; out.push(a); });
  return out;
}
export function swings(b, n = 3) {
  const out = [];
  for (let i = n; i < b.length - n; i++) {
    let hh = -Infinity, ll = Infinity; for (let k = i - n; k <= i + n; k++) { hh = Math.max(hh, b[k].h); ll = Math.min(ll, b[k].l); }
    if (b[i].h === hh) out.push({ i, kind: "H", price: b[i].h, conf: i + n });
    if (b[i].l === ll) out.push({ i, kind: "L", price: b[i].l, conf: i + n });
  }
  return out;
}
export function labelSwings(sw) {
  const last = { H: null, L: null };
  return sw.map((s) => { const p = last[s.kind]; let label = s.kind; if (p !== null) label = s.kind === "H" ? (s.price > p ? "HH" : "LH") : s.price > p ? "HL" : "LL"; last[s.kind] = s.price; return { ...s, label }; });
}
export function structureEvents(b, sw) {
  const ev = []; let trend = 0, hi = null, lo = null, usedHi = null, usedLo = null, j = 0;
  const s = sw.slice().sort((x, y) => x.conf - y.conf || x.i - y.i);
  for (let i = 0; i < b.length; i++) {
    while (j < s.length && s[j].conf <= i) { if (s[j].kind === "H") hi = s[j]; else lo = s[j]; j++; }
    const c = b[i].c;
    if (hi && c > hi.price && usedHi !== hi) { ev.push({ i, t: b[i].t, type: trend < 0 ? "CHoCH" : "BOS", dir: "bull", level: hi.price }); trend = 1; usedHi = hi; }
    else if (lo && c < lo.price && usedLo !== lo) { ev.push({ i, t: b[i].t, type: trend > 0 ? "CHoCH" : "BOS", dir: "bear", level: lo.price }); trend = -1; usedLo = lo; }
  }
  return { events: ev, trend };
}
export function fvgs(b, lookback = 300) {
  const off = Math.max(0, b.length - lookback), d = b.slice(off), out = [];
  for (let i = 2; i < d.length; i++) {
    if (d[i].l > d[i - 2].h) out.push({ dir: 1, lo: d[i - 2].h, hi: d[i].l, i });
    else if (d[i].h < d[i - 2].l) out.push({ dir: -1, lo: d[i].h, hi: d[i - 2].l, i });
  }
  for (const g of out) {
    const after = d.slice(g.i + 1);
    if (g.dir > 0) { g.touched = after.some((x) => x.l <= g.hi); g.filled = after.some((x) => x.l <= g.lo); } else { g.touched = after.some((x) => x.h >= g.lo); g.filled = after.some((x) => x.h >= g.hi); }
    g.t = d[g.i].t; g.idx = off + g.i; g.status = g.filled ? "filled" : g.touched ? "touched, not filled" : "untouched";
  }
  return out;
}
export function orderBlocks(b, events, lookback = 300) {
  const off = Math.max(0, b.length - lookback), d = b.slice(off), out = [];
  for (const e of events) {
    const k = e.i - off; if (k < 0 || k >= d.length) continue; const s = e.dir === "bull" ? 1 : -1; let j = null;
    for (let m = k - 1; m > Math.max(k - 15, 0); m--) if (s > 0 ? d[m].c < d[m].o : d[m].c > d[m].o) { j = m; break; }
    if (j === null) continue;
    const ob = { dir: s, lo: d[j].l, hi: d[j].h, t: d[j].t, formed: d[k].t, type: e.type, idx: off + j }, after = d.slice(k + 1);
    ob.tested = after.some((x) => (s > 0 ? x.l <= ob.hi : x.h >= ob.lo)); ob.broken = after.some((x) => (s > 0 ? x.c < ob.lo : x.c > ob.hi)); out.push(ob);
  }
  return out;
}
export function sessionVwap(b) { // restarts each IST day; null without volume
  if (!b.some((x) => x.v > 0)) return null; let pv = 0, v = 0, day = null;
  return b.map((x) => { const d = istDay(x.t); if (d !== day) { pv = 0; v = 0; day = d; } pv += ((x.h + x.l + x.c) / 3) * x.v; v += x.v; return v ? pv / v : NaN; });
}
export function zones(b, atr, sw, maxZones = 8) {
  if (!sw.length) return []; const a = atr.at(-1), price = b.at(-1).c, end = b.at(-1).t, span = end - b[0].t || 1, pts = sw.slice().sort((x, y) => x.price - y.price), cl = []; let cur = [pts[0]];
  for (const r of pts.slice(1)) { if (r.price - cur.at(-1).price <= a * 0.5 && r.price - cur[0].price <= a) cur.push(r); else { cl.push(cur); cur = [r]; } } cl.push(cur);
  const out = cl.map((c) => { const ps = c.map((r) => r.price), rec = Math.max(...c.map((r) => 1 - (end - b[r.i].t) / span)), mid = ps.reduce((x, y) => x + y, 0) / ps.length; return { low: Math.min(...ps), high: Math.max(...ps), mid, touches: c.length, score: c.length + 2 * rec, type: mid > price ? "resistance" : "support", distAtr: (mid - price) / a }; }).filter((z) => z.touches >= 2);
  out.sort((x, y) => (Math.abs(x.distAtr) > 6) - (Math.abs(y.distAtr) > 6) || y.score - x.score); return out.slice(0, maxZones).sort((x, y) => y.mid - x.mid);
}
export function analyse(b, swingN = 3) {
  const atr = atrSeries(b), sw = labelSwings(swings(b, swingN)), { events, trend } = structureEvents(b, sw);
  return { atr, swings: sw, events, trend, bias: { 1: "bullish", "-1": "bearish", 0: "neutral" }[trend], zones: zones(b, atr, sw.slice(-120)) };
}
/** Everything the levels panel shows for one intraday frame. */
export function read(b, swingN = 2, daily = null) {
  if (b.length < 30) return null;
  const a = analyse(b, swingN), ev = a.events, days = b.map((x) => istDay(x.t)), last = b.at(-1).c, lastDay = days.at(-1), tIdx = days.findIndex((d) => d === lastDay), today = b.slice(tIdx);
  const uniq = [...new Set(days)], out = { price: last, bias: a.bias, atr: a.atr.at(-1), zones: a.zones, swings: a.swings };
  const tev = ev.filter((e) => e.i >= tIdx), le = ev.at(-1);
  out.structure = { last: le ? { type: le.type, dir: le.dir, level: le.level, time: hm(le.t), today: le.i >= tIdx } : null, breaksToday: tev.length };
  const obs = orderBlocks(b, ev).filter((x) => !x.broken), fv = fvgs(b).filter((x) => !x.filled);
  const near = (zs) => zs.slice().sort((x, y) => Math.abs((x.lo + x.hi) / 2 - last) - Math.abs((y.lo + y.hi) / 2 - last)).slice(0, 3);
  const fmt = (z) => ({ dir: z.dir, lo: z.lo, hi: z.hi, t: z.t, distPct: ((last > z.hi ? z.hi : last < z.lo ? z.lo : last) / last - 1) * 100, ...(z.tested !== undefined && z.status === undefined ? { tested: z.tested } : { status: z.status }) });
  out.orderBlocks = near(obs).map(fmt); out.fvgs = near(fv).map(fmt);
  const liq = {};
  if (daily && daily.length >= 2) { const prev = daily.filter((x) => istDay(x.t) < lastDay).at(-1); if (prev) { liq.pdh = prev.h; liq.pdl = prev.l; liq.pdc = prev.c; } }
  else if (uniq.length > 1) { const pd = b.filter((x) => istDay(x.t) === uniq.at(-2)); liq.pdh = Math.max(...pd.map((x) => x.h)); liq.pdl = Math.min(...pd.map((x) => x.l)); liq.pdc = pd.at(-1).c; }
  const orng = today.filter((x) => Math.floor(((x.t + 19800) % 86400) / 60) - 555 < 15);
  if (orng.length) { liq.orHi = Math.max(...orng.map((x) => x.h)); liq.orLo = Math.min(...orng.map((x) => x.l)); }
  const swept = []; for (const [k, side] of [["pdh", 1], ["pdl", -1]]) if (k in liq) { const hit = today.find((x) => (side > 0 ? x.h > liq[k] : x.l < liq[k])); if (hit) swept.push({ k: k.toUpperCase(), t: hit.t }); }
  liq.swept = swept.map((s) => `${s.k} ${hm(s.t)}`); out.liquidity = liq;
  const vw = sessionVwap(b); if (vw) { out.vwap = vw.at(-1); const up = today.filter((x) => x.c >= x.o).reduce((s, x) => s + x.v, 0), tot = today.reduce((s, x) => s + x.v, 0); out.buyersPct = tot ? Math.round((up / tot) * 100) : null; }
  const evs = [];
  if ("pdc" in liq && today.length) { const o = today[0].o, gap = (o / liq.pdc - 1) * 100; if (Math.abs(gap) >= 0.2) { const fill = today.find((x) => (gap > 0 ? x.l <= liq.pdc : x.h >= liq.pdc)); evs.push([today[0].t, `Gap ${gap > 0 ? "up" : "down"} ${gap >= 0 ? "+" : ""}${gap.toFixed(1)}%`]); if (fill) evs.push([fill.t, "Gap filled"]); } }
  for (const e of tev) evs.push([e.t, `${e.type} ${e.dir === "bull" ? "up" : "down"}`]);
  for (const z of fvgs(b)) if (z.t >= today[0].t) evs.push([z.t, `FVG formed (${z.dir > 0 ? "bull" : "bear"})`]);
  for (const z of orderBlocks(b, ev)) if (z.formed >= today[0].t) evs.push([z.formed, `Order block formed (${z.dir > 0 ? "bull" : "bear"})`]);
  for (const s of swept) evs.push([s.t, `${s.k} swept`]);
  evs.sort((x, y) => x[0] - y[0]); const gaps = evs.filter(([, x]) => x.startsWith("Gap")), rest = evs.filter(([, x]) => !x.startsWith("Gap"));
  out.events = [...gaps, ...rest.slice(-(16 - gaps.length))].map(([t, text]) => ({ time: hm(t), t, text }));
  out.chart = { events: ev.slice(-40), obs: obs.slice(-6), fvgs: fv.slice(-8), vwap: vw ? b.map((x, i) => ({ t: x.t, v: vw[i] })).filter((x, i) => days[i] === lastDay && Number.isFinite(x.v)) : [] };
  return out;
}
