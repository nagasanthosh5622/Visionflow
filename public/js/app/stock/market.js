import { depthSim } from "../../shared/sim.js";
import { rangeBar } from "./rangebar.js";
import { esc, num, qty, big, pct, cls } from "../ui.js";
export function Market(root, d) {
  const q = d.quote; let more = false, levels = 5, seed = 1, timer;
  const m = (l, v) => `<div><small>${l}</small><b class="num">${v}</b></div>`;
  const draw = () => {
    const dp = depthSim(q.px, 20, seed), b = dp.bids.slice(0, levels), a = dp.asks.slice(0, levels), mx = Math.max(...b.map((x) => x.q), ...a.map((x) => x.q)), tot = dp.totalBuy + dp.totalSell, bp = (dp.totalBuy / tot) * 100;
    root.innerHTML = `<div class="card"><b>Today's market</b><div class="mg" style="margin-top:10px">${m("Open", num(q.open))}${m("High", num(q.high))}${m("Low", num(q.low))}${m("Prev. close", num(q.prevClose))}</div>
      <button class="btn o sm" id="mr" style="margin-top:10px">${more ? "Show less" : "Show more"}</button>${more ? `<div class="mg" style="margin-top:10px;grid-template-columns:repeat(2,1fr)">${m("Volume", qty(q.volume))}${m("Avg. traded price (approx.)", num(q.vwap))}${m("Lower circuit (±20% est.)", num(q.lower))}${m("Upper circuit (±20% est.)", num(q.upper))}${m("Market cap", big(q.mcap))}${m("Avg. volume", qty(q.avgVol))}</div><p class="note">VWAP here is (high + low + last) / 3, not the exchange figure. Real circuit limits vary per stock and aren't on the free feed.</p>` : ""}</div>
    <div class="grid2" style="margin-top:12px"><div class="card"><b>Circuit (lower–upper)</b>${rangeBar({ lo: q.lower, hi: q.upper, px: q.px, lowLabel: "Lower", highLabel: "Upper" })}</div><div class="card"><b>52-week</b>${rangeBar({ lo: q.w52Low, hi: q.w52High, px: q.px, lowLabel: "52W low", highLabel: "52W high" })}</div></div>
    <div class="card" style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><b>Market depth</b><span class="src sim" title="The free delayed feed has no Level-2 order book. Real depth needs a broker feed.">Simulated · no Level-2 on free feed</span></div>
      <table class="dep" style="margin-top:8px"><thead><tr><th>Qty</th><th style="text-align:right">Bid</th><th style="text-align:left">Ask</th><th style="text-align:right">Qty</th></tr></thead><tbody>${b.map((x, i) => `<tr><td class="bq b"><i style="width:${(x.q / mx) * 100}%"></i><span class="num">${qty(x.q)}</span></td><td class="b num up"><span>${num(x.p)}</span></td><td class="num dn" style="text-align:left"><span>${num(a[i].p)}</span></td><td class="a" style="text-align:right"><i style="width:${(a[i].q / mx) * 100}%"></i><span class="num">${qty(a[i].q)}</span></td></tr>`).join("")}</tbody></table>
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:10px"><span class="up num">Total buy ${bp.toFixed(1)}%</span><span class="dn num">Total sell ${(100 - bp).toFixed(1)}%</span></div><div class="dom"><i class="g" style="width:${bp}%"></i><i class="r" style="width:${100 - bp}%"></i></div>
      <button class="btn o sm" id="lv">${levels === 5 ? "Show 20 levels" : "Show 5 levels"}</button></div>`;
    root.querySelector("#mr").onclick = () => { more = !more; draw(); }; root.querySelector("#lv").onclick = () => { levels = levels === 5 ? 20 : 5; draw(); };
  };
  draw(); timer = setInterval(() => { seed++; if (root.isConnected) draw(); }, 4000); return () => clearInterval(timer);
}
