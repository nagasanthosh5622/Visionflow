import { MKT, fmt, chg, fmtPct } from "./data.js";
const TICKER = ["NIFTY", "SENSEX", "BANKNIFTY", "SPX", "USDINR", "BTCUSD"];
export function HeroSection({ onLaunch }) {
  const el = document.createElement("section"); el.className = "hero";
  const wave = (k, amp, ph) => { let d = ""; for (let x = 0; x <= 1200; x += 20) d += (x ? "L" : "M") + x + " " + (110 + amp * Math.sin((2 * Math.PI * k * x) / 1200 + ph) + amp * 0.4 * Math.sin((2 * Math.PI * k * 3 * x) / 1200 + ph * 2)).toFixed(1); return d; };
  const cols = 48, rows = 7; let heat = ""; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) heat += `<rect x="${c * 25}" y="${r * 14}" width="24" height="13" rx="2" class="hm" data-r="${r}"/>`;
  el.innerHTML = `<div class="hero-bg" aria-hidden="true">
      <div class="glow g1"></div><div class="glow g2"></div>
      <svg class="heat" viewBox="0 0 1200 98" preserveAspectRatio="none">${heat}</svg>
      <div class="waves"><svg viewBox="0 0 1200 220" preserveAspectRatio="none" width="200%" height="100%"><defs><linearGradient id="wg" x1="0" x2="1"><stop offset="0" stop-color="#22D3EE"/><stop offset="1" stop-color="#6366F1"/></linearGradient></defs>
        <g id="w"><path d="${wave(2, 22, 0)}" class="wv a"/><path d="${wave(3, 16, 1.4)}" class="wv b"/><path d="${wave(1, 30, 3)}" class="wv c"/></g></svg></div></div>
    <div class="hero-in"><p class="eyebrow"><i></i> Order-flow analytics for Indian markets</p>
      <h1>See behind every <span class="grad">candle.</span></h1>
      <p class="sub">Real-time order flow, footprint charts and market depth, in one terminal that shows who is really buying and selling.</p>
      <div class="cta"><button class="btn-p" id="launch">Launch Free Terminal <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button><a class="btn-g" href="market-lab">Try Market Lab</a></div>
      <p class="micro">Free tier forever • No credit card required</p></div>
    <div class="ticker" role="marquee" aria-label="Simulated market ticker"><div class="track">${[0, 1].map(() => `<div class="seg">${TICKER.map((s) => `<span class="tk"><b>${MKT.get(s).name}</b><i class="num" data-px="${s}">${fmt(s)}</i><i class="num" data-chg="${s}">${fmtPct(chg(s))}</i></span>`).join("")}</div>`).join("")}</div><span class="demo-tag">Simulated demo data</span></div>`;
  el.querySelector("#launch").onclick = onLaunch;
  const cells = [...el.querySelectorAll(".hm")];
  const shuffle = () => cells.forEach((c) => { const r = +c.dataset.r, v = Math.random(); c.style.opacity = (v > 0.82 ? 0.9 : v > 0.55 ? 0.38 : 0.1) * (0.4 + (r / 7) * 0.7); c.classList.toggle("s", Math.random() > 0.5); });
  shuffle(); el.heat = setInterval(shuffle, 2200); return el;
}
