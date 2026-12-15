import { api } from "../app/api.js";
import { pool, cached } from "./pool.js";
import { STOCKS } from "../shared/universe.js";
import { STRATS, EXITS, COST, niftyTable, runSymbol, summarise, signalsNow } from "./swing.js";
import { esc, num, cls, srcTag } from "../app/ui.js";
const keep = (b) => b.map((x) => ({ t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v }));
export function SwingLab(root) {
  let gone = false, R = null, exit = "trail3", sort = "expR", minN = 5;
  const def = STOCKS.slice().sort((a, b) => b.mc - a.mc).slice(0, 12).map((s) => s.sym);
  root.innerHTML = `<div class="card"><b>Swing Lab</b><p class="note">Backtests ${Object.keys(STRATS).length} delivery swing strategies on up to 5 years of daily bars: signal at the close, entry at the next open, stop set before entry, a gap through the stop fills at the open, delivery costs of about ${(COST * 100).toFixed(2)}% per round trip included. Long-only. This is the same engine as your market-lab (checked trade-for-trade against the Python version).</p>
    <div class="pillrow" id="un" style="flex-wrap:wrap;padding:10px 0">${STOCKS.map((s) => `<button data-s="${s.sym}" class="${def.includes(s.sym) ? "on" : ""}">${s.sym}</button>`).join("")}</div><div class="ctb" style="margin-top:8px"><button class="btn" id="go">Run backtest</button><span class="note" id="pg"></span></div></div><div id="out"></div>`;
  const $ = (s) => root.querySelector(s);
  $("#un").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) b.classList.toggle("on"); };
  const draw = () => { if (!R) return; const rows = summarise(R.rows.filter((r) => r.exit === exit), { minTrades: minN }).sort((a, b) => (sort === "n" ? b.n - a.n : b[sort] - a[sort])), fm = (v) => (Number.isFinite(v) ? num(v) : "∞");
    $("#out").innerHTML = `<div class="card" style="margin-top:12px"><div class="ctb"><b>Results</b>${srcTag(R.src)}<select id="ex" aria-label="Exit rule">${Object.entries(EXITS).map(([k, v]) => `<option value="${k}" ${k === exit ? "selected" : ""}>${v}</option>`).join("")}</select><select id="so" aria-label="Sort">${[["expR", "Expectancy (R)"], ["avgNet", "Avg net %"], ["win", "Win %"], ["pf", "Profit factor"], ["n", "Trades"]].map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>Sort: ${v}</option>`).join("")}</select></div>
      <p class="note">${R.rows.length} trades over ${R.nsym} stocks (${R.simN ? R.simN + " simulated" : "all real daily"}). Small samples: treat strategies with few trades as noise.</p><div class="scroll"><table class="t"><thead><tr><th>Strategy</th><th>Trades</th><th>Win %</th><th>Avg net %</th><th>Exp. R</th><th>PF</th><th>Avg days</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.strat)}</td><td class="num">${r.n}</td><td class="num">${r.win.toFixed(0)}%</td><td class="num ${cls(r.avgNet)}">${num(r.avgNet)}</td><td class="num ${cls(r.expR)}">${num(r.expR)}</td><td class="num">${fm(r.pf)}</td><td class="num">${r.days.toFixed(0)}</td></tr>`).join("") || '<tr><td colspan="7" class="note">No strategy reached the minimum trade count.</td></tr>'}</tbody></table></div><p class="note">Past results do not predict future results. Educational only; not a recommendation.</p></div>
      <div class="card" style="margin-top:12px"><b>Radar: setups on the latest daily bar</b><p class="note">A signal means the rule fired at the last close; the backtest would enter at the next open. Not a buy call.</p>${R.radar.length ? R.radar.map((x) => `<div class="irow"><a href="/stock/${x.sym}"><b>${x.sym}</b></a> · ${esc(x.strat)} <span class="num note">close ${num(x.close)} · stop ${num(x.stop)} · risk ${x.riskPct.toFixed(1)}%</span></div>`).join("") : '<p class="note">No setups on the latest bar for the selected stocks.</p>'}</div>`;
    $("#ex").onchange = (e) => { exit = e.target.value; draw(); }; $("#so").onchange = (e) => { sort = e.target.value; draw(); }; };
  $("#go").onclick = async () => { const syms = [...root.querySelectorAll("#un .on")].map((b) => b.dataset.s); if (!syms.length) return; $("#go").disabled = true; let simN = 0;
    const key = "ol:swing:v1:" + syms.join(",");
    try { const data = await cached(key, 30 * 6e4, async () => { const o = await pool(["^NSEI", ...syms], 4, async (s) => { const r = await api.candles(s, "NSE", "1d", "5y"); return { sim: r.source !== "yahoo", bars: keep(r.bars || []) }; }, (d, n) => !gone && ($("#pg").textContent = `Loading ${d}/${n}…`)); return o; });
      if (gone) return; const nifty = niftyTable(data["^NSEI"].bars), rows = [], radar = []; for (const s of syms) { const x = data[s]; if (!x) continue; if (x.sim) simN++; rows.push(...runSymbol(s, x.bars, nifty)); for (const g of signalsNow(x.bars, nifty)) radar.push({ sym: s, ...g }); }
      R = { rows, radar, nsym: syms.length, simN, src: simN ? "simulated" : "yahoo" }; $("#pg").textContent = ""; draw(); } catch (e) { $("#pg").textContent = "Failed: " + e.message; } $("#go").disabled = false; };
  return () => { gone = true; };
}
