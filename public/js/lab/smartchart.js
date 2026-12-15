// Candlestick chart with smart-money layers: BOS/CHoCH markers, order-block and FVG zones, VWAP, liquidity lines. lightweight-charts v5.
import { loadLWC, baseOptions, pal } from "../app/stock/lwc.js";
import { esc } from "../app/ui.js";
const SHIFT = 19800;
export async function SmartChart(box, { height = 420 } = {}) {
  const L = await loadLWC(); box.innerHTML = ""; box.style.position = "relative"; box.style.height = height + "px";
  const chart = L.createChart(box, baseOptions(L)), p = pal(), cs = chart.addSeries(L.CandlestickSeries, { upColor: p.up, downColor: p.dn, borderVisible: false, wickUpColor: p.up, wickDownColor: p.dn });
  const vw = chart.addSeries(L.LineSeries, { color: "#F59E0B", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
  const layer = document.createElement("div"); layer.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden"; box.append(layer);
  let lines = [], markers = null, cur = null, raf = 0;
  const x = (t) => chart.timeScale().timeToCoordinate(t + SHIFT), y = (v) => cs.priceToCoordinate(v);
  function zones() {
    if (!cur) return; const W = box.clientWidth - 60, out = [];
    const z = (a, color, label, t0) => { const y1 = y(a.hi), y2 = y(a.lo); let x0 = x(t0); if (y1 == null || y2 == null || !Number.isFinite(y1)) return; if (x0 == null || !Number.isFinite(x0)) x0 = 0; x0 = Math.max(0, x0); out.push(`<div style="position:absolute;left:${x0}px;width:${Math.max(0, W - x0)}px;top:${Math.min(y1, y2)}px;height:${Math.max(2, Math.abs(y2 - y1))}px;background:${color};border-top:1px solid ${color};font-size:10px;color:var(--text);opacity:.9"><span style="position:absolute;right:4px;top:0;background:var(--card);padding:0 3px;border-radius:3px">${label}</span></div>`); };
    for (const o of cur.chart.obs) z(o, o.dir > 0 ? "rgba(34,197,94,.20)" : "rgba(239,68,68,.20)", `OB ${o.dir > 0 ? "bull" : "bear"}`, o.t);
    for (const g of cur.chart.fvgs) z(g, g.dir > 0 ? "rgba(34,211,238,.18)" : "rgba(245,158,11,.20)", `FVG ${g.dir > 0 ? "bull" : "bear"}`, g.t);
    layer.innerHTML = out.join("");
  }
  const sched = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(zones); };
  chart.timeScale().subscribeVisibleLogicalRangeChange(sched);
  const ro = new ResizeObserver(sched); ro.observe(box);
  return {
    chart, series: cs,
    set(bars, read, { fit = true, show = { structure: true, zones: true, vwap: true, levels: true } } = {}) {
      cur = read; const data = bars.map((b) => ({ time: b.t + SHIFT, open: b.o, high: b.h, low: b.l, close: b.c })); cs.setData(data);
      for (const l of lines) cs.removePriceLine(l); lines = [];
      if (read) {
        vw.setData(show.vwap ? read.chart.vwap.map((v) => ({ time: v.t + SHIFT, value: v.v })) : []);
        if (show.levels) for (const [k, v, c] of [["PDH", read.liquidity.pdh, "#A78BFA"], ["PDL", read.liquidity.pdl, "#A78BFA"], ["OR hi", read.liquidity.orHi, "#64748B"], ["OR lo", read.liquidity.orLo, "#64748B"]]) if (Number.isFinite(v)) lines.push(cs.createPriceLine({ price: v, color: c, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: k }));
        const mk = show.structure ? read.chart.events.map((e) => ({ time: e.t + SHIFT, position: e.dir === "bull" ? "belowBar" : "aboveBar", color: e.dir === "bull" ? p.up : p.dn, shape: e.dir === "bull" ? "arrowUp" : "arrowDown", text: e.type })) : [];
        try { if (L.createSeriesMarkers) { if (markers) markers.setMarkers(mk); else markers = L.createSeriesMarkers(cs, mk); } } catch {}
        if (!show.zones) cur = { ...read, chart: { ...read.chart, obs: [], fvgs: [] } };
      } else vw.setData([]);
      if (fit) chart.timeScale().fitContent(); sched();
    },
    destroy() { ro.disconnect(); cancelAnimationFrame(raf); chart.remove(); },
  };
}
export const chip = (t, c = "") => `<span class="tag ${c}">${esc(t)}</span>`;
