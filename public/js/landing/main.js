import { startTicks, onTick, get, fmt, chg, fmtPct } from "./data.js";
import { Navbar } from "./Navbar.js";
import { HeroSection } from "./HeroSection.js";
import { MainChart } from "./MainChart.js";
import { MarketBentoGrid } from "./MarketBentoGrid.js";
import { AuthModal } from "./AuthModal.js";

const root = document.documentElement;
try { const t = localStorage.getItem("ol-theme"); if (t) root.dataset.theme = t; } catch {}
const toggleTheme = () => { const n = root.dataset.theme === "light" ? "dark" : "light"; root.dataset.theme = n; try { localStorage.setItem("ol-theme", n); } catch {} };

const app = document.getElementById("app");
const modal = AuthModal({ onUser: (u) => nav.setUser(u) });
const chart = MainChart(), bento = MarketBentoGrid();
const nav = Navbar({ onSymbol: (s) => { chart.set(s); chart.scrollIntoView({ behavior: "smooth", block: "center" }); }, onLogin: () => modal.open("login"), onSignup: () => modal.open("signup"), onTheme: toggleTheme });
const hero = HeroSection({ onLaunch: () => (nav.querySelector("#n-signup").textContent === "Open terminal" ? location.assign("app.html") : modal.open("signup")) });
const foot = document.createElement("footer"); foot.className = "foot";
foot.innerHTML = `<p>All prices, charts and order-flow figures on this page are <b>simulated demo data</b>. OrderLens is an educational analytics tool, not investment advice, and is not a SEBI-registered adviser. Markets involve risk.</p><p><a href="market-lab">Market Lab</a> · <a href="login.html">Log in</a></p>`;
app.append(nav, hero, chart, bento, foot, modal);

// Live paint: update every [data-px]/[data-chg] with a brief green/red flash when the value moves.
function paint(only) {
  document.querySelectorAll("[data-px],[data-chg]").forEach((n) => {
    const s = n.dataset.px || n.dataset.chg; if (only && !only.includes(s)) return; const m = get(s); if (!m) return;
    const t = n.dataset.px ? fmt(s) : fmtPct(chg(s)); if (n.textContent === t) return; n.textContent = t;
    if (n.dataset.chg) n.className = "num chg " + (chg(s) >= 0 ? "up" : "dn");
    if (n.dataset.px) { n.classList.remove("fu", "fd"); void n.offsetWidth; n.classList.add(m.dir >= 0 ? "fu" : "fd"); }
  });
}
document.querySelectorAll("[data-chg]").forEach((n) => (n.className = "num chg " + (chg(n.dataset.chg) >= 0 ? "up" : "dn")));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
onTick((touched) => { paint(touched); chart.refresh(); });
if (!reduce) { startTicks(1400); setInterval(() => bento.live(), 2500); }
modal.watch();
const tab = new URLSearchParams(location.search).get("tab"); if (tab === "signup" || tab === "login") modal.open(tab);
document.addEventListener("visibilitychange", () => { /* ticks are cheap; nothing to pause */ });
