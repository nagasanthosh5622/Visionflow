import { api } from "../app/api.js";
import { read } from "./smc.js";
import { SmartChart } from "./smartchart.js";
import { esc, num, pct, cls, srcTag, skel } from "../app/ui.js";
import { STOCKS, SECTORS } from "../shared/universe.js";
export const sessions = (bars) => { const m = new Map(); for (const b of bars) { const d = Math.floor((b.t + 19800) / 86400); (m.get(d) || m.set(d, []).get(d)).push(b); } return m; };
export const dayLabel = (d) => new Date(d * 86400000).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const levelsPanel = (r) => !r ? `<p class="note">Not enough candles yet.</p>` : `<div class="mg" style="grid-template-columns:repeat(2,1fr)"><div><small>Structure bias</small><b class="${r.bias === "bullish" ? "up" : r.bias === "bearish" ? "dn" : ""}">${r.bias}</b></div><div><small>Last break</small><b>${r.structure.last ? `${r.structure.last.type} ${r.structure.last.dir === "bull" ? "up" : "down"} @ ${num(r.structure.last.level)}` : "–"}</b></div><div><small>VWAP</small><b class="num">${r.vwap ? num(r.vwap) : "–"}</b></div><div><small>Buyers' share of volume</small><b class="num">${r.buyersPct ?? "–"}${r.buyersPct != null ? "%" : ""}</b></div></div>
  <h4 style="margin:14px 0 6px">Order blocks (nearest unbroken)</h4>${r.orderBlocks.map((z) => `<div class="irow">${z.dir > 0 ? "Bull" : "Bear"} OB <span class="num">${num(z.lo)} – ${num(z.hi)}</span> <small class="note">${z.tested ? "tested" : "untested"} · ${pct(z.distPct)}</small></div>`).join("") || '<p class="note">None open.</p>'}
  <h4 style="margin:14px 0 6px">Fair value gaps (unfilled)</h4>${r.fvgs.map((z) => `<div class="irow">${z.dir > 0 ? "Bull" : "Bear"} FVG <span class="num">${num(z.lo)} – ${num(z.hi)}</span> <small class="note">${esc(z.status)} · ${pct(z.distPct)}</small></div>`).join("") || '<p class="note">None open.</p>'}
  <h4 style="margin:14px 0 6px">Liquidity</h4><div class="note num">PDH ${num(r.liquidity.pdh)} · PDL ${num(r.liquidity.pdl)} · OR ${num(r.liquidity.orHi)} / ${num(r.liquidity.orLo)}${r.liquidity.swept.length ? " · swept: " + esc(r.liquidity.swept.join(", ")) : ""}</div>
  <h4 style="margin:14px 0 6px">Support / resistance zones</h4>${r.zones.slice(0, 6).map((z) => `<div class="irow"><span class="${z.type === "support" ? "up" : "dn"}">${z.type}</span> <span class="num">${num(z.low)} – ${num(z.high)}</span> <small class="note">${z.touches} touches</small></div>`).join("") || '<p class="note">None found.</p>'}
  <h4 style="margin:14px 0 6px">Today's events</h4><div class="note">${r.events.map((e) => `<div><b class="num">${e.time}</b> ${esc(e.text)}</div>`).join("") || "No events yet."}</div>`;
export function Smart(root, ctx, sym0) {
  let sym = sym0, chart = null, gone = false, bars = [], src = "", flt = "All"; const show = { structure: true, zones: true, vwap: true, levels: true };
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>Strongest &amp; weakest</h2><span id="ms"></span></div><div class="pillrow" id="sc" style="overflow-x:auto;padding:10px 0;scrollbar-width:none"></div><div class="grid2" id="mv"></div>
    <div class="card" style="margin-top:14px"><div class="ctb"><b id="ct"></b><select id="tf"><option value="5m">5m</option><option value="15m">15m</option></select><span id="so"></span></div>
    <div class="ctb">${[["structure", "BOS / CHoCH"], ["zones", "Order blocks + FVG"], ["vwap", "VWAP"], ["levels", "Liquidity levels"]].map(([k, l]) => `<label class="ck"><input type="checkbox" data-k="${k}" checked>${l}</label>`).join("")}</div>
    <div id="cb"><div class="cmsg">Loading…</div></div><p class="note">Zones and signals are mechanical readings of price structure for study. They are not buy or sell recommendations. Data is delayed.</p></div>
    <div class="card" style="margin-top:12px" id="pn">${skel(3, 40)}</div>`;
  const $ = (s) => root.querySelector(s);
  ctx.overview().then((o) => { if (gone) return; $("#ms").innerHTML = srcTag(o.source); const secs = ["All", ...SECTORS]; $("#sc").innerHTML = secs.map((s) => `<button class="${s === flt ? "on" : ""}" data-s="${s}">${s}</button>`).join(""); movers(o); $("#sc").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) { flt = b.dataset.s; $("#sc").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); movers(o); } };
    function movers(o) { const l = o.stocks.filter((s) => flt === "All" || s.sector === flt).sort((a, b) => b.pct - a.pct), row = (s) => `<a class="row" href="#" data-sym="${s.sym}"><div class="nm"><b>${s.sym}</b><small>${esc(s.sector)}</small></div><div class="num ${cls(s.pct)}" style="margin-left:auto">${pct(s.pct)}</div></a>`;
      $("#mv").innerHTML = `<div class="rows card"><b style="padding:8px 12px;display:block">Strongest</b>${l.slice(0, 5).map(row).join("")}</div><div class="rows card"><b style="padding:8px 12px;display:block">Weakest</b>${l.slice(-5).reverse().map(row).join("")}</div>`; $("#mv").onclick = (e) => { const a = e.target.closest("[data-sym]"); if (a) { e.preventDefault(); load(a.dataset.sym); scrollTo(0, $("#ct").offsetTop - 80); } }; } });
  async function load(s) {
    sym = s; $("#ct").textContent = sym; $("#cb").innerHTML = `<div class="cmsg">Loading…</div>`; const r = await api.candles(sym, "NSE", $("#tf").value, "5d"); if (gone) return; bars = r.bars || []; src = r.source; $("#so").innerHTML = srcTag(src);
    if (chart) { chart.destroy(); chart = null; }
    const rd = read(bars, 2); $("#pn").innerHTML = levelsPanel(rd);
    try { chart = await SmartChart($("#cb")); if (gone) return chart.destroy(); chart.set(bars, rd, { show }); } catch (e) { $("#cb").innerHTML = `<div class="cmsg">${esc(e.message)}</div>`; }
    root.dataset.rd = rd ? "1" : "0";
  }
  root.querySelectorAll("[data-k]").forEach((i) => (i.onchange = () => { show[i.dataset.k] = i.checked; if (chart) chart.set(bars, read(bars, 2), { show, fit: false }); }));
  $("#tf").onchange = () => load(sym); load(sym);
  return () => { gone = true; if (chart) chart.destroy(); };
}
