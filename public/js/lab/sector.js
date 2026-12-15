import { api } from "../app/api.js";
import { pool, cached } from "./pool.js";
import { STOCKS, SECTORS } from "../shared/universe.js";
import { esc, pct, cls, srcTag, skel } from "../app/ui.js";
const PER = { today: ["Today", 1], week: ["This week", 5], month: ["This month", 21] };
const ret = (bars, n) => (bars.length > n ? (bars.at(-1).c / bars.at(-1 - n).c - 1) * 100 : null);
const avg = (a) => { const x = a.filter(Number.isFinite); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; };
export function Sector(root) {
  let per = "today", gone = false, D = null, open = null;
  root.innerHTML = `<div class="ctb"><div class="grp" id="pp">${Object.entries(PER).map(([k, [l]]) => `<button data-p="${k}" class="${k === per ? "on" : ""}">${l}</button>`).join("")}</div><span id="so"></span></div><div id="bd">${skel(6, 56)}</div><div id="pg" class="note"></div>
    <p class="note">Each sector is the equal-weighted average of its stocks in the OrderLens universe (not the NSE sector index). "vs Nifty" = sector return minus the Nifty 50 return over the same period. Returns use daily closes, so "Today" is the latest close vs the previous one.</p>`;
  const $ = (s) => root.querySelector(s);
  const draw = () => { if (!D) return; const rows = D.sectors.map((s) => ({ ...s, r: s.ret[per], rel: s.ret[per] != null && D.nifty[per] != null ? s.ret[per] - D.nifty[per] : null })).sort((a, b) => (b.rel ?? -99) - (a.rel ?? -99)), mx = Math.max(1, ...rows.map((r) => Math.abs(r.rel ?? 0)));
    $("#bd").innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between"><b>Sector vs Nifty · ${PER[per][0]}</b><span class="num ${cls(D.nifty[per])}">Nifty ${pct(D.nifty[per])}</span></div>${rows.map((r) => `<div data-sec="${esc(r.name)}" style="padding:9px 0;border-bottom:1px solid var(--line);cursor:pointer"><div style="display:flex;justify-content:space-between"><b>${esc(r.name)}</b><span class="num ${cls(r.r)}">${pct(r.r)} <small class="note">vs Nifty ${r.rel == null ? "–" : (r.rel >= 0 ? "+" : "") + r.rel.toFixed(2)}</small></span></div><div style="height:6px;border-radius:3px;background:var(--card2);margin-top:6px;position:relative"><i style="position:absolute;top:0;bottom:0;border-radius:3px;background:var(${(r.rel ?? 0) >= 0 ? "--up" : "--dn"});${(r.rel ?? 0) >= 0 ? `left:50%;width:${(Math.abs(r.rel ?? 0) / mx) * 50}%` : `right:50%;width:${(Math.abs(r.rel ?? 0) / mx) * 50}%`}"></i><b style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--muted)"></b></div>${open === r.name ? `<div class="rows" style="margin-top:8px">${r.stocks.slice().sort((a, b) => (b.ret[per] ?? -99) - (a.ret[per] ?? -99)).map((s) => `<a class="row" href="/stock/${s.sym}"><div class="nm"><b>${s.sym}</b></div><div class="num ${cls(s.ret[per])}" style="margin-left:auto">${pct(s.ret[per])}</div></a>`).join("")}</div>` : ""}</div>`).join("")}</div>`; };
  $("#pp").onclick = (e) => { const b = e.target.closest("[data-p]"); if (!b) return; per = b.dataset.p; $("#pp").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  $("#bd").onclick = (e) => { const r = e.target.closest("[data-sec]"); if (r && !e.target.closest("a")) { open = open === r.dataset.sec ? null : r.dataset.sec; draw(); } };
  (async () => {
    const syms = ["^NSEI", ...STOCKS.map((s) => s.sym)]; let src = "yahoo";
    const res = await cached("ol:sector:v1", 5 * 6e4, async () => { const o = await pool(syms, 6, async (s) => { const r = await api.candles(s, "NSE", "1d", "3mo"); if (r.source !== "yahoo") src = "simulated"; return (r.bars || []).map((b) => ({ c: b.c })).slice(-30); }, (d, n) => !gone && ($("#pg").textContent = d < n ? `Loading ${d}/${n} stocks…` : "")); return { o, src }; });
    if (gone) return; $("#pg").textContent = ""; $("#so").innerHTML = srcTag(res.src);
    const R = (b) => Object.fromEntries(Object.entries(PER).map(([k, [, n]]) => [k, b ? ret(b, n) : null]));
    D = { nifty: R(res.o["^NSEI"]), sectors: SECTORS.map((name) => { const st = STOCKS.filter((s) => s.sector === name).map((s) => ({ sym: s.sym, ret: R(res.o[s.sym]) })); return { name, stocks: st, ret: Object.fromEntries(Object.keys(PER).map((k) => [k, avg(st.map((s) => s.ret[k]))])) }; }) }; draw();
  })();
  return () => { gone = true; };
}
