import { MKT, get, fmt, chg, fmtPct, series, TFS } from "./data.js";
import { pts, line, area } from "./charts.js";
const TABS = ["NIFTY", "SENSEX", "BANKNIFTY", "BTCUSD"], W = 1000, H = 340;
export function MainChart() {
  const el = document.createElement("section"); el.className = "sec chart-sec"; let sym = "NIFTY", tf = "1D", S = null;
  el.innerHTML = `<div class="card mc"><div class="mc-top"><div class="tabs-s" id="syms" role="tablist"></div><div class="pills" id="tfs" role="group" aria-label="Timeframe">${Object.keys(TFS).map((t) => `<button data-t="${t}">${t}</button>`).join("")}</div></div>
    <div class="mc-head"><div><div class="mc-name" id="nm"></div><div class="mc-px num" id="px" data-main></div></div><div class="badge num" id="bd"></div></div>
    <div class="mc-plot" id="plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" id="svg" role="img" aria-label="Price chart (simulated data)"><defs><linearGradient id="mcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c)" stop-opacity=".32"/><stop offset="1" stop-color="var(--c)" stop-opacity="0"/></linearGradient></defs><g id="grid"></g><path id="ar" fill="url(#mcg)"/><path id="ln" fill="none" stroke="var(--c)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
      <div class="xh" id="xh" hidden><i class="vl"></i><i class="dot"></i><div class="tip num" id="tip"></div></div><div class="yl" id="yl"></div></div></div>`;
  const $ = (s) => el.querySelector(s);
  $("#syms").innerHTML = TABS.map((s) => `<button role="tab" data-s="${s}">${get(s).name}</button>`).join("");
  function draw() {
    S = series(sym, tf); const p = pts(S.v, W, H, 18), up = S.change >= 0, m = get(sym);
    el.style.setProperty("--c", up ? "var(--up)" : "var(--down)"); $("#ln").setAttribute("d", line(p)); $("#ar").setAttribute("d", area(p, H));
    const lo = Math.min(...S.v), hi = Math.max(...S.v); $("#grid").innerHTML = [0.1, 0.35, 0.6, 0.85].map((f) => `<line x1="0" x2="${W}" y1="${H * f}" y2="${H * f}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>`).join("");
    $("#yl").innerHTML = [0.1, 0.35, 0.6, 0.85].map((f) => `<span style="top:${f * 100}%" class="num">${fmt(sym, hi - (hi - lo) * ((f * H - 18) / (H - 36)))}</span>`).join("");
    $("#nm").textContent = `${m.name} · ${tf}`; $("#px").textContent = fmt(sym); $("#bd").textContent = fmtPct(S.change); $("#bd").className = "badge num " + (up ? "up" : "dn");
    el.querySelectorAll("#syms button").forEach((b) => b.classList.toggle("on", b.dataset.s === sym)); el.querySelectorAll("#tfs button").forEach((b) => b.classList.toggle("on", b.dataset.t === tf));
  }
  el.set = (s) => { if (!MKT.has(s)) return; sym = s; draw(); };
  el.refresh = () => { if (MKT.has(sym)) draw(); };
  $("#syms").onclick = (e) => { const b = e.target.closest("button"); if (b) el.set(b.dataset.s); };
  $("#tfs").onclick = (e) => { const b = e.target.closest("button"); if (b) { tf = b.dataset.t; draw(); } };
  const plot = $("#plot"), xh = $("#xh");
  const move = (ev) => {
    const r = plot.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left, f = Math.min(1, Math.max(0, cx / r.width)), i = Math.round(f * (S.v.length - 1));
    const lo = Math.min(...S.v), hi = Math.max(...S.v), y = (18 + (1 - (S.v[i] - lo) / (hi - lo || 1)) * (H - 36)) / H;
    xh.hidden = false; xh.style.setProperty("--x", (i / (S.v.length - 1)) * 100 + "%"); xh.style.setProperty("--y", y * 100 + "%"); xh.classList.toggle("flip", f > 0.7);
    $("#tip").innerHTML = `<b>${fmt(sym, S.v[i])}</b><small>${S.labels[i]}</small>`;
  };
  plot.addEventListener("pointermove", move); plot.addEventListener("pointerdown", move); plot.addEventListener("pointerleave", () => (xh.hidden = true));
  draw(); return el;
}
