import { api } from "../api.js";
import { estDelta, estCvd, ohlcProfile } from "../../ml/indicators.js";
import { esc, num, qty, srcTag, skel } from "../ui.js";
export function OrderFlow(root, d, exch) {
  let stop = false; root.innerHTML = skel(3, 120);
  api.candles(d.symbol, exch, "5m", "1d").then((r) => {
    if (stop || !root.isConnected) return; const bars = (r.bars || []).filter((b) => b.v > 0);
    if (bars.length < 3) { root.innerHTML = `<div class="card"><p class="note">Not enough intraday candles to estimate order flow right now (market closed or data unavailable).</p></div>`; return; }
    const dl = estDelta(bars), cv = estCvd(bars, null), tot = dl.reduce((a, x) => a + x, 0), vol = bars.reduce((a, b) => a + b.v, 0), buy = (vol + tot) / 2, pf = ohlcProfile(bars, 24), mx = Math.max(...pf.rows.map((x) => x.v));
    const W = 320, H = 90, lo = Math.min(...cv), hi = Math.max(...cv), sx = (i) => (i / (cv.length - 1)) * W, sy = (v) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 12), path = cv.map((v, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(""), dm = Math.max(...dl.map(Math.abs), 1), bw = W / dl.length;
    root.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><b>Order flow · latest session</b><span style="display:flex;gap:6px">${srcTag(r.source)}<span class="src sim" title="Derived from OHLCV candles, not tick data">Estimated</span></span></div>
      <div class="mg" style="margin-top:10px"><div><small>Net delta (est.)</small><b class="num ${tot >= 0 ? "up" : "dn"}">${tot >= 0 ? "+" : ""}${qty(tot)}</b></div><div><small>Est. buy volume</small><b class="num up">${qty(buy)}</b></div><div><small>Est. sell volume</small><b class="num dn">${qty(vol - buy)}</b></div><div><small>Buy share</small><b class="num">${((buy / vol) * 100).toFixed(1)}%</b></div></div></div>
    <div class="grid2" style="margin-top:12px"><div class="card"><b>CVD (estimated)</b><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative volume delta line"><path d="${path}" fill="none" stroke="var(--p1)" stroke-width="2"/></svg></div>
      <div class="card"><b>Delta per 5m candle (estimated)</b><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Delta bars">${dl.map((v, i) => `<rect x="${(i * bw).toFixed(1)}" width="${Math.max(1, bw - 0.6).toFixed(1)}" y="${v >= 0 ? H / 2 - (v / dm) * (H / 2 - 4) : H / 2}" height="${(Math.abs(v) / dm) * (H / 2 - 4)}" fill="var(${v >= 0 ? "--up" : "--dn"})"/>`).join("")}<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="var(--line)"/></svg></div></div>
    <div class="card" style="margin-top:12px"><b>Volume profile (approximate)</b><div class="vp" style="margin-top:8px">${pf.rows.slice().reverse().map((x) => { const poc = Math.abs(x.p - pf.poc) <= pf.step / 2, va = x.p >= pf.val && x.p <= pf.vah; return `<div class="${poc ? "poc" : va ? "va" : ""}"><span class="num" style="width:64px">${num(x.p)}</span><i style="width:${(x.v / mx) * 70}%"></i>${poc ? "<b>POC</b>" : ""}</div>`; }).join("")}</div>
      <p class="note">POC ${num(pf.poc)} · Value area ${num(pf.val)} – ${num(pf.vah)} (70% of volume). Volume is spread evenly across each candle's range, so this is an approximation.</p></div>
    <div class="card" style="margin-top:12px"><b>Want the real thing?</b><p class="note">Footprint, true bid/ask delta, DOM, iceberg and big-trade detection need a live tick feed. Market Lab runs them from your Kite or Angel One subscription via the local relay.</p><a class="btn" href="/market-lab?sym=${encodeURIComponent(d.symbol)}">Open Market Lab</a></div>`;
  });
  return () => { stop = true; };
}
