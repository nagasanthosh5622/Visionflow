// Scanner, AI Analyst and Risk Planner, ported from the original dashboard (same demo data, same Gemini callable, same Firestore "plans").
import { buildScanRows, genCandles, SYMBOLS } from "../../demo-data.js";
import { esc, num, pct, cls, toast } from "../ui.js";
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 }), fmtK = (n) => (Math.abs(n) >= 1e5 ? (n / 1e5).toFixed(1) + "L" : Math.round(n / 1e3) + "k");
export function Tool(ctx, root, which) {
  if (which === "scan") return scan(root); if (which === "ai") return ai(ctx, root); return risk(ctx, root);
}
function scan(root) {
  const rows = buildScanRows();
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>Scanner</h2><span class="src sim">Simulated demo data</span></div><div class="card"><div class="fr"><div><label>Min volume × (vs 20d avg)</label><input id="f-vol" type="number" step="0.1" value="0"></div><div><label>Min delivery %</label><input id="f-del" type="number" value="0"></div><div><label>Delta</label><select id="f-delta"><option value="">Any</option><option value="pos">Positive</option><option value="neg">Negative</option></select></div><div><label>CVD trend (10d)</label><select id="f-cvd"><option value="">Any</option><option value="up">Rising</option></select></div><div><label>Near 52w high (≥ %)</label><input id="f-hi" type="number" value="0"></div></div><div class="scroll"><table class="t" id="st"></table></div></div><p class="note">The live multi-condition scanner is in <a href="market-lab" style="color:var(--p1)">Market Lab</a>.</p>`;
  const $ = (s) => root.querySelector(s), draw = () => {
    const mv = +$("#f-vol").value || 0, md = +$("#f-del").value || 0, mh = +$("#f-hi").value || 0, d = $("#f-delta").value, c = $("#f-cvd").value;
    const list = rows.filter((r) => r.volX >= mv && r.delivery >= md && r.nearHigh >= mh && (!d || (d === "pos" ? r.delta > 0 : r.delta < 0)) && (!c || r.cvdUp));
    $("#st").innerHTML = `<thead><tr><th>Symbol</th><th>Sector</th><th>Price</th><th>Chg %</th><th>Vol ×</th><th>Delta</th><th>CVD 10d</th><th>Deliv %</th><th>% of 52w hi</th></tr></thead><tbody>${list.map((r) => `<tr class="click" data-s="${r.sym}"><td><b>${r.sym}</b></td><td>${esc(r.sector)}</td><td class="num">${inr(r.price)}</td><td class="num ${cls(r.chg)}">${r.chg.toFixed(2)}</td><td class="num">${r.volX.toFixed(2)}</td><td class="num ${cls(r.delta)}">${fmtK(r.delta)}</td><td class="${r.cvdUp ? "up" : "dn"}">${r.cvdUp ? "▲" : "▼"}</td><td class="num">${r.delivery}</td><td class="num">${r.nearHigh.toFixed(1)}</td></tr>`).join("")}</tbody>`;
    root.querySelectorAll("tr.click").forEach((tr) => (tr.onclick = () => location.assign("/stock/" + tr.dataset.s + "?tab=orderflow")));
  };
  ["f-vol", "f-del", "f-delta", "f-cvd", "f-hi"].forEach((id) => ($("#" + id).oninput = draw)); draw();
}
async function ai(ctx, root) {
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>AI Analyst (Gemini)</h2></div><div class="card"><div class="fr"><div><label>Symbol</label><select id="ai-sym">${SYMBOLS.map((s) => `<option>${s[0]}</option>`).join("")}</select></div><div style="grid-column:span 2"><label>Question (optional)</label><input id="ai-q" placeholder="e.g. Is this a breakout or a trap?"></div></div><button class="btn" id="go">Analyze</button><div class="ai-out" id="out">Pick a symbol and press Analyze.</div><p class="note">Educational commentary on simulated demo candles, not a recommendation.</p></div>`;
  const { getFunctions, httpsCallable } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js"), fns = getFunctions(ctx.app, ctx.FUNCTIONS_REGION);
  root.querySelector("#go").onclick = async (e) => {
    const sym = root.querySelector("#ai-sym").value, k = genCandles(sym, 30), out = root.querySelector("#out");
    const summary = k.slice(-15).map((x, i) => `d${i + 1} O${x.o.toFixed(1)} H${x.h.toFixed(1)} L${x.l.toFixed(1)} C${x.c.toFixed(1)} V${x.vol} delta${x.delta}`).join("\n");
    out.textContent = "Thinking…"; e.target.disabled = true;
    try { out.textContent = (await httpsCallable(fns, "analyzeChart")({ symbol: sym, candles: summary, question: root.querySelector("#ai-q").value.slice(0, 300) })).data.text; } catch (er) { out.textContent = "AI error: " + (er.message || er); } finally { e.target.disabled = false; }
  };
}
function risk(ctx, root) {
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  root.innerHTML = `<div class="sec-h" style="margin-top:6px"><h2>Risk Planner</h2></div><div class="card"><div class="fr"><div><label>Symbol</label><input id="r-sym" value="${esc(q.get("sym") || "")}" placeholder="e.g. TATAPOWER"></div><div><label>Capital (₹)</label><input id="r-cap" type="number" value="500000"></div><div><label>Risk per trade (%)</label><input id="r-pct" type="number" step="0.1" value="1"></div><div><label>Entry</label><input id="r-en" type="number" step="0.05" value="${esc(q.get("entry") || "")}"></div><div><label>Stop-loss</label><input id="r-sl" type="number" step="0.05"></div><div><label>Target</label><input id="r-tg" type="number" step="0.05"></div></div><button class="btn" id="c">Calculate</button> <button class="btn o" id="s">Save plan</button><div class="ai-out" id="o" style="min-height:0">Enter your numbers and press Calculate.</div></div>`;
  const $ = (s) => root.querySelector(s), calc = () => {
    const cap = +$("#r-cap").value, p = +$("#r-pct").value, en = +$("#r-en").value, sl = +$("#r-sl").value, tg = +$("#r-tg").value;
    if (!(cap > 0 && p > 0 && en > 0 && sl > 0) || en === sl) { $("#o").textContent = "Enter capital, risk %, entry and a stop-loss different from entry."; return null; }
    const risk = (cap * p) / 100, per = Math.abs(en - sl), qty = Math.floor(risk / per), long = en > sl, rr = tg > 0 && (long ? tg > en : tg < en) ? Math.abs(tg - en) / per : null;
    $("#o").innerHTML = `${long ? "Long" : "Short"} · Risk <b>${inr(risk)}</b> · Quantity <b>${qty}</b> · Capital used <b>${inr(qty * en)}</b>` + (rr ? ` · Reward:Risk <b>${rr.toFixed(2)}</b> · Potential profit <b>${inr(qty * Math.abs(tg - en))}</b>` : "");
    return { symbol: ($("#r-sym").value.trim().toUpperCase() || "—").slice(0, 20), capital: cap, riskPct: p, entry: en, stop: sl, target: tg || null, qty, side: long ? "LONG" : "SHORT" };
  };
  $("#c").onclick = calc;
  $("#s").onclick = async () => { const p = calc(); if (!p) return; const { collection, addDoc, serverTimestamp } = ctx.fs; try { await addDoc(collection(ctx.db, "plans"), { ...p, uid: ctx.user.uid, createdAt: serverTimestamp() }); toast("Plan saved"); $("#o").innerHTML += " · <b>Saved ✓</b>"; } catch (e) { toast("Couldn't save: " + (e.code || e.message)); } };
}
