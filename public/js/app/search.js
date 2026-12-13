// Full-screen (mobile) / centred (desktop) symbol search with Recent Searches and EQ / FUT / INDEX filters.
import { SEARCH } from "../shared/universe.js";
import { recents } from "./store.js";
import { $, $$, esc, badge, ic } from "./ui.js";
export function SearchModal({ onPick }) {
  const el = document.createElement("div"); el.className = "modal"; el.hidden = true; let f = "ALL", list = [], sel = 0;
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="Search symbols"><div class="sh">${ic("search")}<input id="sq" autocomplete="off" placeholder="Search stocks, F&O, indices..." aria-label="Search"><button class="ibtn" id="sx" aria-label="Close">${ic("x", 18)}</button></div>
    <div class="pillrow">${["ALL", "EQ", "FUT", "INDEX"].map((x) => `<button data-f="${x}" class="${x === f ? "on" : ""}">${x === "ALL" ? "All" : x}</button>`).join("")}</div><div class="sres" id="sr"></div></div>`;
  const draw = () => {
    const q = $("#sq", el).value.trim().toLowerCase(); let items;
    if (!q) { const r = recents.list().filter((x) => f === "ALL" || x.type === f); items = r; $("#sr", el).innerHTML = (r.length ? `<h4>Recent searches <a href="#" id="clr" style="float:right;text-transform:none;color:var(--p1)">Clear</a></h4>` : `<h4>Popular</h4>`); if (!r.length) items = SEARCH.filter((x) => (f === "ALL" || x.type === f)).slice(0, 8); }
    else { items = SEARCH.filter((x) => (f === "ALL" || x.type === f) && (x.sym.toLowerCase().includes(q) || x.name.toLowerCase().includes(q))).sort((a, b) => +b.sym.toLowerCase().startsWith(q) - +a.sym.toLowerCase().startsWith(q)).slice(0, 25); $("#sr", el).innerHTML = items.length ? "" : `<div class="empty">No match for “${esc(q)}”.</div>`; }
    list = items; sel = 0;
    $("#sr", el).insertAdjacentHTML("beforeend", items.map((x, i) => `<div class="sr ${i === 0 ? "on" : ""}" data-i="${i}">${badge(x.sym)}<span class="nm"><b>${esc(x.sym)}</b><small>${esc(x.name)}</small></span><span class="tag">${x.type}</span><span class="tag">${x.ex}</span></div>`).join(""));
    const c = $("#clr", el); if (c) c.onclick = (e) => { e.preventDefault(); recents.clear(); draw(); };
  };
  const pick = (x) => { recents.add({ sym: x.sym, name: x.name, type: x.type, ex: x.ex }); el.close(); onPick(x); };
  el.open = () => { el.hidden = false; document.body.classList.add("lock"); $("#sq", el).value = ""; f = "ALL"; $$("[data-f]", el).forEach((b) => b.classList.toggle("on", b.dataset.f === "ALL")); draw(); setTimeout(() => $("#sq", el).focus(), 30); };
  el.close = () => { el.hidden = true; document.body.classList.remove("lock"); };
  $("#sx", el).onclick = el.close; el.addEventListener("mousedown", (e) => { if (e.target === el) el.close(); });
  $("#sq", el).oninput = draw;
  $(".pillrow", el).onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; f = b.dataset.f; $$("[data-f]", el).forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  $("#sr", el).onclick = (e) => { const r = e.target.closest(".sr"); if (r) pick(list[+r.dataset.i]); };
  el.addEventListener("keydown", (e) => { const rows = $$(".sr", el); if (e.key === "Escape") el.close(); else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % (rows.length || 1); rows.forEach((r, i) => r.classList.toggle("on", i === sel)); rows[sel]?.scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter" && list[sel]) pick(list[sel]); });
  addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); el.open(); } });
  return el;
}
export const goTo = (x) => { if (x.type === "FUT") location.assign("market-lab"); else location.assign("/stock/" + encodeURIComponent(x.sym)); };
