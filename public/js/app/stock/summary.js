import { api } from "../api.js";
import { loadLWC, baseOptions, addPrice, pal } from "./lwc.js";
import { rangeBar } from "./rangebar.js";
import { incomeCard, trend } from "./fundamentals.js";
import { esc, num, pct, signed, cls, ic, srcTag } from "../ui.js";
export const TFS = { "1D": ["5m", "1d"], "1W": ["15m", "5d"], "1M": ["60m", "1mo"], "1Y": ["1d", "1y"], "3Y": ["1d", "3y"], "5Y": ["1wk", "5y"], All: ["1mo", "max"] };
export function Summary(root, ctx, d, exch, onExpand) {
  const q = d.quote; let tf = "1D", type = "candle", chart = null, stop = false;
  const ins = (label, v, unit = "%") => `<div class="${v < 0 ? "n" : ""}"><small>${label}</small><b class="num ${cls(v)}">${v === null ? "–" : pct(v)}</b></div>`;
  const q8 = d.income.quarterly, a5 = d.income.annual;
  root.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px"><div class="seg" id="ty"><button data-t="candle" class="on">Candles</button><button data-t="line">Line</button></div><div style="display:flex;gap:6px;align-items:center">${srcTag(d.source)}<button class="ibtn" id="ex" aria-label="Open full chart" style="width:32px;height:32px">${ic("expand", 16)}</button></div></div>
      <div class="chartbox mini" id="cb"></div><div class="pills" id="tf" style="margin-top:8px">${Object.keys(TFS).map((t) => `<button data-t="${t}" class="${t === tf ? "on" : ""}">${t}</button>`).join("")}</div>
      <div style="margin-top:10px">${rangeBar({ lo: q.low, hi: q.high, px: q.px, lowLabel: "Day low", highLabel: "Day high", center: pct(q.pct), centerClass: cls(q.pct) })}</div></div>
    <div class="sec"><div class="sec-h"><h2>What's happening</h2></div><div class="news">${ic("ai", 22)}<div><b style="display:block">${esc(d.news[0]?.title || "No recent news")}</b><span class="note">${esc(d.news[0]?.publisher || "")}${d.news[0]?.time ? " · " + new Date(d.news[0].time * 1000).toLocaleDateString("en-IN") : ""}</span>${d.news[0]?.link ? ` <a href="${esc(d.news[0].link)}" target="_blank" rel="noopener noreferrer" style="color:var(--p1)">Read ›</a>` : ""}</div></div></div>
    <div class="sec"><div class="sec-h"><h2>Quick insights</h2></div><div class="ins" id="qi">${ins("Op profit (QoQ)", trend(q8, "op"))}${ins("Net profit (QoQ)", trend(q8, "net"))}${ins("Revenue (QoQ)", trend(q8, "rev"))}<div id="y1"><small>1Y performance</small><b class="num">…</b></div><div><small>FII + DII holding</small><b class="num">${num(d.holders.fii + d.holders.dii, 1)}%</b></div></div></div>
    <div class="card sec" id="inc"></div>`;
  const $ = (s) => root.querySelector(s);
  incomeCard($("#inc"), d);
  async function draw() {
    const box = $("#cb"); if (!box) return; box.innerHTML = `<div class="cmsg">Loading chart…</div>`;
    let L, c; try { [L, c] = await Promise.all([loadLWC(), api.candles(d.symbol, exch, ...TFS[tf])]); } catch (e) { box.innerHTML = `<div class="cmsg"><div>${esc(e.message)}<br><button class="btn o sm" id="rt" style="margin-top:8px">Retry</button></div></div>`; $("#rt").onclick = draw; return; }
    if (stop || !box.isConnected) return; box.innerHTML = ""; if (chart) chart.remove();
    chart = L.createChart(box, baseOptions(L, { timeScale: { ...baseOptions(L).timeScale, timeVisible: ["1D", "1W", "1M"].includes(tf) }, handleScale: false, handleScroll: false }));
    const { series } = addPrice(L, chart, tf === "1D" || tf === "1W" ? type : type === "candle" ? "candle" : "area", c.bars); chart.timeScale().fitContent();
    const tip = document.createElement("div"); tip.className = "legend"; tip.innerHTML = `<div class="ohlc num" id="oh"></div>`; box.append(tip);
    chart.subscribeCrosshairMove((p) => { const v = p.seriesData?.get(series); $("#oh").textContent = v ? (v.close !== undefined ? `O ${num(v.open)}  H ${num(v.high)}  L ${num(v.low)}  C ${num(v.close)}` : num(v.value)) : ""; });
  }
  $("#tf").onclick = (e) => { const b = e.target.closest("[data-t]"); if (!b) return; tf = b.dataset.t; root.querySelectorAll("#tf button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  $("#ty").onclick = (e) => { const b = e.target.closest("[data-t]"); if (!b) return; type = b.dataset.t; root.querySelectorAll("#ty button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  $("#ex").onclick = onExpand; draw();
  api.candles(d.symbol, exch, "1d", "1y").then((c) => { const el = $("#y1"); if (!el || !c.bars?.length) return; const v = (c.bars.at(-1).c / c.bars[0].c - 1) * 100; el.className = v < 0 ? "n" : ""; el.innerHTML = `<small>1Y performance</small><b class="num ${cls(v)}">${pct(v)}</b>`; });
  return () => { stop = true; if (chart) chart.remove(); };
}
