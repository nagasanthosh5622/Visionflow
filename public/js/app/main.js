import { boot } from "./boot.js";
import { api } from "./api.js";
import { Shell } from "./shell.js";
import { Home } from "./views/home.js";
import { Lists } from "./views/lists.js";
import { Orders } from "./views/orders.js";
import { Account } from "./views/account.js";
import { Tool } from "./views/tools.js";

const ctx = await boot({ guest: new URLSearchParams(location.search).has("guest") });
let ov = null, ovAt = 0;
ctx.overview = () => { if (ov && Date.now() - ovAt < 18e4) return ov; ovAt = Date.now(); return (ov = api.overview().then((o) => { shell.setIndices(o.indices); return o; })); };
const shell = Shell(ctx); document.body.append(shell);
function route() {
  const h = (location.hash || "#/home").replace(/^#\//, "").split("?")[0], [a, b] = h.split("/"); shell.view.innerHTML = ""; scrollTo(0, 0);
  const V = { home: Home, lists: Lists, orders: Orders, account: Account }[a];
  if (a === "tool") { shell.setActive(b); Tool(ctx, shell.view, b || "scan"); } else { shell.setActive(V ? a : "home"); (V || Home)(ctx, shell.view); }
  document.title = "OrderLens";
}
addEventListener("hashchange", route); route(); ctx.overview(); setInterval(() => { ov = null; ctx.overview().then(() => (location.hash === "" || location.hash === "#/home") && route()); }, 18e4);
