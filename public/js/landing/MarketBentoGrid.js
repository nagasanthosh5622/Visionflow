import { get, fmt, chg, fmtPct, series, rng, hashStr } from "./data.js";
import { sparkline, nextId, pts, line, area } from "./charts.js";
const COL = { NIFTY: "#22D3EE", SENSEX: "#6366F1", SPX: "#F59E0B", NDX: "#A78BFA", GIFTNIFTY: "#14B8A6", FTSE: "#EC4899", CRUDE: "#64748B", GOLD: "#EAB308", NATGAS: "#38BDF8", COPPER: "#F97316" };
const px = (s) => `<span class="num" data-px="${s}">${fmt(s)}</span>`, pc = (s) => `<span class="num chg" data-chg="${s}">${fmtPct(chg(s))}</span>`;
const row = (s, sub = "") => `<li class="r"><span class="dotb" style="--b:${COL[s] || "#22D3EE"}">${get(s).name[0]}</span><span class="rn"><b>${get(s).name}</b><small>${sub || s}</small></span><span class="rv">${px(s)}${pc(s)}</span></li>`;
const STK = ["RELIANCE", "HDFCBANK", "TCS", "INFY"];
export function MarketBentoGrid() {
  const el = document.createElement("section"); el.className = "sec"; const R = rng(11);
  const flow = { buy: 56, abs: 14, sell: 30 }, cvd = Array.from({ length: 48 }, (_, i) => 120 * Math.sin(i / 7) + i * 6 + R() * 30), stk = STK.map((s) => ({ s, b: 45 + R() * 25 })), mov = ["RELIANCE", "BANKNIFTY", "INFY", "HDFCBANK"].map((s) => ({ s, d: Math.round((R() - 0.35) * 90) / 10 }));
  const setups = [["RELIANCE", "Bullish Absorption", "3.2× RVOL", "up"], ["BANKNIFTY", "Delta Divergence", "2.4× RVOL", "dn"], ["TCS", "Stacked Buy Imbalance", "2.8× RVOL", "up"], ["INFY", "Exhaustion at High", "2.1× RVOL", "dn"], ["HDFCBANK", "Bullish Absorption", "1.9× RVOL", "up"]];
  el.innerHTML = `<div class="sec-h"><h2>Market overview</h2><p>Indices, order flow and institutional money in one glance. <span class="demo-inline">Simulated demo data</span></p></div>
  <div class="bento">
   <article class="card"><h3>Major indices</h3><ul class="rows">${["NIFTY", "SENSEX", "SPX", "NDX", "GIFTNIFTY", "FTSE"].map((s) => row(s, { NIFTY: "NSE", SENSEX: "BSE", SPX: "SPX", NDX: "NDX", GIFTNIFTY: "NSE IX", FTSE: "LSE" }[s])).join("")}</ul><a class="more" href="market-lab">See all indices ›</a></article>
   <article class="card"><h3>Live order-flow pulse <span class="live"><i></i>sim</span></h3><div class="spk" id="pulse"></div>
     <div class="dom-bar" id="dbar"><i class="b"></i><i class="a"></i><i class="s"></i></div><div class="dom-leg"><span><i class="b"></i>Aggressive buys <b class="num" id="lb"></b></span><span><i class="a"></i>Passive absorption <b class="num" id="la"></b></span><span><i class="s"></i>Aggressive sells <b class="num" id="ls"></b></span></div>
     <h4>Top delta movers</h4><ul class="rows tight" id="mov"></ul></article>
   <article class="card"><h3>Macro &amp; commodities</h3><div class="mac"><div><small>USD/INR</small><div class="big">${px("USDINR")} ${pc("USDINR")}</div></div>${sparkline(series("USDINR", "1M").v, { w: 140, h: 44 })}</div>
     <ul class="rows">${["CRUDE", "GOLD", "NATGAS", "COPPER"].map((s) => row(s, { CRUDE: "WTI · USD/bbl", GOLD: "USD/oz", NATGAS: "USD/MMBtu", COPPER: "USD/lb" }[s])).join("")}</ul></article>
   <article class="card"><h3>Institutional flow &amp; volume delta</h3><div class="spk tall" id="cvd"></div><small class="cap">Cumulative volume delta, today</small>
     <ul class="cmp" id="cmp"></ul></article>
  </div>
  <div class="strip-h"><h3>High-momentum setups</h3><small>Scroll →</small></div>
  <div class="strip" tabindex="0" aria-label="Featured setups">${setups.map(([s, tag, v, d]) => `<a class="setup" href="market-lab"><div class="st"><b>${s}</b><em class="tag ${d}">${tag}</em></div><div class="sp">${px(s)}${pc(s)}</div><div class="sv">Volume spike <b class="num">${v}</b></div></a>`).join("")}</div>`;
  const $ = (s) => el.querySelector(s), pulseVals = Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i / 4) * 6 + i * 0.3 + R() * 3);
  const paint = () => {
    const t = flow.buy + flow.abs + flow.sell; $("#dbar .b").style.flex = flow.buy / t; $("#dbar .a").style.flex = flow.abs / t; $("#dbar .s").style.flex = flow.sell / t;
    $("#lb").textContent = Math.round((flow.buy / t) * 100) + "%"; $("#la").textContent = Math.round((flow.abs / t) * 100) + "%"; $("#ls").textContent = Math.round((flow.sell / t) * 100) + "%";
    $("#pulse").innerHTML = sparkline(pulseVals, { w: 300, h: 56 });
    const p = pts(cvd, 300, 90, 6), id = nextId("c"); $("#cvd").innerHTML = `<svg class="spark" viewBox="0 0 300 90" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22D3EE" stop-opacity=".35"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></linearGradient></defs><path d="${area(p, 90)}" fill="url(#${id})"/><path d="${line(p)}" fill="none" stroke="#22D3EE" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
    $("#mov").innerHTML = mov.slice().sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).map((m) => `<li class="r"><span class="rn"><b>${m.s}</b></span><span class="rv"><span class="num ${m.d >= 0 ? "up" : "dn"}">${m.d >= 0 ? "+" : ""}${m.d.toFixed(1)}L Δ</span></span></li>`).join("");
    $("#cmp").innerHTML = stk.map((x) => `<li><span class="cn">${x.s}</span><div class="cb"><i class="b" style="width:${x.b}%"></i><i class="s" style="width:${100 - x.b}%"></i></div><span class="num ${x.b >= 50 ? "up" : "dn"}">${x.b >= 50 ? "+" : "-"}${Math.abs(x.b - 50).toFixed(0)}</span></li>`).join("");
  };
  el.live = () => { // called every few seconds by main.js
    flow.buy = Math.max(30, Math.min(70, flow.buy + (Math.random() - 0.5) * 5)); flow.abs = Math.max(8, Math.min(24, flow.abs + (Math.random() - 0.5) * 2)); flow.sell = Math.max(15, 100 - flow.buy - flow.abs);
    pulseVals.push(pulseVals[pulseVals.length - 1] + (Math.random() - 0.48) * 3); pulseVals.shift(); cvd.push(cvd[cvd.length - 1] + (Math.random() - 0.42) * 28); cvd.shift();
    stk.forEach((x) => (x.b = Math.max(30, Math.min(75, x.b + (Math.random() - 0.5) * 4)))); mov.forEach((m) => (m.d = Math.round((m.d + (Math.random() - 0.5) * 1.2) * 10) / 10)); paint();
  };
  paint(); return el;
}
