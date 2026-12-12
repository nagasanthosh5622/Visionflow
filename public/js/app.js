import { firebaseConfig, FUNCTIONS_REGION } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, query, where, orderBy, getDocs, deleteDoc, doc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import { buildScanRows, genCandles, SYMBOLS } from "./demo-data.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const fns = getFunctions(app, FUNCTIONS_REGION);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmtK = (n) => (Math.abs(n) >= 1e5 ? (n / 1e5).toFixed(1) + "L" : Math.round(n / 1e3) + "k");

let user = null, rows = [], current = SYMBOLS[0][0];

onAuthStateChanged(auth, (u) => {
  if (!u) return location.replace("login.html");
  user = u;
  $("who").textContent = u.displayName || u.email;
  init();
});
$("logout").onclick = async (e) => { e.preventDefault(); await signOut(auth); };

document.querySelectorAll(".nav-b[data-p]").forEach((b) => (b.onclick = () => show(b.dataset.p)));
function show(p) {
  document.querySelectorAll(".nav-b").forEach((b) => b.classList.toggle("on", b.dataset.p === p));
  document.querySelectorAll(".panel").forEach((x) => x.classList.toggle("on", x.id === "p-" + p));
  if (p === "chart") drawChart();
  if (p === "plans") loadPlans();
}

function init() {
  rows = buildScanRows();
  $("ai-sym").innerHTML = SYMBOLS.map((s) => `<option>${s[0]}</option>`).join("");
  ["f-vol", "f-del", "f-delta", "f-cvd", "f-hi"].forEach((id) => ($(id).oninput = renderScan));
  renderScan();
}

/* ---------- Scanner ---------- */
function renderScan() {
  const minVol = +$("f-vol").value || 0, minDel = +$("f-del").value || 0, minHi = +$("f-hi").value || 0;
  const d = $("f-delta").value, cvd = $("f-cvd").value;
  const list = rows.filter((r) => r.volX >= minVol && r.delivery >= minDel && r.nearHigh >= minHi
    && (!d || (d === "pos" ? r.delta > 0 : r.delta < 0)) && (!cvd || r.cvdUp));
  $("scan-t").innerHTML = `<thead><tr><th>Symbol</th><th>Sector</th><th>Price</th><th>Chg %</th><th>Vol x</th><th>Delta</th><th>CVD 10d</th><th>Deliv %</th><th>% of 52w hi</th></tr></thead><tbody>` +
    list.map((r) => `<tr class="click" data-s="${r.sym}"><td><b>${r.sym}</b></td><td>${r.sector}</td><td>${inr(r.price)}</td>
      <td class="${r.chg >= 0 ? "up" : "down"}">${r.chg.toFixed(2)}</td><td>${r.volX.toFixed(2)}</td>
      <td class="${r.delta >= 0 ? "up" : "down"}">${fmtK(r.delta)}</td><td class="${r.cvdUp ? "up" : "down"}">${r.cvdUp ? "▲" : "▼"}</td>
      <td>${r.delivery}</td><td>${r.nearHigh.toFixed(1)}</td></tr>`).join("") + `</tbody>`;
  $("scan-t").querySelectorAll("tr.click").forEach((tr) => (tr.onclick = () => { current = tr.dataset.s; show("chart"); }));
}

/* ---------- Chart + order flow ---------- */
function fit(c) { const w = c.parentElement.clientWidth - 40; c.width = Math.max(320, w) * devicePixelRatio; c.style.width = Math.max(320, w) + "px";
  c.style.height = c.getAttribute("height") + "px"; c.height = c.getAttribute("height") * devicePixelRatio; const g = c.getContext("2d"); g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); return g; }
