import { api } from "../api.js";
import { sparkline } from "../../landing/charts.js";
import { esc, num, pct, signed, cls, badge, skel, srcTag, ic } from "../ui.js";
const TOOLS = [["scan", "Scanner", "#/tool/scan"], ["flow", "Order Flow", "/stock/NIFTY?tab=orderflow"], ["chart", "Chart 360", "/stock/NIFTY?tab=charts"], ["clock", "Intraday Screeners", "/lab?tab=smart"], ["lab", "Market Lab", "market-lab"], ["ai", "AI Analyst", "#/tool/ai"], ["shield", "Risk Planner", "#/tool/risk"], ["save", "Saved Plans", "#/orders"]];
const TRENDS = { gain: ["Top Gainers", (s) => s.slice().sort((a, b) => b.pct - a.pct)], lose: ["Top Losers", (s) => s.slice().sort((a, b) => a.pct - b.pct)], act: ["Most Active", (s) => s.slice().sort((a, b) => b.px * b.volume - a.px * a.volume)], shock: ["Volume Shockers", (s) => s.slice().sort((a, b) => b.rvol - a.rvol)] };
const FNO = [["NIFTY-FUT", "NIFTY Futures"], ["BANKNIFTY-FUT", "BANK NIFTY Futures"], ["RELIANCE-FUT", "Reliance Futures"], ["HDFCBANK-FUT", "HDFC Bank Futures"]];
export const stockRow = (s, extra = "") => `<div class="row" data-go="${esc(s.sym)}">${badge(s.sym)}<div class="nm"><b>${esc(s.sym)}</b><small><span class="tag">NSE</span>${extra || esc(s.name || "")}</small></div><div class="sp" data-sp="${esc(s.sym)}"></div><div class="px"><b class="num">${num(s.px)}</b><span class="num ${cls(s.pct)}">${pct(s.pct)}</span></div></div>`;
const sparkLoad = async (root, syms) => { for (const sym of syms.slice(0, 8)) { const d = await api.candles(sym, "NSE", "15m", "5d"); const slot = root.querySelector(`[data-sp="${sym}"]`); if (!slot || !d.bars?.length) continue; const day = d.bars.slice(-26).map((b) => b.c); slot.innerHTML = sparkline(day, { w: 72, h: 28 }); } };
export function Home(ctx, root) {
  let tab = "Overview", trend = "gain", O = null; const go = (e) => { const r = e.target.closest("[data-go]"); if (r) location.assign("/stock/" + encodeURIComponent(r.dataset.go)); };
  const sectors = () => `<div class="sectors">${O.sectors.map((s) => `<div class="sector ${s.pct >= 0 ? "u" : "d"}" data-sec="${esc(s.name)}"><b>${esc(s.name)}</b><div class="p num ${cls(s.pct)}">${pct(s.pct)}</div><div class="stk">${s.top.map((t) => badge(t, 26)).join("")}</div></div>`).join("")}</div>`;
  const trending = () => { const rows = TRENDS[trend][1](O.stocks).slice(0, 8); return `<div class="tabs" id="tt">${Object.entries(TRENDS).map(([k, v]) => `<button data-t="${k}" class="${k === trend ? "on" : ""}">${v[0]}</button>`).join("")}</div><div class="rows card two" style="margin-top:10px">${rows.map((s) => stockRow(s, trend === "shock" ? `RVOL ${s.rvol.toFixed(1)}×` : "")).join("")}</div>`; };
  const tools = () => `<div class="tools">${TOOLS.map(([i, l, h]) => `<a class="tool" href="${h}"><i>${ic(i)}</i>${l}</a>`).join("")}</div>`;
  const body = () => {
    if (!O) return skel(6, 64);
    if (tab === "Overview") return `<div class="sec" style="margin-top:14px"><div class="sec-h"><h2>Quick tools</h2>${srcTag(O.source)}</div>${tools()}</div><div class="sec"><div class="sec-h"><h2>Trending stocks</h2></div><div id="tr">${trending()}</div></div><div class="sec"><div class="sec-h"><h2>Trending sectors</h2><a href="#/home" id="va">View all ›</a></div>${sectors()}</div>`;
    if (tab === "Stocks") return `<div class="sec" style="margin-top:14px"><div class="rows card two">${O.stocks.map((s) => stockRow(s, esc(s.sector))).join("")}</div></div>`;
    if (tab === "Futures & Options") return `<div class="sec" style="margin-top:14px"><div class="card"><b>Futures</b><p class="note">Futures and options run in Market Lab (order flow, footprint, DOM). Prices there are simulated unless you connect the live relay.</p></div><div class="rows card" style="margin-top:10px">${FNO.map(([s, n]) => `<a class="row" href="market-lab">${badge(s)}<div class="nm"><b>${s}</b><small><span class="tag">NFO</span>${n}</small></div><span class="btn o sm">Open</span></a>`).join("")}</div></div>`;
    if (tab === "Indices") return `<div class="sec grid2" style="margin-top:14px">${O.indices.map((i) => `<a class="card" href="/stock/${i.sym}" style="display:block"><div class="muted">${esc(i.name)}</div><div class="num" style="font-size:24px;font-weight:600;margin:4px 0">${num(i.px)}</div><span class="num ${cls(i.chg)}">${signed(i.chg)} (${pct(i.pct)})</span></a>`).join("")}</div>`;
    return `<div class="sec grid2" style="margin-top:14px"><div class="card"><b>Order flow workspace</b><p class="note">Footprint, delta, CVD, volume profile, DOM, big trades and the multi-condition scanner.</p><a class="btn" href="market-lab">Open Market Lab</a></div><div class="card"><b>Estimated flow on any stock</b><p class="note">Stock pages have an Order Flow tab with delta and CVD <i>estimated</i> from price and volume (the free feed has no tick data).</p><a class="btn o" href="/stock/RELIANCE?tab=orderflow">Try on RELIANCE</a></div></div>`;
  };
  const paint = () => {
    root.innerHTML = `<div class="tabs" id="ct">${["Overview", "Stocks", "Futures & Options", "Indices", "Order Flow"].map((t) => `<button class="${t === tab ? "on" : ""}">${t}</button>`).join("")}</div><div id="hb">${body()}</div>`;
    root.querySelector("#ct").onclick = (e) => { const b = e.target.closest("button"); if (b) { tab = b.textContent; paint(); } };
    const tt = root.querySelector("#tt"); if (tt) tt.onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { trend = b.dataset.t; root.querySelector("#tr").innerHTML = trending(); bind(); sparkLoad(root, TRENDS[trend][1](O.stocks).slice(0, 8).map((s) => s.sym)); } };
    bind();
    if (O && (tab === "Overview" || tab === "Stocks")) sparkLoad(root, (tab === "Overview" ? TRENDS[trend][1](O.stocks) : O.stocks).slice(0, 8).map((s) => s.sym));
  };
  const bind = () => { root.querySelectorAll(".rows,.sectors").forEach((r) => (r.onclick = (e) => { go(e); const s = e.target.closest("[data-sec]"); if (s) { tab = "Stocks"; paint(); } })); };
  paint(); ctx.overview().then((o) => { O = o; paint(); });
}
