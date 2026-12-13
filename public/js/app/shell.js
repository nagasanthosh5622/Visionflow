import { theme } from "./boot.js";
import { SearchModal, goTo } from "./search.js";
import { $, $$, esc, num, signed, pct, cls, ic, toast } from "./ui.js";
const NAV = [["home", "Home", "home", "#/home"], ["lists", "My Lists", "list", "#/lists"], ["orders", "Orders", "orders", "#/orders"], ["lab", "Market Lab", "lab", "market-lab"], ["account", "Account", "user", "#/account"]];
export function Shell(ctx) {
  const el = document.createElement("div"); el.className = "shell"; const who = ctx.user ? ctx.user.displayName || ctx.user.email || "Account" : "Guest";
  const item = ([id, label, icon, href], cl) => (href.startsWith("#") ? `<a class="${cl}" data-n="${id}" href="${href}">${ic(icon)}<span>${label}</span></a>` : `<a class="${cl}" data-n="${id}" href="${href}">${ic(icon)}<span>${label}</span></a>`);
  el.innerHTML = `<aside class="sb"><a class="logo" href="#/home" style="margin:4px 8px 16px">${ic("flow", 22)}<span>Order<b>Lens</b></span></a>${NAV.map((n) => item(n, "nv")).join("")}
      <div style="height:1px;background:var(--line);margin:10px 4px"></div><a class="nv" data-n="scan" href="#/tool/scan">${ic("scan")}<span>Scanner</span></a><a class="nv" data-n="ai" href="#/tool/ai">${ic("ai")}<span>AI Analyst</span></a><a class="nv" data-n="risk" href="#/tool/risk">${ic("shield")}<span>Risk Planner</span></a>
      <div style="flex:1"></div><a class="nv" href="classic.html">${ic("chart")}<span>Classic dashboard</span></a></aside>
    <div class="col"><div class="idx" id="idx"></div>
      <header class="hd"><a class="logo" href="#/home">${ic("flow", 22)}<span>Order<b>Lens</b></span></a><button class="srch" id="sbtn" aria-label="Open search">${ic("search", 18)}<span>Search stocks, F&amp;O, indices...</span></button>
        <div class="hd-r" style="position:relative"><button class="ibtn" id="th" aria-label="Toggle theme"></button><button class="ibtn" id="bl" aria-label="Alerts">${ic("bell")}</button><button class="ibtn" id="pf" aria-label="Profile" style="background:var(--grad);color:var(--on);font-weight:700;border:0">${esc(who[0].toUpperCase())}</button>
          <div class="pop" id="bp" hidden><b>Alerts</b><p class="note" style="margin:6px 0 0">No alerts yet. Price alerts need a background checker on the server, which isn't built yet.</p></div>
          <div class="pop" id="pp" hidden><b>${esc(who)}</b><p class="note" style="margin:2px 0 10px">${esc(ctx.user?.email || "Not signed in")}</p><a class="btn o sm" href="#/account" style="width:100%;margin-bottom:6px">Account</a><button class="btn o sm" id="lo" style="width:100%">Log out</button></div></div></header>
      <main id="view"></main></div>
    <nav class="bn" aria-label="Primary">${NAV.map((n) => item(n, "")).join("")}</nav>`;
  const search = SearchModal({ onPick: goTo }); el.append(search);
  const th = () => ($("#th", el).innerHTML = ic(theme.get() === "dark" ? "sun" : "moon")); th();
  $("#th", el).onclick = () => { theme.toggle(); th(); };
  $("#sbtn", el).onclick = () => search.open();
  const pops = ["bp", "pp"]; const tog = (id) => pops.forEach((p) => ($("#" + p, el).hidden = p !== id ? true : !$("#" + p, el).hidden));
  $("#bl", el).onclick = (e) => { e.stopPropagation(); tog("bp"); }; $("#pf", el).onclick = (e) => { e.stopPropagation(); tog("pp"); };
  document.addEventListener("click", () => pops.forEach((p) => ($("#" + p, el).hidden = true)));
  $("#lo", el).onclick = ctx.logout;
  el.view = $("#view", el);
  el.setActive = (id) => $$("[data-n]", el).forEach((a) => a.classList.toggle("on", a.dataset.n === id));
  el.setIndices = (list) => {
    const want = ["SENSEX", "NIFTY", "BANKNIFTY", "INDIAVIX"];
    $("#idx", el).innerHTML = want.map((s) => { const i = (list || []).find((x) => x.sym === s); return i ? `<div class="ix" data-s="${s}"><small>${esc(i.name)}</small><div><b class="num">${num(i.px)}</b><span class="num ${cls(i.chg)}">${signed(i.chg)}</span><span class="num ${cls(i.pct)}">${pct(i.pct)}</span></div></div>` : `<div class="ix"><small>${s}</small><div class="sk" style="height:16px;width:110px;margin:2px 0"></div></div>`; }).join("");
  };
  $("#idx", el).onclick = (e) => { const i = e.target.closest(".ix[data-s]"); if (i) location.assign("/stock/" + i.dataset.s); };
  el.setIndices(null);
  return el;
}
