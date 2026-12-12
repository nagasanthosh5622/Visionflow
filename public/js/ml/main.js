// Market Lab controller: auth gate, feed, chart, indicators, DOM ladder, scanner, persistence.
import { firebaseConfig } from "../firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import * as FS from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { Chart } from "./chart.js";
import { ResilientFeed, MockFeed } from "./feed.js";
import { CATALOG, GROUPS } from "./indicators.js";
import { profile, divergences, annotate } from "./orderflow.js";
import { CONDITIONS, scanRow, filterRows } from "./scanner.js";
import { Store } from "./store.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const IST = 19800, pad = (n) => String(n).padStart(2, "0");
const hhmm = (t) => { const d = new Date((t + IST) * 1000); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
const fmtV = (v) => { const a = Math.abs(v); return a >= 1e7 ? (v / 1e7).toFixed(2) + "Cr" : a >= 1e5 ? (v / 1e5).toFixed(2) + "L" : a >= 1e3 ? (v / 1e3).toFixed(1) + "K" : String(Math.round(v)); };

const DEFAULT_IND = ["ema:20", "ema:50", "vwap", "rsi:14,30,70"];
const S = { sym: "NIFTY-FUT", tf: "5", type: "candle", fpMode: "bidask", ratio: 3, volMode: "dir", showVol: true, showDelta: true, showCvd: true, showProfile: true, showBig: true, showDiv: true, bigx: 1, ind: [...DEFAULT_IND], anchors: [], frvps: [], filters: {} };
let feed, chart, store, uid, dirtyDraw = false, tabNow = "dom";

const parse = (spec) => { const [name, p] = spec.split(":"); return { name, params: p ? p.split(",").map(Number) : (CATALOG[name] ? CATALOG[name].params : []) }; };
const tfMin = () => (S.tf === "D" ? 1440 : +S.tf);

/* ---------------- data for the chart ---------------- */
function currentBars() {
  const eng = feed.engine(S.sym); if (!eng) return { bars: [], intraday: true };
  if (S.tf !== "D") return { bars: eng.bars(+S.tf, 500), intraday: true };
  const daily = feed.daily(S.sym).slice(-300), m1 = eng.bars(1, 400); const out = daily.map((d) => ({ ...d }));
  if (m1.length) {
    let v = 0, h = -Infinity, l = Infinity; for (const b of m1) { v += b.v; h = Math.max(h, b.h); l = Math.min(l, b.l); }
    out.push({ t: m1[0].t, day: m1[0].day, o: m1[0].o, h, l, c: m1.at(-1).c, v, delivery: null });
  }
  return { bars: out, intraday: false };
}
function buildIndicators(bars, ctxIntraday) {
  const day = bars.map((b) => b.day), anchors = S.anchors.map((t) => bars.findIndex((b) => b.t >= t)).filter((i) => i >= 0);
  const ctx = { day, anchors }, overlays = [], subs = [];
  S.ind.forEach((spec, k) => {
    const { name, params } = parse(spec), def = CATALOG[name]; if (!def || bars.length < 3) return;
    if (name === "avwap" && !anchors.length) return;
    if (!ctxIntraday && (name === "vwap" || name === "pivots" || name === "fibpivots" || name === "avwap")) return; // session tools need intraday bars
    let series; try { series = def.run(bars, params, ctx); } catch { return; }
    const label = def.label + (params.length && name !== "avwap" ? " " + params.join(",") : "");
    if (def.pane === "overlay") overlays.push({ series, label: name === "ema" || name === "sma" || name === "wma" ? label : def.label, stepped: name === "pivots" || name === "fibpivots" });
    else {
      const hist = name === "macd" ? ["hist"] : name === "rvol" || name === "delivery" ? [name] : [];
      subs.push({ id: spec + k, label, series, levels: def.levels ? def.levels(params) : [], fixed: name === "rsi" || name === "stoch" ? [0, 100] : null, hist, colorOffset: k });
    }
  });
  return { overlays, subs, hasAvwap: anchors.length > 0 };
}
function refresh(reset = false) {
  if (!feed) return;
  const eng = feed.engine(S.sym), meta = feed.meta(S.sym); if (!eng || !meta) return;
  const { bars, intraday } = currentBars(); const { overlays, subs } = buildIndicators(bars, intraday);
  const fpOn = intraday && S.fpMode !== "off";
  let sessionProfile = null, divs = [], prints = [];
  if (intraday && bars.length) {
    const last = bars.at(-1).day, ds = eng.bars(1, 600).filter((b) => b.day === last); if (ds.length) sessionProfile = profile(ds, meta.step);
    if (S.showDiv) divs = divergences(bars, 12);
    if (S.showBig && bars.length) prints = eng.prints.filter((p) => p.t >= bars[0].t && p.size >= eng.bigSize * S.bigx);
  }
  const profiles = S.frvps.map((r) => {
    const i0 = bars.findIndex((b) => b.t >= r.t0), j = bars.findIndex((b) => b.t >= r.t1), i1 = j < 0 ? bars.length - 1 : j; if (i0 < 0 || !intraday) return null;
    return { i0, i1, prof: profile(bars.slice(i0, i1 + 1), meta.step) };
  }).filter(Boolean);
  chart.set({ bars, type: S.type, overlays, subs, fp: { mode: fpOn ? S.fpMode : "off", ratio: S.ratio, step: meta.step, rowStep: meta.step }, showVol: S.showVol, volMode: S.volMode,
    showDelta: S.showDelta && intraday, showCvd: S.showCvd && intraday, profiles, prints, divs, tf: tfMin(), intraday, sessionProfile, showProfile: S.showProfile && intraday,
    bigSize: Math.max(1, eng.bigSize * S.bigx), title: `${S.sym}  ${S.tf === "D" ? "1D" : S.tf + "m"}`, reset });
  $("t-avwap").classList.toggle("on", chart.mode === "avwap"); $("t-frvp").classList.toggle("on", chart.mode === "frvp");
}

/* ---------------- side panels ---------------- */
function renderDom() {
  const el = $("tab-dom"), eng = feed.engine(S.sym), dom = feed.dom(S.sym); if (!eng || !dom || !eng.depth) { el.innerHTML = '<p class="note">Waiting for order-book depth…</p>'; return; }
  const v = dom.view(eng.depth.bids, eng.depth.asks), mx = Math.max(1, ...v.bids.map((x) => x.size), ...v.asks.map((x) => x.size)), d = (eng.lastPrice ?? 0);
  const row = (x, cls) => `<tr class="${cls}"><td class="sz"><span>${x.iceberg ? '<b class="ice">◆</b> ' : ""}${x.refills > 1 ? `<small class="ice">×${x.refills}</small> ` : ""}${x.size ? fmtV(x.size) : ""}</span><i class="bar" style="width:${(x.size / mx * 100).toFixed(0)}%"></i></td><td class="p"><span>${x.p.toFixed(2)}</span></td><td><span class="${x.delta > 0 ? "add" : x.delta < 0 ? "can" : ""}">${x.delta ? (x.delta > 0 ? "+" : "") + fmtV(x.delta) : ""}</span></td></tr>`;
  const asks = [...v.asks].reverse().map((x) => row(x, "ask")).join(""), bids = v.bids.map((x) => row(x, "bid")).join("");
  const spread = v.asks[0] && v.bids[0] ? (v.asks[0].p - v.bids[0].p).toFixed(2) : "–";
  const iceN = [...v.bids, ...v.asks].filter((x) => x.iceberg).length;
  el.innerHTML = `<table class="dom"><thead><tr><td>Size</td><td class="p">Price</td><td>Δ size</td></tr></thead><tbody>${asks}<tr class="last"><td></td><td class="p">${d.toFixed(2)}</td><td>spr ${spread}</td></tr>${bids}</tbody></table><p class="note">Δ size = change since the last book update (green adds, red pulls). <b class="ice">◆</b> = iceberg cue: the level keeps refilling while far more than its shown size has traded.${iceN ? ` ${iceN} flagged now.` : ""}</p>`;
}
function renderTape() {
  const eng = feed.engine(S.sym); if (!eng) return; const list = eng.prints.slice(-40).reverse();
  $("tab-tape").innerHTML = (list.length ? list.map((p) => `<div class="li"><span class="tag ${p.side > 0 ? "b" : "s"}">${p.side > 0 ? "BUY" : "SELL"}</span>${fmtV(p.size)} @ ${p.price.toFixed(2)} <small class="note">${hhmm(p.t)}</small></div>`).join("") : '<p class="note">No block prints yet.</p>') + `<p class="note">Prints of at least ${fmtV(eng.bigSize)} shares in a single trade. Change the threshold in the View tab.</p>`;
}
function renderSig() {
  const eng = feed.engine(S.sym), meta = feed.meta(S.sym); if (!eng || S.tf === "D") { $("tab-sig").innerHTML = '<p class="note">Order-flow signals are shown on intraday timeframes.</p>'; return; }
  const bars = eng.bars(+S.tf, 60), out = [];
  bars.forEach((b, i) => {
    if (i < 21) return; const a = annotate(b, { step: meta.step, ratio: S.ratio, avgVol: bars.slice(i - 20, i).reduce((s, x) => s + x.v, 0) / 20, avgRange: bars.slice(i - 20, i).reduce((s, x) => s + (x.h - x.l), 0) / 20 });
    if (a.stacked.length) out.push([b.t, a.stacked.length + " stacked imbalance" + (a.stacked.length > 1 ? "s" : ""), a.stacked[0].side > 0 || a.stacked[0].dir > 0 ? "b" : "s"]);
    if (a.absorption) out.push([b.t, a.absorption > 0 ? "Absorption: sellers absorbed, price held" : "Absorption: buyers absorbed, price capped", a.absorption > 0 ? "b" : "s"]);
    if (a.exhaustion) out.push([b.t, "Exhaustion at the " + a.exhaustion, a.exhaustion === "low" ? "b" : "s"]);
  });
  for (const d of divergences(bars, 12)) if (bars[d.i].t) out.push([bars[d.i].t, d.side > 0 ? "Bullish delta divergence" : "Bearish delta divergence", d.side > 0 ? "b" : "s"]);
  out.sort((a, b) => b[0] - a[0]);
  $("tab-sig").innerHTML = (out.slice(0, 40).map(([t, m, c]) => `<div class="li"><span class="tag ${c}">${hhmm(t).slice(0, 5)}</span>${esc(m)}</div>`).join("") || '<p class="note">Nothing flagged yet.</p>') + '<p class="note">Descriptive flags on recent bars, not trade advice.</p>';
}
function renderStats() {
  const eng = feed.engine(S.sym); if (!eng) return; const st = chart.stats(), dl = eng.buy - eng.sell, tot = eng.buy + eng.sell;
  $("tab-stats").innerHTML = `<div class="tile2"><div><small>Last</small><b>${(eng.lastPrice ?? 0).toFixed(2)}</b></div><div><small>Day delta</small><b style="color:var(${dl >= 0 ? "--up" : "--down"})">${dl >= 0 ? "+" : ""}${fmtV(dl)}</b></div><div><small>Buy vol</small><b>${fmtV(eng.buy)}</b></div><div><small>Sell vol</small><b>${fmtV(eng.sell)}</b></div><div><small>Day volume</small><b>${fmtV(tot)}</b></div><div><small>Ticks</small><b>${eng.n}</b></div><div><small>Render</small><b>${st.fps} fps</b></div><div><small>Draw time</small><b>${st.drawMs} ms</b></div></div>`;
}
function renderFeed() {
  const s = feed.status(); let txt, cls;
  if (s.mode === "live") { txt = "LIVE"; cls = "live"; } else if (s.mode === "fallback") { txt = "SIM · live feed down, retrying"; cls = "warn"; } else if (s.mode === "connecting") { txt = "SIM · connecting…"; cls = "warn"; } else { txt = s.mock.finished ? "SIM · session ended" : "SIM · simulated market"; cls = "sim"; }
  const c = $("feedchip"); c.textContent = txt; c.className = "chip " + cls; c.title = "Prices are simulated unless the chip says LIVE";
  $("feed-state").innerHTML = `Mode: <b>${esc(s.mode)}</b>${s.url ? `<br>Socket: ${esc(s.ws.state)} (attempt ${s.ws.attempts || 0})` : ""}<br>Simulated clock: ${hhmm(s.mock.simT)} IST at ${s.mock.speed}×${s.mock.finished ? " · finished" : ""}`;
  $("rp-play").textContent = s.mock.running ? "Pause" : "Play";
}
function renderTab() { ({ dom: renderDom, tape: renderTape, sig: renderSig, stats: renderStats })[tabNow]?.(); }

/* ---------------- indicators drawer ---------------- */
function renderInd() {
  $("ind-active").innerHTML = S.ind.map((s, i) => { const { name, params } = parse(s); return `<span>${esc(CATALOG[name]?.label || name)} ${esc(params.join(","))}<button data-rm="${i}" title="Remove">✕</button></span>`; }).join("") || '<small class="note">None</small>';
  $("ind-cat").innerHTML = GROUPS.map((g) => `<div class="grp">${g}</div>` + Object.entries(CATALOG).filter(([, d]) => d.group === g).map(([k, d]) => `<div class="irow"><span>${esc(d.label)}</span>${d.params.length ? `<input data-p="${k}" value="${d.params.join(",")}" title="Parameters">` : ""}<button class="tb" data-add="${k}">Add</button></div>`).join("")).join("");
}
$("ind-active").onclick = (e) => { const i = e.target.dataset.rm; if (i == null) return; S.ind.splice(+i, 1); renderInd(); refresh(); };
$("ind-cat").onclick = (e) => {
  const k = e.target.dataset.add; if (!k) return; const inp = $("ind-cat").querySelector(`[data-p="${k}"]`), p = inp ? inp.value.split(",").map((x) => +x.trim()).filter((x) => Number.isFinite(x) && x > 0 || x === 0) : [];
  S.ind.push(p.length ? `${k}:${p.join(",")}` : k); renderInd(); refresh();
};
async function listInto(kind, el, onLoad, label) {
  const items = await store.list(kind);
  el.innerHTML = items.map((x) => `<div><span>${esc(x.name)}</span><button class="tb" data-load="${esc(x.id)}">${label || "Load"}</button><button class="tb" data-del="${esc(x.id)}">✕</button></div>`).join("") || '<small class="note">Nothing saved yet.</small>';
  el.onclick = async (e) => { const l = e.target.dataset.load, d = e.target.dataset.del; if (l) onLoad(items.find((x) => x.id === l).data); if (d) { await store.remove(kind, d); listInto(kind, el, onLoad, label); } };
}
const refreshPresets = () => listInto("presets", $("pre-list"), (d) => { S.ind = d.ind.slice(); renderInd(); refresh(); });
$("pre-save").onclick = async () => { const n = $("pre-name").value.trim(); if (!n) return; await store.save("presets", n, { ind: S.ind }); $("pre-name").value = ""; refreshPresets(); };

/* ---------------- scanner ---------------- */
function renderConds() {
  $("scan-conds").innerHTML = ["Trend", "Momentum", "Range", "Volume", "Order flow"].map((g) => `<div class="grp">${g}</div>` + CONDITIONS.filter((c) => c.group === g).map((c) => `<div class="cond"><input type="checkbox" data-c="${c.id}" ${c.id in S.filters ? "checked" : ""}><span>${esc(c.label)}</span>${c.param != null ? `<input type="number" data-n="${c.id}" value="${S.filters[c.id] ?? c.param}" step="any">` : ""}</div>`).join("")).join("");
}
$("scan-conds").onchange = () => {
  S.filters = {}; for (const c of CONDITIONS) { const on = $("scan-conds").querySelector(`[data-c="${c.id}"]`).checked; if (on) { const n = $("scan-conds").querySelector(`[data-n="${c.id}"]`); S.filters[c.id] = n ? +n.value : true; } }
  renderScan();
};
function renderScan() {
  if (!$("d-scan").classList.contains("open")) return;
  const rows = feed.symbols().map((s) => { const m = feed.meta(s); return m && scanRow(s, m, feed.daily(s), feed.engine(s)); }).filter(Boolean);
  const hit = filterRows(rows, S.filters).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  $("scan-info").textContent = `${hit.length} of ${rows.length} symbols match ${Object.keys(S.filters).length} condition(s). Daily history and delivery % are simulated. Updates every few seconds.`;
  $("scan-t").innerHTML = '<tr><th>Symbol</th><th>LTP</th><th>Chg%</th><th>RVOL</th><th>Delta</th><th>RSI</th></tr>' + hit.map((r) => `<tr data-s="${esc(r.sym)}" style="cursor:pointer"><td>${esc(r.sym)}</td><td>${r.price.toFixed(2)}</td><td style="color:var(${r.chg >= 0 ? "--up" : "--down"})">${r.chg.toFixed(2)}</td><td>${(r.rvol ?? r.dailyRvol).toFixed(1)}×</td><td style="color:var(${r.delta >= 0 ? "--up" : "--down"})">${fmtV(r.delta)}</td><td>${r.rsi?.toFixed(0)}</td></tr>`).join("");
}
$("scan-t").onclick = (e) => { const tr = e.target.closest("tr[data-s]"); if (tr) setSym(tr.dataset.s); };
const refreshScreens = () => listInto("screens", $("scr-list"), (d) => { S.filters = d.filters || {}; renderConds(); renderScan(); });
$("scr-save").onclick = async () => { const n = $("scr-name").value.trim(); if (!n) return; await store.save("screens", n, { filters: S.filters }); $("scr-name").value = ""; refreshScreens(); };

/* ---------------- layouts + drawings ---------------- */
const layoutState = () => ({ sym: S.sym, tf: S.tf, type: S.type, fpMode: S.fpMode, ratio: S.ratio, volMode: S.volMode, showVol: S.showVol, showDelta: S.showDelta, showCvd: S.showCvd, showProfile: S.showProfile, showBig: S.showBig, showDiv: S.showDiv, bigx: S.bigx, ind: S.ind, weights: chart.weights });
function applyLayout(d) {
  Object.assign(S, d); chart.weights = d.weights || {}; syncControls(); setSym(S.sym, true);
}
const refreshLayouts = () => listInto("layouts", $("lay-list"), applyLayout);
$("lay-save").onclick = async () => { const n = $("lay-name").value.trim(); if (!n) return; await store.save("layouts", n, layoutState()); $("lay-name").value = ""; refreshLayouts(); };
const drawId = () => `${S.sym}_${S.tf}`.toLowerCase();
async function loadDrawings() {
  S.anchors = []; S.frvps = [];
  try { const all = await store.list("drawings"), m = all.find((x) => x.id === drawId()); if (m) { S.anchors = m.data.anchors || []; S.frvps = m.data.frvps || []; } } catch {}
  refresh();
}
let drawTimer; function saveDrawings() { clearTimeout(drawTimer); drawTimer = setTimeout(() => store.save("drawings", drawId(), { anchors: S.anchors, frvps: S.frvps }, drawId()).catch(() => {}), 600); }
function noteStore() { $("store-note").textContent = store.mode === "cloud" ? "Saved to your OrderLens account (Firestore)." : "Saved in this browser only. Deploy firestore.rules from the repo to sync to your account." + (store.err ? ` (${store.err})` : ""); }

/* ---------------- controls ---------------- */
function syncControls() {
  $("sym").value = S.sym; $("ctype").value = S.type; $("fpmode").value = S.fpMode;
  document.querySelectorAll("#tf button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.tf));
  $("o-vol").checked = S.showVol; $("o-delta").checked = S.showDelta; $("o-cvd").checked = S.showCvd; $("o-prof").checked = S.showProfile; $("o-big").checked = S.showBig; $("o-div").checked = S.showDiv;
  $("o-volmode").value = S.volMode; $("o-ratio").value = S.ratio; $("o-bigx").value = String(S.bigx); renderInd();
}
function setSym(sym) { S.sym = sym; feed.setActive(sym); $("sym").value = sym; S.anchors = []; S.frvps = []; refresh(true); loadDrawings(); renderTab(); }
$("sym").onchange = (e) => setSym(e.target.value);
$("tf").onclick = (e) => { const v = e.target.dataset.v; if (!v) return; S.tf = v; syncControls(); refresh(true); loadDrawings(); };
$("ctype").onchange = (e) => { S.type = e.target.value; refresh(); };
$("fpmode").onchange = (e) => { S.fpMode = e.target.value; refresh(true); };
for (const [id, key, ck] of [["o-vol", "showVol", 1], ["o-delta", "showDelta", 1], ["o-cvd", "showCvd", 1], ["o-prof", "showProfile", 1], ["o-big", "showBig", 1], ["o-div", "showDiv", 1]]) $(id).onchange = (e) => { S[key] = e.target.checked; refresh(); };
$("o-volmode").onchange = (e) => { S.volMode = e.target.value; refresh(); };
$("o-ratio").onchange = (e) => { S.ratio = Math.min(10, Math.max(1.5, +e.target.value || 3)); refresh(); };
$("o-bigx").onchange = (e) => { S.bigx = +e.target.value; refresh(); };
const setMode = (m) => { chart.mode = chart.mode === m ? null : m; chart.cv.style.cursor = chart.mode ? "crosshair" : "default"; chart.requestDraw(); refresh(); };
$("t-avwap").onclick = () => setMode("avwap"); $("t-frvp").onclick = () => setMode("frvp");
$("t-clear").onclick = () => { S.anchors = []; S.frvps = []; S.ind = S.ind.filter((s) => !s.startsWith("avwap")); renderInd(); saveDrawings(); refresh(); };
const drawer = (id, open) => { document.querySelectorAll(".drawer").forEach((d) => d.classList.remove("open")); if (open) $(id).classList.add("open"); };
$("b-ind").onclick = () => { renderInd(); refreshPresets(); drawer("d-ind", true); };
$("b-scan").onclick = () => { renderConds(); refreshScreens(); drawer("d-scan", true); renderScan(); };
$("b-lay").onclick = () => { refreshLayouts(); noteStore(); drawer("d-lay", true); };
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => drawer("", false)));
$("stabs").onclick = (e) => { const t = e.target.dataset.t; if (!t) return; tabNow = t; document.querySelectorAll("#stabs button").forEach((b) => b.classList.toggle("on", b === e.target)); document.querySelectorAll(".tabp").forEach((p) => p.classList.toggle("on", p.id === "tab-" + t)); renderTab(); };
$("rp-play").onclick = () => { const m = feed.mock; m.running ? m.pause() : m.start(); renderFeed(); };
$("rp-speed").onchange = (e) => feed.mock.setSpeed(+e.target.value);
$("rp-restart").onclick = () => { feed.mock.restart(); refresh(true); };
$("ws-go").onclick = () => { const u = $("ws-url").value.trim(); if (!/^wss?:\/\//.test(u)) { $("feed-state").textContent = "Enter a ws:// or wss:// URL."; return; } startFeed(u); };
$("ws-off").onclick = () => startFeed(null);

function startFeed(url) {
  const speed = +$("rp-speed").value || 10, prev = feed; if (prev) prev.stop();
  feed = new ResilientFeed({ url, mock: new MockFeed({ speed }) }); feed.setActive(S.sym);
  let pending = false; feed.onUpdate(() => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; refresh(); }); } });
  feed.onStatus(renderFeed); feed.start(); if (!$("sym").options.length) $("sym").innerHTML = feed.symbols().map((s) => `<option>${esc(s)}</option>`).join(""); $("sym").value = S.sym; refresh(true);
}

