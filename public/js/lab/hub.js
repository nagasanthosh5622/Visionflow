import { boot, theme } from "../app/boot.js";
import { api } from "../app/api.js";
import { ic, esc } from "../app/ui.js";
import { STOCKS, INDICES } from "../shared/universe.js";
import { Smart } from "./smart.js";
import { Replay } from "./replay.js";
import { Sector } from "./sector.js";
import { SwingLab } from "./swinglab.js";
import { Research } from "./research.js";
const TABS = [["smart", "Smart Money"], ["sector", "Sector Map"], ["swing", "Swing Lab"], ["replay", "Replay"], ["research", "Research"]];
const qp = new URLSearchParams(location.search);
let tab = TABS.some(([k]) => k === qp.get("tab")) ? qp.get("tab") : "smart", sym = (qp.get("sym") || "RELIANCE").toUpperCase().replace(/[^A-Z0-9&.\-^]/g, "");
const ctx = await boot({ guest: qp.has("guest") });
let ov = null; ctx.overview = () => (ov ||= api.overview());
document.body.innerHTML = `<header class="sx-hd"><div class="sx-top"><a class="ibtn" href="/app" aria-label="Back">${ic("back")}</a><div class="t"><b style="font-size:17px">Lab</b><small>Smart money, sectors, swing backtests, replay, research</small></div><a class="btn o sm" href="/market-lab">Order-flow workspace</a><a class="btn o sm" href="/engine">Signal Engine</a><button class="ibtn" id="th" aria-label="Toggle theme">${ic(theme.get() === "dark" ? "sun" : "moon")}</button></div>
  <nav class="sx-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-t="${k}">${l}</button>`).join("")}</nav></header>
  <main class="sx-body" style="padding-bottom:40px"><div class="ctb" id="sy" style="margin-bottom:8px"><label class="ck" style="margin:0">Symbol</label><input id="si" list="sl" value="${esc(sym)}" style="width:150px" aria-label="Symbol" autocomplete="off"><datalist id="sl">${[...STOCKS, ...INDICES].map((s) => `<option value="${s.sym}">${esc(s.name || "")}</option>`).join("")}</datalist><button class="btn sm" id="sg">Go</button></div><div id="v"></div>
  <p class="note" style="margin-top:18px">OrderLens is an educational tool, not a SEBI-registered adviser. Market data is delayed and may be simulated where labelled. Nothing here is a recommendation to buy or sell.</p></main>`;
const $ = (s) => document.querySelector(s); let clean = null;
function show() {
  if (clean) { try { clean(); } catch {} clean = null; } document.querySelectorAll(".sx-tabs button").forEach((b) => { const on = b.dataset.t === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  $("#sy").style.display = ["sector", "swing"].includes(tab) ? "none" : ""; const u = new URL(location.href); u.searchParams.set("tab", tab); u.searchParams.set("sym", sym); history.replaceState(null, "", u);
  const v = $("#v"); v.innerHTML = ""; const el = document.createElement("div"); v.append(el); document.title = TABS.find(([k]) => k === tab)[1] + " · Lab · OrderLens";
  clean = { smart: Smart, sector: Sector, swing: SwingLab, replay: Replay, research: Research }[tab](el, ctx, sym);
}
document.querySelector(".sx-tabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { tab = b.dataset.t; show(); } };
const go = () => { const s = $("#si").value.trim().toUpperCase().replace(/[^A-Z0-9&.\-^]/g, ""); if (s) { sym = s; show(); } };
$("#sg").onclick = go; $("#si").onkeydown = (e) => e.key === "Enter" && go();
$("#th").onclick = () => { theme.toggle(); $("#th").innerHTML = ic(theme.get() === "dark" ? "sun" : "moon"); };
show();
