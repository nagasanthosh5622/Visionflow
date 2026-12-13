// TradingView lightweight-charts v5 loader + helpers. v5 API: chart.addSeries(CandlestickSeries, opts, paneIndex). NOT the v4 addCandlestickSeries.
import { heikinAshi } from "../../ml/indicators.js";
const URLS = ["https://cdn.jsdelivr.net/npm/lightweight-charts@5.0.0/dist/lightweight-charts.production.mjs", "https://unpkg.com/lightweight-charts@5.0.0/dist/lightweight-charts.production.mjs"];
let p = null;
export function loadLWC() {
  return (p ||= (async () => { for (const u of URLS) { try { return await import(u); } catch {} } p = null; throw new Error("The chart library could not be loaded. Check your connection and retry."); })());
}
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export const pal = () => ({ up: css("--up"), dn: css("--dn"), line: css("--line"), muted: css("--muted"), text: css("--text"), p1: css("--p1"), card: css("--card") });
export function baseOptions(L, extra = {}) {
  const c = pal();
  return { autoSize: true, layout: { background: { type: L.ColorType.Solid, color: "transparent" }, textColor: c.muted, fontFamily: "JetBrains Mono, ui-monospace, monospace", fontSize: 11, panes: { separatorColor: c.line, enableResize: true } },
    grid: { vertLines: { color: c.line }, horzLines: { color: c.line } }, crosshair: { mode: L.CrosshairMode.Normal }, rightPriceScale: { borderColor: c.line }, timeScale: { borderColor: c.line, timeVisible: true, secondsVisible: false, rightOffset: 4 }, ...extra };
}
// IST display: shift UTC seconds by +5:30, sort ascending and drop duplicate timestamps (lightweight-charts requires strictly increasing time).
export const prep = (bars) => { const out = []; let last = -1; for (const b of bars.slice().sort((a, c) => a.t - c.t)) { const t = b.t + 19800; if (t > last) { out.push({ ...b, time: t }); last = t; } } return out; };
export const aggregate = (bars, n) => { const out = []; let cur = null, k = 0, day = null; const dk = (t) => Math.floor((t + 19800) / 86400); for (const b of bars) { if (!cur || dk(b.t) !== day || k >= n) { if (cur) out.push(cur); cur = { ...b }; k = 1; day = dk(b.t); } else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v; k++; } } if (cur) out.push(cur); return out; };
export function addPrice(L, chart, type, bars, pane = 0) {
  const c = pal(), d = prep(bars), up = d.length > 1 && d.at(-1).c >= d[0].c ? c.up : c.dn; let s, data;
  if (type === "line") { s = chart.addSeries(L.LineSeries, { color: up, lineWidth: 2, priceLineVisible: true }, pane); data = d.map((b) => ({ time: b.time, value: b.c })); }
  else if (type === "area") { s = chart.addSeries(L.AreaSeries, { lineColor: up, topColor: up + "55", bottomColor: up + "00", lineWidth: 2 }, pane); data = d.map((b) => ({ time: b.time, value: b.c })); }
  else if (type === "ohlc") { s = chart.addSeries(L.BarSeries, { upColor: c.up, downColor: c.dn }, pane); data = d.map((b) => ({ time: b.time, open: b.o, high: b.h, low: b.l, close: b.c })); }
  else {
    let src = d; if (type === "ha") { const h = heikinAshi(d.map((b) => b.o), d.map((b) => b.h), d.map((b) => b.l), d.map((b) => b.c)); src = d.map((b, i) => ({ ...b, o: h.o[i], h: h.h[i], l: h.l[i], c: h.c[i] })); }
    s = chart.addSeries(L.CandlestickSeries, type === "hollow" ? { upColor: "rgba(0,0,0,0)", downColor: c.dn, borderUpColor: c.up, borderDownColor: c.dn, wickUpColor: c.up, wickDownColor: c.dn } : { upColor: c.up, downColor: c.dn, borderVisible: false, wickUpColor: c.up, wickDownColor: c.dn }, pane);
    data = src.map((b) => ({ time: b.time, open: b.o, high: b.h, low: b.l, close: b.c }));
  }
  s.setData(data); return { series: s, bars: d };
}