/* ---------------- boot ---------------- */
function boot(user) {
  let db = null; try { db = FS.getFirestore(fbApp); } catch {}
  uid = user ? user.uid : "guest"; store = new Store({ db: user ? db : null, uid, fs: FS }); store.onMode(noteStore);
  chart = new Chart($("cv"));
  chart.on("anchor", (i) => { const b = chart.d.bars[i]; if (!b) return; S.anchors.push(b.t); if (!S.ind.some((s) => s.startsWith("avwap"))) S.ind.push("avwap"); chart.mode = null; renderInd(); saveDrawings(); refresh(); })
    .on("range", (i0, i1) => { const b = chart.d.bars; S.frvps.push({ t0: b[i0].t, t1: b[i1].t }); if (S.frvps.length > 6) S.frvps.shift(); chart.mode = null; saveDrawings(); refresh(); });
  startFeed(null); syncControls();
  store.list("layouts").then((l) => { if (l[0] && !sessionStorage.getItem("ml-booted")) { /* offer the latest layout via the Layouts drawer, do not override silently */ } }).catch(() => {});
  sessionStorage.setItem("ml-booted", "1"); loadDrawings(); noteStore();
  setInterval(() => { renderTab(); renderFeed(); }, 200); setInterval(renderScan, 3000);
  window.__ml = { S, chart, get feed() { return feed; }, get store() { return store; } }; // handy for debugging in the console
  const fp = $("fps"); setInterval(() => { const s = chart.stats(); fp.textContent = `${s.fps} fps · ${s.drawMs} ms`; }, 500);
}
const fbApp = initializeApp(firebaseConfig);
const guestOk = new URLSearchParams(location.search).has("guest");
try {
  const auth = getAuth(fbApp);
  let booted = false; onAuthStateChanged(auth, (u) => { if (booted) return; if (!u && !guestOk) { location.href = "login.html"; return; } booted = true; boot(u); });
} catch (e) { console.error(e); if (guestOk) boot(null); else location.href = "login.html"; }
