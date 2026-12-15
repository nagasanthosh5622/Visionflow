import { api } from "../app/api.js";
import { read } from "./smc.js";
import { SmartChart } from "./smartchart.js";
import { sessions, dayLabel, levelsPanel } from "./smart.js";
import { esc, srcTag, IST } from "../app/ui.js";
import { hm } from "./smc.js";
export function Replay(root, ctx, sym0) {
  let sym = sym0, chart = null, gone = false, timer = null, all = [], days = [], pos = 0, dayStart = 0, dayEnd = 0, speed = 4;
  root.innerHTML = `<div class="card"><div class="ctb"><b id="ct"></b><select id="dy" aria-label="Session"></select><span id="so"></span></div>
    <div id="cb"><div class="cmsg">Loading…</div></div>
    <div class="ctb" style="margin-top:8px"><button class="btn sm" id="pl">Play</button><button class="btn o sm" id="st">⏮</button><div class="grp" id="sp">${[1, 4, 16, 60].map((s) => `<button data-s="${s}" class="${s === 4 ? "on" : ""}">${s}×</button>`).join("")}</div><input type="range" id="sl" min="0" max="0" value="0" style="flex:1;min-width:140px" aria-label="Replay position"><b class="num" id="tm">–</b></div>
    <p class="note">Replays a recent delayed session candle by candle (5-minute bars; Yahoo only keeps a few days). Smart-money readings are recomputed using only the candles up to the replay time, so you see what was knowable then.</p></div><div class="card" style="margin-top:12px" id="pn"></div>`;
  const $ = (s) => root.querySelector(s);
  const frame = () => { const upto = all.slice(0, pos + 1), rd = read(upto, 2); $("#sl").value = pos - dayStart; $("#tm").textContent = hm(all[pos].t); $("#pn").innerHTML = levelsPanel(rd); const view = all.slice(Math.max(0, dayStart - 60), pos + 1); if (chart) chart.set(view, rd ? { ...rd } : null, { fit: false }); };
  const stop = () => { clearInterval(timer); timer = null; $("#pl").textContent = "Play"; };
  const play = () => { if (timer) return stop(); if (pos >= dayEnd) { pos = dayStart + 30; } $("#pl").textContent = "Pause"; timer = setInterval(() => { if (pos >= dayEnd) return stop(); pos = Math.min(dayEnd, pos + 1); frame(); }, Math.max(60, 1000 / speed)); };
  async function load() {
    $("#ct").textContent = sym; const r = await api.candles(sym, "NSE", "5m", "5d"); if (gone) return; all = r.bars || []; $("#so").innerHTML = srcTag(r.source);
    const m = sessions(all); days = [...m.keys()]; if (!days.length) { $("#cb").innerHTML = `<div class="cmsg">No candles available.</div>`; return; }
    $("#dy").innerHTML = days.map((d) => `<option value="${d}">${dayLabel(d)}</option>`).join(""); $("#dy").value = days.at(-1); pick(days.at(-1));
    try { chart = await SmartChart($("#cb")); if (gone) return chart.destroy(); frame(); } catch (e) { $("#cb").innerHTML = `<div class="cmsg">${esc(e.message)}</div>`; }
  }
  function pick(d) { stop(); const idx = all.map((b, i) => [Math.floor((b.t + 19800) / 86400), i]).filter(([x]) => x === +d).map(([, i]) => i); dayStart = idx[0]; dayEnd = idx.at(-1); pos = Math.min(dayEnd, dayStart + 30); $("#sl").max = dayEnd - dayStart; if (chart) frame(); }
  $("#dy").onchange = (e) => pick(e.target.value); $("#pl").onclick = play; $("#st").onclick = () => { stop(); pos = Math.min(dayEnd, dayStart + 30); frame(); };
  $("#sl").oninput = (e) => { stop(); pos = dayStart + +e.target.value; frame(); };
  $("#sp").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; speed = +b.dataset.s; $("#sp").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); if (timer) { stop(); play(); } };
  load(); return () => { gone = true; stop(); if (chart) chart.destroy(); };
}
