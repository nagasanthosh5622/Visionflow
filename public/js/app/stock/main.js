import { boot, theme } from "../boot.js";
import { api } from "../api.js";
import { SearchModal } from "../search.js";
import { recents } from "../store.js";
import { esc, num, signed, pct, cls, ic, badge, skel, srcTag, toast } from "../ui.js";
import { bySym, STOCKS, INDICES } from "../../shared/universe.js";
import { Summary } from "./summary.js";
import { Market } from "./market.js";
import { Charts } from "./charts.js";
import { Fundamentals } from "./fundamentals.js";
import { OrderFlow } from "./orderflow.js";

const TABS = ["Summary", "Market", "Charts", "Fundamentals", "Order Flow"], KEYS = ["summary", "market", "charts", "fundamentals", "orderflow"];
const sym = decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() || "").toUpperCase().replace(/[^A-Z0-9&.\-^]/g, "");
const qp = new URLSearchParams(location.search);
let exch = qp.get("exch") === "BSE" ? "BSE" : "NSE", tab = Math.max(0, KEYS.indexOf(qp.get("tab") || "summary"));
const ctx = await boot({ guest: qp.has("guest") });
document.body.innerHTML = `<header class="sx-hd"><div class="sx-top"><a class="ibtn" href="/app" aria-label="Back">${ic("back")}</a>${badge(sym, 34)}<div class="t"><button class="sym" id="sw" aria-label="Switch stock">${esc(sym)} <span style="font-size:12px">▾</span></button><small id="nm">Loading…</small></div>
  <div class="seg" id="ex"><button data-e="NSE">NSE</button><button data-e="BSE">BSE</button></div><div class="sx-px"><b class="num" id="px">–</b><span class="num" id="ch"></span></div><button class="ibtn" id="th" aria-label="Toggle theme">${ic(theme.get() === "dark" ? "sun" : "moon")}</button></div>
  <nav class="sx-tabs" id="tb" role="tablist">${TABS.map((t, i) => `<button role="tab" data-i="${i}">${t}</button>`).join("")}</nav></header>
  <main class="sx-body" id="body"></main>
  <div class="sx-act"><div><a class="btn" id="cta" href="#">Add to Trade Plan</a><button class="btn o" id="al">${ic("bell", 16)} Alerts</button><button class="btn o" id="fl">${ic("star", 16)} <span>Follow</span></button></div></div>`;
const $ = (s) => document.querySelector(s); let D = null, cleanup = null, following = false;
const search = SearchModal({ onPick: (x) => { recents.add(x); if (x.type === "FUT") location.assign("/market-lab"); else location.assign("/stock/" + encodeURIComponent(x.sym)); } }); document.body.append(search.el || search);
$("#sw").onclick = () => (search.open ? search.open() : search.show?.());
$("#th").onclick = () => { theme.toggle(); $("#th").innerHTML = ic(theme.get() === "dark" ? "sun" : "moon"); };
const setUrl = () => { const u = new URL(location.href); u.searchParams.set("tab", KEYS[tab]); exch === "BSE" ? u.searchParams.set("exch", "BSE") : u.searchParams.delete("exch"); history.replaceState(null, "", u); };
function paintHead() {
  document.querySelectorAll("#ex button").forEach((b) => b.classList.toggle("on", b.dataset.e === exch)); document.querySelectorAll("#tb button").forEach((b) => { const on = +b.dataset.i === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  const isIdx = sym.startsWith("^") || INDICES.some((i) => i.sym === sym); $("#cta").textContent = tab === 4 ? "Add to Trade Plan" : "Order Flow View"; $("#cta").href = tab === 4 ? `/app#/tool/risk?sym=${encodeURIComponent(sym)}&entry=${D ? D.quote.px : ""}` : "#"; $("#cta").onclick = tab === 4 ? null : (e) => { e.preventDefault(); go(4); };
  if (tab !== 4) { $("#cta").textContent = "Order Flow View"; } else $("#cta").textContent = "Add to Trade Plan";
  if (isIdx) $("#cta").title = "Indices are not tradable instruments";
}
function paintQuote() { const q = D.quote; $("#nm").textContent = `${q.name || bySym[sym]?.name || sym} · ${exch}`; $("#px").textContent = "₹" + num(q.px); $("#ch").textContent = `${signed(q.chg)} (${pct(q.pct)})`; $("#ch").className = "num " + cls(q.pct); document.title = `${sym} ${num(q.px)} · OrderLens`; }
async function render() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; } const b = $("#body"); b.innerHTML = skel(4, 120); paintHead(); setUrl();
  if (!D) return; b.innerHTML = ""; const el = document.createElement("div"); b.append(el);
  const f = [(r) => Summary(r, ctx, D, exch, () => go(2)), (r) => Market(r, D), (r) => Charts(r, D, exch), (r) => Fundamentals(r, D), (r) => OrderFlow(r, D, exch)][tab]; cleanup = f(el);
}
const go = (i) => { tab = i; render(); scrollTo(0, 0); };
async function load() { D = null; $("#px").textContent = "–"; render(); D = await api.summary(sym, exch); D.symbol = sym; recents.add({ sym, name: D.quote.name || sym, type: "EQ" }); paintQuote(); render(); }
$("#tb").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) go(+b.dataset.i); };
$("#ex").onclick = (e) => { const b = e.target.closest("[data-e]"); if (b && b.dataset.e !== exch) { exch = b.dataset.e; load(); } };
$("#al").onclick = () => toast("Price alerts need a server-side checker that isn't built yet. Nothing was saved.");
async function paintFollow() { following = await ctx.lists.has(sym); $("#fl").classList.toggle("on", following); $("#fl span").textContent = following ? "Following" : "Follow"; }
$("#fl").onclick = async () => { try { following = await ctx.lists.toggle({ symbol: sym, exchange: exch, name: D?.quote.name || sym }); toast(following ? `${sym} added to My Lists` : `${sym} removed`); } catch { toast("Could not update your list"); } paintFollow(); };
paintFollow(); load();