function drawChart() {
  $("c-sym").textContent = current;
  const k = genCandles(current, 60);
  const c1 = $("chart"), g = fit(c1), W = parseFloat(c1.style.width), H = +c1.getAttribute("height"), pad = 40;
  const hi = Math.max(...k.map((x) => x.h)), lo = Math.min(...k.map((x) => x.l)), sx = (W - pad) / k.length, y = (p) => 10 + (hi - p) / (hi - lo) * (H - 30);
  g.fillStyle = "#111c33"; g.fillRect(0, 0, W, H); g.font = "10px sans-serif"; g.textAlign = "left";
  for (let i = 0; i <= 4; i++) { const p = lo + ((hi - lo) * i) / 4, yy = y(p); g.strokeStyle = "#23324f"; g.beginPath(); g.moveTo(0, yy); g.lineTo(W - pad, yy); g.stroke(); g.fillStyle = "#94a3b8"; g.fillText(p.toFixed(0), W - pad + 4, yy + 3); }
  k.forEach((x, i) => {
    const cx = i * sx + sx / 2, up = x.c >= x.o; g.strokeStyle = g.fillStyle = up ? "#22c55e" : "#ef4444";
    g.beginPath(); g.moveTo(cx, y(x.h)); g.lineTo(cx, y(x.l)); g.stroke();
    g.fillRect(cx - sx * 0.3, Math.min(y(x.o), y(x.c)), sx * 0.6, Math.max(1, Math.abs(y(x.o) - y(x.c))));
    if (i % 4 === 0) { g.fillStyle = x.delta >= 0 ? "#22c55e" : "#ef4444"; g.fillText(fmtK(x.delta), cx - 8, H - 4); }
  });
  const c2 = $("cvd"), g2 = fit(c2), H2 = +c2.getAttribute("height"), mx = Math.max(...k.map((x) => x.cvd)), mn = Math.min(...k.map((x) => x.cvd)), y2 = (v) => 8 + (mx - v) / (mx - mn || 1) * (H2 - 16);
  g2.fillStyle = "#111c33"; g2.fillRect(0, 0, W, H2); g2.strokeStyle = "#22d3ee"; g2.lineWidth = 2; g2.beginPath();
  k.forEach((x, i) => { const cx = i * sx + sx / 2; i ? g2.lineTo(cx, y2(x.cvd)) : g2.moveTo(cx, y2(x.cvd)); }); g2.stroke(); g2.lineWidth = 1;
  g2.fillStyle = "#94a3b8"; g2.fillText("CVD", 6, 14);
  const last = k[k.length - 1]; $("r-en").value ||= last.c.toFixed(2);
}
addEventListener("resize", () => $("p-chart").classList.contains("on") && drawChart());

/* ---------- AI analyst ---------- */
$("ai-go").onclick = async () => {
  const sym = $("ai-sym").value, k = genCandles(sym, 30), out = $("ai-out");
  const summary = k.slice(-15).map((x, i) => `d${i + 1} O${x.o.toFixed(1)} H${x.h.toFixed(1)} L${x.l.toFixed(1)} C${x.c.toFixed(1)} V${x.vol} delta${x.delta}`).join("\n");
  out.textContent = "Thinking…"; $("ai-go").disabled = true;
  try {
    const res = await httpsCallable(fns, "analyzeChart")({ symbol: sym, candles: summary, question: $("ai-q").value.slice(0, 300) });
    out.textContent = res.data.text;
  } catch (e) { out.textContent = "AI error: " + (e.message || e); } finally { $("ai-go").disabled = false; }
};

/* ---------- Risk planner ---------- */
function calc() {
  const cap = +$("r-cap").value, pct = +$("r-pct").value, en = +$("r-en").value, sl = +$("r-sl").value, tg = +$("r-tg").value;
  if (!(cap > 0 && pct > 0 && en > 0 && sl > 0) || en === sl) { $("r-out").textContent = "Enter capital, risk %, entry and a stop-loss different from entry."; return null; }
  const risk = cap * pct / 100, perShare = Math.abs(en - sl), qty = Math.floor(risk / perShare), long = en > sl;
  const rr = tg > 0 && (long ? tg > en : tg < en) ? Math.abs(tg - en) / perShare : null;
  $("r-out").innerHTML = `${long ? "Long" : "Short"} · Risk <b>${inr(risk)}</b> · Quantity <b>${qty}</b> · Capital used <b>${inr(qty * en)}</b>` +
    (rr ? ` · Reward:Risk <b>${rr.toFixed(2)}</b> · Potential profit <b>${inr(qty * Math.abs(tg - en))}</b>` : "");
  return { symbol: current, capital: cap, riskPct: pct, entry: en, stop: sl, target: tg || null, qty, side: long ? "LONG" : "SHORT" };
}
$("r-calc").onclick = calc;
$("r-save").onclick = async () => {
  const p = calc(); if (!p) return;
  await addDoc(collection(db, "plans"), { ...p, uid: user.uid, createdAt: serverTimestamp() });
  $("r-out").innerHTML += " · <b>Saved ✓</b>";
};

/* ---------- Saved plans ---------- */
async function loadPlans() {
  const snap = await getDocs(query(collection(db, "plans"), where("uid", "==", user.uid), orderBy("createdAt", "desc")));
  $("plans-t").innerHTML = `<thead><tr><th>Symbol</th><th>Side</th><th>Entry</th><th>Stop</th><th>Target</th><th>Qty</th><th></th></tr></thead><tbody>` +
    snap.docs.map((d) => { const p = d.data(); return `<tr><td>${esc(p.symbol)}</td><td>${esc(p.side)}</td><td>${p.entry}</td><td>${p.stop}</td><td>${p.target ?? "-"}</td><td>${p.qty}</td><td><button class="btn ghost small" data-d="${d.id}">Delete</button></td></tr>`; }).join("") + `</tbody>`;
  $("plans-t").querySelectorAll("button[data-d]").forEach((b) => (b.onclick = async () => { await deleteDoc(doc(db, "plans", b.dataset.d)); loadPlans(); }));
}
