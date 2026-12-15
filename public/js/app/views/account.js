import { theme } from "../boot.js";
import { esc } from "../ui.js";
export function Account(ctx, root) {
  const u = ctx.user || {};
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>Account</h2></div><div class="grid2"><div class="card"><b>${esc(u.displayName || "OrderLens user")}</b><p class="note">${esc(u.email || "")}</p><button class="btn o" id="lo">Log out</button></div>
    <div class="card"><b>Appearance</b><p class="note">Dark is the default.</p><button class="btn o" id="th">Switch to ${theme.get() === "dark" ? "light" : "dark"} mode</button></div>
    <div class="card"><b>Data</b><p class="note">Stock prices come from Yahoo Finance and are delayed. Market depth, peer averages and some fundamentals are simulated and labelled as such. Nothing here is investment advice, and OrderLens is not a SEBI-registered adviser.</p></div>
    <div class="card"><b>More</b><p><a class="btn o sm" href="market-lab">Market Lab</a> <a class="btn o sm" href="/lab">Lab (Smart Money, Swing)</a> <a class="btn o sm" href="classic.html">Classic dashboard</a></p></div></div>`;
  root.querySelector("#lo").onclick = ctx.logout; root.querySelector("#th").onclick = (e) => { theme.toggle(); e.target.textContent = `Switch to ${theme.get() === "dark" ? "light" : "dark"} mode`; };
}
