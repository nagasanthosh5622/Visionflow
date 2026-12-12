import { MKT, fmt, chg, fmtPct } from "./data.js";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const LOGO = `<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22D3EE"/><stop offset="1" stop-color="#6366F1"/></linearGradient></defs><circle cx="15" cy="15" r="11" fill="none" stroke="url(#lg)" stroke-width="2.4"/><path d="M23 23l6 6" stroke="url(#lg)" stroke-width="2.6" stroke-linecap="round"/><path d="M10 12v7M15 9v11M20 13v5" stroke="#10B981" stroke-width="2" stroke-linecap="round"/><path d="M10 14v2M20 15v1" stroke="#F43F5E" stroke-width="2" stroke-linecap="round" opacity=".0"/></svg>`;
export function Navbar({ onSymbol, onLogin, onSignup, onTheme }) {
  const el = document.createElement("header"); el.className = "nav";
  el.innerHTML = `<div class="nav-in">
    <a class="brand" href="./" aria-label="OrderLens home">${LOGO}<span>Order<b>Lens</b></span></a>
    <div class="search" role="search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="q" type="search" autocomplete="off" placeholder="Search NIFTY, BANKNIFTY, RELIANCE, BTC..." aria-label="Search symbols"><kbd>⌘K</kbd><ul id="res" class="res" hidden></ul></div>
    <div class="nav-r"><span class="pill" title="Market region">IN</span>
      <button class="icon-b" id="theme" aria-label="Toggle light/dark theme"><svg id="ti" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"></svg></button>
      <a href="login.html" class="link" id="n-login">Log in</a><a href="login.html?tab=signup" class="btn-s" id="n-signup">Get started</a></div></div>`;
  const q = el.querySelector("#q"), res = el.querySelector("#res");
  const icon = () => { const dark = document.documentElement.dataset.theme !== "light"; el.querySelector("#ti").innerHTML = dark ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' : '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'; };
  icon();
  el.querySelector("#theme").onclick = () => { onTheme(); icon(); };
  el.querySelector("#n-login").onclick = (e) => { e.preventDefault(); onLogin(); };
  el.querySelector("#n-signup").onclick = (e) => { e.preventDefault(); onSignup(); };
  let sel = -1, list = [];
  const draw = () => {
    const t = q.value.trim().toLowerCase(); list = t ? [...MKT.values()].filter((m) => m.sym.toLowerCase().includes(t) || m.name.toLowerCase().includes(t)).slice(0, 7) : [];
    res.hidden = !list.length; sel = list.length ? 0 : -1;
    res.innerHTML = list.map((m, i) => `<li role="option" data-s="${m.sym}" class="${i === sel ? "on" : ""}"><b>${esc(m.sym)}</b><span>${esc(m.name)}</span><i class="num ${chg(m.sym) >= 0 ? "up" : "dn"}">${fmtPct(chg(m.sym))}</i></li>`).join("");
  };
  const pick = (s) => { q.value = ""; res.hidden = true; onSymbol(s); };
  q.oninput = draw; q.onblur = () => setTimeout(() => (res.hidden = true), 150);
  q.onkeydown = (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + list.length) % (list.length || 1); [...res.children].forEach((c, i) => c.classList.toggle("on", i === sel)); } else if (e.key === "Enter" && list[sel]) pick(list[sel].sym); else if (e.key === "Escape") { q.blur(); res.hidden = true; } };
  res.onmousedown = (e) => { const li = e.target.closest("li"); if (li) pick(li.dataset.s); };
  addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); q.focus(); } });
  el.setUser = (u) => { const a = el.querySelector("#n-signup"), l = el.querySelector("#n-login"); if (u) { a.textContent = "Open terminal"; a.href = "app.html"; a.onclick = null; l.hidden = true; } };
  return el;
}
