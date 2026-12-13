import { esc, num, skel } from "../ui.js";
export function Orders(ctx, root) {
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>Orders &amp; trade plans</h2></div><p class="note">OrderLens doesn't place orders. This is where your saved trade plans live (entry, stop, target and size from the Risk Planner).</p><div id="pl">${skel(3)}</div><a class="btn" href="#/tool/risk" style="margin-top:12px">New trade plan</a>`;
  const draw = async () => {
    const { collection, query, where, orderBy, getDocs, deleteDoc, doc } = ctx.fs; let docs = [];
    try { docs = (await getDocs(query(collection(ctx.db, "plans"), where("uid", "==", ctx.user.uid), orderBy("createdAt", "desc")))).docs; } catch (e) { root.querySelector("#pl").innerHTML = `<div class="card empty">Couldn't load plans (${esc(e.code || e.message)}). The first load can need a Firestore index; the console error has a link to create it.</div>`; return; }
    root.querySelector("#pl").innerHTML = docs.length ? `<div class="card scroll" style="padding:0"><table class="t"><thead><tr><th>Symbol</th><th>Side</th><th>Entry</th><th>Stop</th><th>Target</th><th>Qty</th><th></th></tr></thead><tbody>${docs.map((d) => { const p = d.data(); return `<tr><td><b>${esc(p.symbol)}</b></td><td class="${p.side === "LONG" ? "up" : "dn"}">${esc(p.side)}</td><td class="num">${num(p.entry)}</td><td class="num">${num(p.stop)}</td><td class="num">${p.target ? num(p.target) : "–"}</td><td class="num">${p.qty}</td><td><button class="btn o sm" data-d="${d.id}">Delete</button></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="card empty">No saved plans yet.</div>`;
    root.querySelectorAll("[data-d]").forEach((b) => (b.onclick = async () => { await deleteDoc(doc(ctx.db, "plans", b.dataset.d)); draw(); }));
  };
  draw();
}
