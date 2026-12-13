import { stockRow } from "./home.js";
import { esc, skel, ic, toast } from "../ui.js";
export function Lists(ctx, root) {
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>My Lists</h2><span class="note" id="md"></span></div><div id="wl">${skel(4)}</div>`;
  const draw = async () => {
    const [items, O] = await Promise.all([ctx.lists.list(), ctx.overview()]), by = new Map(O.stocks.map((s) => [s.sym, s]));
    root.querySelector("#md").textContent = ctx.lists.mode === "cloud" ? "Synced to your account" : "Saved in this browser only" + (ctx.lists.err ? ` (${ctx.lists.err})` : "");
    root.querySelector("#wl").innerHTML = items.length ? `<div class="rows card">${items.map((w) => { const s = by.get(w.symbol) || { sym: w.symbol, name: w.name, px: NaN, pct: NaN }; return `<div style="display:flex;align-items:center;background:var(--card);border-top:1px solid var(--line)"><div style="flex:1;min-width:0">${stockRow(s).replace('class="row"', 'class="row" style="border:0"')}</div><button class="ibtn" data-rm="${esc(w.symbol)}" aria-label="Remove ${esc(w.symbol)}" style="margin-right:10px">${ic("x", 16)}</button></div>`; }).join("")}</div>` : `<div class="card empty">${ic("star", 28)}<p>Your list is empty.</p><p class="note">Open any stock and tap <b>Following</b> to save it here.</p><a class="btn" href="#/home">Browse stocks</a></div>`;
    root.querySelector("#wl").onclick = async (e) => { const rm = e.target.closest("[data-rm]"); if (rm) { await ctx.lists.remove(rm.dataset.rm); toast("Removed"); draw(); return; } const r = e.target.closest("[data-go]"); if (r) location.assign("/stock/" + encodeURIComponent(r.dataset.go)); };
  };
  draw();
}
