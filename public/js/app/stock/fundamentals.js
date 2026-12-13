import { esc, num, pct, cls, srcTag } from "../ui.js";
const cr = (v) => (Number.isFinite(v) ? "₹" + (v / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 }) + " Cr" : "–");
const growth = (cur, prev) => (Number.isFinite(cur) && Number.isFinite(prev) && prev !== 0 ? ((cur - prev) / Math.abs(prev)) * 100 : null);
export const trend = (rows, key) => { const a = rows.at(-1)?.[key], b = rows.at(-2)?.[key]; return growth(a, b); };

// Income statement: Quarterly | Annual, grouped bars (Revenue, Operating profit, Net profit) + table with growth badges.
export function incomeCard(root, data) {
  let mode = "quarterly";
  const draw = () => {
    const rows = data.income[mode] || [], mx = Math.max(1, ...rows.map((r) => r.rev)), gl = mode === "quarterly" ? "QoQ" : "YoY";
    root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b>Income statement</b><div class="seg" id="im"><button data-m="quarterly" class="${mode === "quarterly" ? "on" : ""}">Quarterly</button><button data-m="annual" class="${mode === "annual" ? "on" : ""}">Annual</button></div></div>
      <div class="bars" role="img" aria-label="Revenue, operating profit and net profit by period">${rows.map((r) => `<div class="g"><div class="c"><i title="Revenue ${cr(r.rev)}" style="height:${(r.rev / mx) * 100}%;background:var(--p1)"></i><i title="Operating profit ${cr(r.op)}" style="height:${(Math.max(0, r.op) / mx) * 100}%;background:var(--p2)"></i><i title="Net profit ${cr(r.net)}" style="height:${(Math.max(0, r.net) / mx) * 100}%;background:var(--up)"></i></div><small>${esc(r.label)}</small></div>`).join("")}</div>
      <div class="leg"><span><i style="background:var(--p1)"></i>Revenue</span><span><i style="background:var(--p2)"></i>Operating profit</span><span><i style="background:var(--up)"></i>Net profit</span></div>
      <div class="scroll" style="margin-top:10px"><table class="t"><thead><tr><th>Period</th><th>Revenue</th><th>Operating profit</th><th>Net profit</th></tr></thead><tbody>${rows.slice().reverse().map((r, i, a) => { const prev = a[i + 1], g = (k) => { const v = prev ? growth(r[k], prev[k]) : null; return v === null ? "" : ` <span class="gr ${cls(v)}">${pct(v)} ${gl}</span>`; }; return `<tr><td><b>${esc(r.label)}</b></td><td class="num">${cr(r.rev)}${g("rev")}</td><td class="num">${cr(r.op)}${g("op")}</td><td class="num">${cr(r.net)}${g("net")}</td></tr>`; }).join("")}</tbody></table></div>`;
    root.querySelector("#im").onclick = (e) => { const b = e.target.closest("[data-m]"); if (b) { mode = b.dataset.m; draw(); } };
  };
  draw();
}

const RATIOS = [["pe", "P/E", "low", (v) => num(v) + "×"], ["pb", "P/B", "low", (v) => num(v) + "×"], ["roa", "ROA", "high", (v) => num(v) + "%"], ["roe", "ROE", "high", (v) => num(v) + "%"], ["roce", "ROCE", "high", (v) => num(v) + "%"], ["quick", "Quick Ratio", "high", (v) => num(v)],
  ["evEbitda", "EV/EBITDA", "low", (v) => num(v) + "×"], ["de", "Debt to Equity", "low", (v) => num(v)], ["divYield", "Dividend Yield", "high", (v) => num(v) + "%"], ["eps", "EPS", "high", (v) => "₹" + num(v)], ["mcap", "Market Cap", "high", (v) => cr(v)]];
export function Fundamentals(root, d) {
  const peers = ["Sector", ...(d.peers || [])], pr = d.peerRatios || {}; let sel = peers[0];
  const draw = () => {
    const other = pr[sel] || {}, mine = d.ratios, simSet = new Set(d.simFields || []), allSim = simSet.has("all");
    root.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><b>Key ratios · peer comparison</b>${srcTag(d.source)}</div>
      <div class="tabs" id="pp" style="margin:10px 0">${peers.map((p) => `<button data-p="${esc(p)}" class="${p === sel ? "on" : ""}">${esc(p)}</button>`).join("")}</div>
      <div class="scroll"><table class="t"><thead><tr><th>Ratio</th><th>${esc(d.symbol)}</th><th>${esc(sel)}</th></tr></thead><tbody>${RATIOS.map(([k, label, dir, f]) => { const a = mine[k], b = other[k], ok = Number.isFinite(a) && Number.isFinite(b), better = ok && (dir === "high" ? a > b : a < b); const flag = !allSim && simSet.has(k) ? ' <span class="src sim" title="Simulated: not available on the free feed">sim</span>' : "";
        return `<tr><td>${label}${flag}</td><td class="num">${Number.isFinite(a) ? f(a) : "–"}</td><td class="num">${Number.isFinite(b) ? f(b) : "–"} ${ok ? `<span class="th ${better ? "g" : "r"}" title="${better ? "Better" : "Worse"} in comparison">${better ? "👍" : "👎"}</span>` : ""}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="note"><span class="up">Green = Better in comparison</span> | <span class="dn">Red = Worse in comparison</span>. Peer and sector figures are <b>simulated</b> (the free feed has no sector averages). Lower is better for P/E, P/B, EV/EBITDA and Debt/Equity.</p></div>
      <div class="card" style="margin-top:12px" id="inc"></div><div class="card" style="margin-top:12px" id="shr"></div>`;
    root.querySelector("#pp").onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) { sel = b.dataset.p; draw(); } };
    incomeCard(root.querySelector("#inc"), d); shareholding(root.querySelector("#shr"), d);
  };
  draw();
}
export function shareholding(root, d) {
  const h = d.holders, parts = [["Promoters", h.promoters, "var(--p2)"], ["FII", h.fii, "var(--p1)"], ["DII", h.dii, "var(--up)"], ["Public", h.public, "#F59E0B"]], est = (d.simFields || []).some((x) => x === "all" || x === "holders" || x === "fii_dii_split");
  root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b>Shareholding</b>${est ? '<span class="src sim" title="Yahoo reports insiders and institutions only; the FII/DII split here is estimated">Estimated split</span>' : ""}</div><div class="sh-bar">${parts.map(([, v, c]) => `<i style="width:${Math.max(0, v)}%;background:${c}"></i>`).join("")}</div><div class="leg">${parts.map(([n, v, c]) => `<span><i style="background:${c}"></i>${n} <b class="num">${num(v, 1)}%</b></span>`).join("")}</div>`;
}
