// Charts tab: TradingView lightweight-charts v5 (addSeries + panes). Indicators come from the shared ml/indicators.js catalog.
import { api } from "../api.js";
import { loadLWC, baseOptions, addPrice, aggregate, pal } from "./lwc.js";
import { CATALOG, GROUPS, sma, ohlcProfile } from "../../ml/indicators.js";
import { esc, num, ic, IST } from "../ui.js";
const TFS = { "1m": ["1m", "5d"], "5m": ["5m", "5d"], "15m": ["15m", "1mo"], "30m": ["30m", "1mo"], "1H": ["60m", "3mo"], "4H": ["60m", "6mo"], "1D": ["1d", "1y"], "1W": ["1wk", "5y"] };
const TYPES = { candle: "Candles", hollow: "Hollow", ha: "Heikin Ashi", line: "Line", area: "Area" };
const RANGES = { "": "Default range", "1d": "1 session", "5d": "5 sessions", "1mo": "1 month", "3mo": "3 months", "6mo": "6 months", "1y": "1 year", "5y": "5 years", max: "Max" };
const COLORS = ["#F59E0B", "#22D3EE", "#A78BFA", "#F472B6", "#34D399", "#60A5FA", "#FB923C"];
const KEY = "ol:chart:v1", load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
const clean = (x) => x.filter((n) => Number.isFinite(n));
export function Charts(root, d, exch, opts = {}) {
  const S = { tf: "5m", type: "candle", range: "", vol: true, cvd: false, delta: false, profile: false, log: false, auto: true, ind: [], ...load() };
  if (!S.ind.length && !load().ind) S.ind = [{ id: 1, name: "ema", params: [20], color: COLORS[0], on: true }];
  S.ind = S.ind.filter((i) => CATALOG[i.name]); let uid = Math.max(1, ...S.ind.map((i) => i.id)) + 1;
  const sym = d.symbol; let L, chart, box, bars = [], priceSeries, destroyed = false, timer, clock, vpRaf, tipEl;
  root.innerHTML = `<div class="ctb"><div class="grp" id="tf">${Object.keys(TFS).map((t) => `<button data-t="${t}">${t}</button>`).join("")}</div>
    <div class="grp" id="ty">${Object.entries(TYPES).map(([k, v]) => `<button data-t="${k}">${v}</button>`).join("")}</div>
    <button class="btn o sm" id="fx">fx Indicators</button><select id="rg" aria-label="Date range">${Object.entries(RANGES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <button class="ibtn" id="rf" title="Refresh" aria-label="Refresh" style="width:32px;height:32px">${ic("refresh", 16)}</button><button class="ibtn" id="fsb" title="Fullscreen" aria-label="Fullscreen" style="width:32px;height:32px">${ic("expand", 16)}</button></div>
    <div class="ctb"><label class="ck"><input type="checkbox" id="kv">Volume</label><label class="ck"><input type="checkbox" id="kc">CVD (est.)</label><label class="ck"><input type="checkbox" id="kd">Delta (est.)</label><label class="ck"><input type="checkbox" id="kp">Volume profile (approx.)</label><label class="ck"><input type="checkbox" id="ka">Auto scale</label><label class="ck"><input type="checkbox" id="kl">Log</label></div>
    <div class="chartbox full" id="box"><div class="cmsg">Loading chart…</div></div>
    <div class="cft"><span id="ft">–</span><span>IST <b class="num" id="ck"></b> · delayed data</span></div>
    <p class="note">Order-flow rows here are <b>estimated from candles</b> (close-location method), not tick data. Real footprint and delta are in <a href="/market-lab?sym=${encodeURIComponent(sym)}" style="color:var(--p1)">Market Lab</a>.</p>
    <div class="dr" id="dr" hidden><div class="pn"><div class="hh"><b>Indicators</b><button class="ibtn" id="dx" aria-label="Close">${ic("x", 16)}</button></div><div class="bb"><input id="iq" placeholder="Search indicators…" aria-label="Search indicators"><div id="ia" style="margin:10px 0"></div><div id="ic"></div></div></div></div>`;
  const $ = (s) => root.querySelector(s);
  const sync = () => { root.querySelectorAll("#tf button").forEach((b) => b.classList.toggle("on", b.dataset.t === S.tf)); root.querySelectorAll("#ty button").forEach((b) => b.classList.toggle("on", b.dataset.t === S.type)); $("#rg").value = S.range; for (const [id, k] of [["kv", "vol"], ["kc", "cvd"], ["kd", "delta"], ["kp", "profile"], ["ka", "auto"], ["kl", "log"]]) $("#" + id).checked = S[k]; };
  const persist = () => save({ tf: S.tf, type: S.type, range: S.range, vol: S.vol, cvd: S.cvd, delta: S.delta, profile: S.profile, log: S.log, auto: S.auto, ind: S.ind });
  async function fetchBars() {
    const [iv, rg] = TFS[S.tf]; const r = await api.candles(sym, exch, iv, S.range || rg); let b = (r.bars || []).map((x) => ({ ...x }));
    if (S.tf === "4H") b = aggregate(b, 4); return { bars: b, r };
  }
  const line = (series, pane, color, o = {}) => chart.addSeries(L.LineSeries, { color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...o }, pane);
  const pts = (arr, T) => arr.map((v, i) => ({ time: T[i], value: v })).filter((p) => Number.isFinite(p.value));
  async function draw(keepRange) {
    if (destroyed) return; box = $("#box"); if (!keepRange) box.innerHTML = `<div class="cmsg">Loading chart…</div>`;
    let res, c; try { [L, res] = await Promise.all([loadLWC(), fetchBars()]); } catch (e) { box.innerHTML = `<div class="cmsg"><div>${esc(e.message)}<br><button class="btn o sm" id="rt" style="margin-top:8px">Retry</button></div></div>`; $("#rt").onclick = () => draw(); return; }
    if (destroyed || !box.isConnected) return; c = res.r; const vr = keepRange && chart ? chart.timeScale().getVisibleLogicalRange() : null;
    if (chart) chart.remove(); box.innerHTML = "";
    if (!res.bars.length) { box.innerHTML = `<div class="cmsg">No candles available for this timeframe.</div>`; return; }
    chart = L.createChart(box, baseOptions(L, { timeScale: { ...baseOptions(L).timeScale, timeVisible: !["1D", "1W"].includes(S.tf) } }));
    chart.priceScale("right").applyOptions({ autoScale: S.auto, mode: S.log ? L.PriceScaleMode.Logarithmic : L.PriceScaleMode.Normal });
    const pr = addPrice(L, chart, S.type, res.bars, 0); priceSeries = pr.series; bars = pr.bars; const T = bars.map((b) => b.time), day = bars.map((b) => Math.floor(b.time / 86400)), p = pal();
    let pane = 1; const sub = [];
    if (S.vol) { const v = chart.addSeries(L.HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, pane); v.setData(bars.map((b) => ({ time: b.time, value: b.v, color: (b.c >= b.o ? p.up : p.dn) + "99" }))); const m = sma(bars.map((b) => b.v), 20), ml = line(null, pane, "#F59E0B"); ml.setData(pts(m, T)); pane++; }
    const intra = !["1D", "1W"].includes(S.tf), ctx = { day, anchors: [] };
    for (const ind of S.ind) {
      const def = CATALOG[ind.name]; if (!def || !ind.on) continue; if (["vwap", "pivots", "fibpivots"].includes(ind.name) && !intra) continue;
      let out; try { out = def.run(bars, ind.params, ctx); } catch { continue; }
      const keys = Object.keys(out);
      if (def.pane === "overlay") keys.forEach((k, i) => { const arr = out[k]; if (!Array.isArray(arr) || !clean(arr).length) return; const s = def.dots ? line(null, 0, ind.color, { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 }) : line(null, 0, i ? ind.color + (i > 2 ? "88" : "") : ind.color, ind.name.includes("pivots") ? { lineType: L.LineType.WithSteps, lineWidth: 1 } : {}); s.setData(pts(arr, T)); });
      else { const lv = def.levels ? def.levels(ind.params) : []; keys.forEach((k, i) => { const arr = out[k]; if (!Array.isArray(arr) || !clean(arr).length) return; const hist = (def.hist || (ind.name === "macd" ? ["hist"] : [])).includes(k); const s = hist ? chart.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane) : line(null, pane, i ? COLORS[(i + 3) % COLORS.length] : ind.color); s.setData(hist ? arr.map((v, j) => ({ time: T[j], value: v, color: v >= 0 ? p.up + "99" : p.dn + "99" })).filter((q) => Number.isFinite(q.value)) : pts(arr, T)); if (i === 0) lv.forEach((y) => s.createPriceLine({ price: y, color: p.muted, lineWidth: 1, lineStyle: 2, axisLabelVisible: false })); }); sub.push(pane); pane++; }
    }
    for (const [on, name] of [[S.cvd, "estcvd"], [S.delta, "estdelta"]]) if (on) { const def = CATALOG[name], out = def.run(bars, [], ctx), k = Object.keys(out)[0]; const s = def.hist ? chart.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane) : line(null, pane, "#22D3EE", { lineWidth: 2 }); s.setData(def.hist ? out[k].map((v, j) => ({ time: T[j], value: v, color: v >= 0 ? p.up + "99" : p.dn + "99" })) : pts(out[k], T)); pane++; }
    try { const ps = chart.panes(); if (ps[0]?.setStretchFactor) { ps[0].setStretchFactor(4); ps.slice(1).forEach((x) => x.setStretchFactor && x.setStretchFactor(1)); } } catch {}
    if (vr) chart.timeScale().setVisibleLogicalRange(vr); else chart.timeScale().fitContent();
    legend(); tip(); vp();
    $("#ft").textContent = `${bars.length} candles · ${S.tf}${S.tf === "4H" ? " (built from 1H)" : ""}${c.clamped ? " · range limited by data provider" : ""} · ${c.source === "yahoo" ? "Yahoo (delayed)" : "SIMULATED"}`;
  }
  function legend() {
    const el = document.createElement("div"); el.className = "legend"; el.innerHTML = `<div class="ohlc num" id="oh"></div><div class="chips">${S.ind.map((i) => `<span class="chip" data-id="${i.id}" style="${i.on ? "" : "opacity:.5"}"><i style="background:${i.color}"></i>${esc(CATALOG[i.name].label)} ${esc(i.params.join(","))}<button data-a="eye" aria-label="Toggle">${ic(i.on ? "eye" : "eyeoff", 12)}</button><button data-a="cfg" aria-label="Settings">${ic("gear", 12)}</button><button data-a="rm" aria-label="Remove">${ic("x", 12)}</button></span>`).join("")}</div>`; box.append(el);
    el.querySelector(".chips").onclick = (e) => { const b = e.target.closest("button"), id = +e.target.closest(".chip")?.dataset.id; if (!b) return; const i = S.ind.find((x) => x.id === id); if (b.dataset.a === "rm") S.ind = S.ind.filter((x) => x !== i); else if (b.dataset.a === "eye") i.on = !i.on; else return openDr(); persist(); draw(true); };
    tipEl = el.querySelector("#oh");
  }
  function tip() { chart.subscribeCrosshairMove((q) => { const v = q.seriesData?.get(priceSeries); tipEl.textContent = v ? (v.close !== undefined ? `O ${num(v.open)}  H ${num(v.high)}  L ${num(v.low)}  C ${num(v.close)}` : `${num(v.value)}`) : ""; }); }
  function vp() {
    root.querySelector(".vpo")?.remove(); if (!S.profile || !bars.length) return;
    const o = document.createElement("div"); o.className = "vpo"; o.setAttribute("aria-label", "Approximate volume profile"); o.style.cssText = "position:absolute;right:64px;top:0;width:90px;height:100%;pointer-events:none;z-index:3"; box.append(o);
    const draw1 = () => { if (destroyed || !chart) return; const lr = chart.timeScale().getVisibleLogicalRange(), a = Math.max(0, Math.floor(lr?.from ?? 0)), z = Math.min(bars.length - 1, Math.ceil(lr?.to ?? bars.length)); const pf = ohlcProfile(bars.slice(a, z + 1), 40), mx = Math.max(...pf.rows.map((r) => r.v), 1); let h = ""; for (const r of pf.rows) { const y = priceSeries.priceToCoordinate(r.p), hh = Math.max(2, (priceSeries.priceToCoordinate(r.p - (pf.step || 0)) - y) * 0.9); if (y == null || !Number.isFinite(y)) continue; h += `<i style="position:absolute;right:0;top:${y - hh / 2}px;height:${hh}px;width:${(r.v / mx) * 100}%;background:${Math.abs(r.p - pf.poc) < (pf.step || 1) / 2 ? "#F59E0B" : "var(--p1)"};opacity:.45"></i>`; } o.innerHTML = h; };
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => { cancelAnimationFrame(vpRaf); vpRaf = requestAnimationFrame(draw1); }); draw1();
  }
  /* indicator drawer */
  const dr = $("#dr");
  function drawDr() {
    const q = $("#iq").value.toLowerCase();
    $("#ia").innerHTML = S.ind.map((i) => `<div class="irow" data-id="${i.id}" style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><input type="color" value="${i.color}" data-a="col" aria-label="Colour" style="width:34px;padding:0"><span style="flex:1;font-size:13px">${esc(CATALOG[i.name].label)}</span>${CATALOG[i.name].params.length ? `<input data-a="par" value="${esc(i.params.join(","))}" style="width:84px" aria-label="Parameters">` : ""}<button class="ibtn" data-a="eye" aria-label="Toggle visibility" style="width:30px;height:30px">${ic(i.on ? "eye" : "eyeoff", 14)}</button><button class="ibtn" data-a="rm" aria-label="Remove" style="width:30px;height:30px">${ic("x", 14)}</button></div>`).join("") || '<p class="note">No indicators added.</p>';
    $("#ic").innerHTML = GROUPS.map((g) => { const items = Object.entries(CATALOG).filter(([, x]) => x.group === g && x.label.toLowerCase().includes(q) && !x.label.includes("Delivery") && x.label !== "Anchored VWAP" && !x.label.includes("estimated")); return items.length ? `<div class="note" style="margin:10px 0 4px"><b>${g}</b></div>` + items.map(([k, x]) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><span style="font-size:13px">${esc(x.label)} <small class="note">${x.pane === "sub" ? "pane" : "overlay"}</small></span><button class="btn o sm" data-add="${k}">Add</button></div>`).join("") : ""; }).join("");
  }
  const openDr = () => { dr.hidden = false; drawDr(); };
  $("#fx").onclick = openDr; $("#dx").onclick = () => (dr.hidden = true); dr.onclick = (e) => { if (e.target === dr) dr.hidden = true; }; $("#iq").oninput = drawDr;
  $("#ic").onclick = (e) => { const k = e.target.closest("[data-add]")?.dataset.add; if (!k) return; S.ind.push({ id: uid++, name: k, params: [...CATALOG[k].params], color: COLORS[S.ind.length % COLORS.length], on: true }); persist(); drawDr(); draw(true); };
  const edit = (e, ev) => { const row = e.target.closest("[data-id]"), a = e.target.closest("[data-a]")?.dataset.a; if (!row || !a) return; const i = S.ind.find((x) => x.id === +row.dataset.id); if (!i) return;
    if (a === "rm") S.ind = S.ind.filter((x) => x !== i); else if (a === "eye" && ev === "click") i.on = !i.on; else if (a === "col") i.color = e.target.value; else if (a === "par") { const n = e.target.value.split(",").map(Number); if (n.length === i.params.length && n.every((x) => Number.isFinite(x) && x > 0)) i.params = n; else return; } else return; persist(); if (ev === "click") drawDr(); draw(true); };
  $("#ia").onclick = (e) => edit(e, "click"); $("#ia").onchange = (e) => edit(e, "change");
  /* toolbar */
  $("#tf").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { S.tf = b.dataset.t; persist(); sync(); draw(); } };
  $("#ty").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { S.type = b.dataset.t; persist(); sync(); draw(true); } };
  $("#rg").onchange = (e) => { S.range = e.target.value; persist(); draw(); };
  for (const [id, k] of [["kv", "vol"], ["kc", "cvd"], ["kd", "delta"], ["kp", "profile"], ["ka", "auto"], ["kl", "log"]]) $("#" + id).onchange = (e) => { S[k] = e.target.checked; persist(); draw(true); };
  $("#rf").onclick = () => draw(true);
  $("#fsb").onclick = () => { $("#box").classList.toggle("fs"); opts.onFs?.($("#box").classList.contains("fs")); };
  addEventListener("keydown", kd); function kd(e) { if (e.key === "Escape") { $("#box")?.classList.remove("fs"); if (dr) dr.hidden = true; } }
  const tick = () => { const el = $("#ck"); if (el) el.textContent = IST(); }; tick(); clock = setInterval(tick, 1000);
  timer = setInterval(() => { if (document.visibilityState === "visible" && !["1D", "1W"].includes(S.tf) && root.isConnected) draw(true); }, 60000);
  sync(); draw();
  return () => { destroyed = true; clearInterval(timer); clearInterval(clock); removeEventListener("keydown", kd); if (chart) chart.remove(); };
}
