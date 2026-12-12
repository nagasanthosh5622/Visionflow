// Market Lab chart: a dependency-free canvas renderer built for order flow.
// Price pane (candles / hollow / Heikin-Ashi / OHLC / line / area, overlays, footprint, volume profile, big-trade bubbles,
// delta-divergence markers) plus volume, delta, CVD and indicator sub-panes. Panes are resizable (drag a divider).
// Draws only visible bars, batches paths by colour, and repaints at most once per animation frame.
import { annotate, bucket } from "./orderflow.js";
import { sma, heikinAshi } from "./indicators.js";

export const COLORS = { bg: "#0b1220", grid: "#162238", line: "#23324f", text: "#94a3b8", ink: "#e2e8f0", up: "#22c55e", down: "#ef4444", brand: "#22d3ee", amber: "#f59e0b", violet: "#a78bfa", pink: "#f472b6" };
const PAL = ["#22d3ee", "#f59e0b", "#a78bfa", "#f472b6", "#34d399", "#60a5fa", "#fb923c", "#e879f9", "#facc15", "#2dd4bf"];
const AXIS = 66, TAXIS = 22, MINH = 54, FONT = '11px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', SMALL = '10px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const STEPS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25, 50, 100, 250];
const fmtV = (n) => { const a = Math.abs(n); return a >= 1e7 ? (n / 1e7).toFixed(1) + "Cr" : a >= 1e5 ? (n / 1e5).toFixed(1) + "L" : a >= 1e4 ? Math.round(n / 1e3) + "k" : a >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(Math.round(n)); };
const fmtP = (p) => (Math.abs(p) >= 1000 ? p.toFixed(1) : p.toFixed(2));
const ist = (t) => new Date((t + 19800) * 1000);
const pad2 = (n) => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export class Chart {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext("2d"); this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.d = { bars: [], type: "candle", overlays: [], subs: [], fp: { mode: "off", ratio: 3, step: 0.5, rowStep: 0.5 }, showVol: true, volMode: "dir", showDelta: true, showCvd: true,
      profiles: [], prints: [], divs: [], tf: 1, intraday: true, sessionProfile: null, showProfile: true, bigSize: 1, notes: {} };
    this.barW = 16; this.endIdx = 0; this.follow = true; this.weights = {}; this.mode = null; this.mouse = null; this.drag = null; this.cb = {};
    this.dirty = false; this.annCache = new Map(); this.frames = []; this.lastDraw = 0; this.fpsVal = 0; this.drawMs = 0; this.layout = { panes: [] };
    this.resize(); this.bind();
    this.ro = new ResizeObserver(() => { this.resize(); this.requestDraw(); }); this.ro.observe(canvas.parentElement || canvas);
  }
  on(ev, fn) { this.cb[ev] = fn; return this; }
  emit(ev, ...a) { this.cb[ev] && this.cb[ev](...a); }
  resize() {
    const p = this.cv.parentElement, w = Math.max(320, (p ? p.clientWidth : 800)), h = Math.max(260, (p ? p.clientHeight : 600));
    this.w = w; this.h = h; this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.cv.style.width = w + "px"; this.cv.style.height = h + "px";
  }
  // ---------------------------------------------------------------------------------------------- data
  set(d) {
    const prevN = this.d.bars.length; Object.assign(this.d, d);
    const b = this.d.bars, n = b.length;
    this.view = this.d.type === "ha" && n ? (() => { const h = heikinAshi(b.map((x) => x.o), b.map((x) => x.h), b.map((x) => x.l), b.map((x) => x.c)); return b.map((x, i) => ({ ...x, o: h.o[i], h: h.h[i], l: h.l[i], c: h.c[i] })); })() : b;
    const v = b.map((x) => x.v); this.volMA = sma(v, 20);
    this.avgVol = b.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 20); j < i; j++) { s += b[j].v; k++; } return k ? s / k : 0; });
    this.avgRange = b.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 20); j < i; j++) { s += b[j].h - b[j].l; k++; } return k ? s / k : 0; });
    if (!prevN || d.reset) { this.endIdx = n + 3; this.follow = true; this.barW = d.fp && d.fp.mode !== "off" ? 56 : 12; }
    else if (this.follow) this.endIdx = n + 3;
    this.requestDraw();
  }
  requestDraw() { if (this.dirty) return; this.dirty = true; requestAnimationFrame(() => { this.dirty = false; this.draw(); }); }
  scrollToEnd() { this.follow = true; this.endIdx = this.d.bars.length + 3; this.requestDraw(); }
  stats() { return { fps: Math.round(this.fpsVal), drawMs: +this.drawMs.toFixed(2), bars: this.d.bars.length, barW: Math.round(this.barW) }; }

  // ---------------------------------------------------------------------------------------------- layout
  panes() {
    const d = this.d, list = [{ id: "price", kind: "price", w: 6 }];
    if (d.showVol) list.push({ id: "vol", kind: "vol", w: 1.5 });
    if (d.showDelta) list.push({ id: "delta", kind: "delta", w: 1.5 });
    if (d.showCvd) list.push({ id: "cvd", kind: "cvd", w: 1.5 });
    for (const s of d.subs) list.push({ id: "sub:" + s.id, kind: "sub", sub: s, w: 1.7 });
    for (const p of list) p.w = this.weights[p.id] ?? p.w;
    const avail = this.h - TAXIS, tot = list.reduce((a, p) => a + p.w, 0); let y = 0;
    for (const p of list) { p.h = Math.max(p.id === "price" ? 140 : MINH, Math.round((p.w / tot) * avail)); p.top = y; y += p.h; }
    const over = y - avail; if (over > 0) { const pr = list[0]; pr.h = Math.max(100, pr.h - over); let yy = 0; for (const p of list) { p.top = yy; yy += p.h; } }
    return list;
  }
  geom() {
    const rightRes = this.d.showProfile && this.d.sessionProfile ? 118 : 0;
    this.plotL = 0; this.plotR = this.w - AXIS - rightRes; this.profR = this.w - AXIS;
    this.plotW = this.plotR - this.plotL;
    const n = this.d.bars.length, vis = this.plotW / this.barW;
    this.endIdx = Math.min(this.endIdx, n + vis * 0.6); this.endIdx = Math.max(this.endIdx, Math.min(n, 4));
    this.first = this.endIdx - vis; this.i0 = Math.max(0, Math.floor(this.first) - 1); this.i1 = Math.min(n - 1, Math.ceil(this.endIdx));
  }
  xOf(i) { return this.plotL + (i - this.first + 0.5) * this.barW; }
  idxAt(x) { return Math.floor((x - this.plotL) / this.barW + this.first); }

  // ---------------------------------------------------------------------------------------------- draw
  draw() {
    const t0 = performance.now(), g = this.g, d = this.d; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = COLORS.bg; g.fillRect(0, 0, this.w, this.h);
    this.geom(); const panes = (this.layout.panes = this.panes()); this.layout.byId = Object.fromEntries(panes.map((p) => [p.id, p]));
    if (!d.bars.length) { g.fillStyle = COLORS.text; g.font = FONT; g.fillText("Loading…", 20, 30); return; }
    for (const p of panes) {
      g.save(); g.beginPath(); g.rect(0, p.top, this.w, p.h); g.clip();
      g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(0, p.top + p.h - 0.5); g.lineTo(this.w, p.top + p.h - 0.5); g.stroke();
      ({ price: () => this.drawPrice(p), vol: () => this.drawVol(p), delta: () => this.drawDelta(p), cvd: () => this.drawCvd(p), sub: () => this.drawSub(p) })[p.kind]();
      g.restore();
    }
    this.drawTimeAxis(panes); this.drawCrosshair(panes);
    const dt = performance.now() - t0; this.drawMs = this.drawMs * 0.9 + dt * 0.1;
    const now = performance.now(); this.frames.push(now); while (this.frames.length && now - this.frames[0] > 1000) this.frames.shift(); this.fpsVal = this.frames.length;
  }
  gridV(p) { // vertical grid
    const g = this.g; g.strokeStyle = COLORS.grid; g.beginPath();
    const every = Math.max(1, Math.round(90 / this.barW)); for (let i = Math.ceil(this.i0 / every) * every; i <= this.i1; i += every) { const x = Math.round(this.xOf(i)) + 0.5; g.moveTo(x, p.top); g.lineTo(x, p.top + p.h); } g.stroke();
  }
  axisBox(p) { const g = this.g; g.fillStyle = "#0e1627"; g.fillRect(this.w - AXIS, p.top, AXIS, p.h); g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(this.w - AXIS + 0.5, p.top); g.lineTo(this.w - AXIS + 0.5, p.top + p.h); g.stroke(); }
  yAxis(p, y, min, max, fmt = fmtP, count = 5) {
    const g = this.g; g.font = SMALL; g.textAlign = "left"; g.fillStyle = COLORS.text; g.strokeStyle = COLORS.grid; g.beginPath();
    const stepRaw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(stepRaw || 1)), st = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= stepRaw) || mag * 10;
    for (let v = Math.ceil(min / st) * st; v <= max; v += st) { const yy = Math.round(y(v)) + 0.5; g.moveTo(0, yy); g.lineTo(this.plotR + (this.profR - this.plotR), yy); }
    g.stroke(); for (let v = Math.ceil(min / st) * st; v <= max; v += st) g.fillText(fmt(v), this.w - AXIS + 6, y(v) + 3);
  }
  range(fn) { let lo = Infinity, hi = -Infinity; for (let i = this.i0; i <= this.i1; i++) { const r = fn(i); if (!r) continue; if (r[0] < lo) lo = r[0]; if (r[1] > hi) hi = r[1]; } if (!isFinite(lo)) { lo = 0; hi = 1; } if (hi === lo) { hi += 1; lo -= 1; } const pd = (hi - lo) * 0.06; return [lo - pd, hi + pd]; }

  drawPrice(p) {
    const g = this.g, d = this.d, V = this.view; this.axisBox(p);
    const [lo, hi] = (p.scale = this.range((i) => [V[i].l, V[i].h]));
    const top = p.top + 4, hgt = p.h - 8, y = (v) => top + (hi - v) / (hi - lo) * hgt; p.y = y; p.lo = lo; p.hi = hi;
    this.gridV(p); this.yAxis(p, y, lo, hi);
    const bw = this.barW, fpMode = d.fp.mode, rowPx = (s) => (s / (hi - lo)) * hgt;
    let step = d.fp.step; if (fpMode !== "off") { let k = STEPS.findIndex((s) => s >= step - 1e-9); if (k < 0) k = STEPS.length - 1; while (rowPx(STEPS[k]) < 11 && k < STEPS.length - 1) k++; step = STEPS[k]; }
    p.rowStep = step; const fp = fpMode !== "off" && d.tf >= 1 && d.intraday && bw >= 9, text = fp && bw >= 52 && rowPx(step) >= 10 && (this.i1 - this.i0) * ((hi - lo) / step) < 2600;
    // session profile + FRVP behind candles
    this.drawProfiles(p, y);
    if (d.sessionLines) for (const lv of d.sessionLines) if (lv.v >= lo && lv.v <= hi) { g.strokeStyle = lv.color; g.setLineDash(lv.dash || [4, 3]); g.beginPath(); g.moveTo(0, Math.round(y(lv.v)) + 0.5); g.lineTo(this.profR, Math.round(y(lv.v)) + 0.5); g.stroke(); g.setLineDash([]); }
    if (fp) this.drawFootprint(p, y, step, text);
    else this.drawCandles(p, y, V);
    this.drawOverlays(p, y);
    this.drawPrints(p, y); this.drawMarkers(p, y);
    // last price tag
    const last = d.bars[d.bars.length - 1], ly = y(last.c); if (ly > p.top && ly < p.top + p.h) { g.fillStyle = last.c >= last.o ? COLORS.up : COLORS.down; g.fillRect(this.w - AXIS, ly - 8, AXIS, 16); g.fillStyle = "#04111f"; g.font = FONT; g.textAlign = "left"; g.fillText(fmtP(last.c), this.w - AXIS + 6, ly + 4); }
    // legend
    this.legend(p);
  }
  drawCandles(p, y, V) {
    const g = this.g, type = this.d.type, bw = this.barW, w = Math.max(1, Math.min(bw * 0.72, bw - 2));
    if (type === "line" || type === "area") {
      g.strokeStyle = COLORS.brand; g.lineWidth = 1.6; g.beginPath(); let st = false;
      for (let i = this.i0; i <= this.i1; i++) { const x = this.xOf(i), yy = y(V[i].c); st ? g.lineTo(x, yy) : g.moveTo(x, yy); st = true; } g.stroke(); g.lineWidth = 1;
      if (type === "area") { g.lineTo(this.xOf(this.i1), p.top + p.h); g.lineTo(this.xOf(this.i0), p.top + p.h); g.closePath(); const gr = g.createLinearGradient(0, p.top, 0, p.top + p.h); gr.addColorStop(0, "rgba(34,211,238,.28)"); gr.addColorStop(1, "rgba(34,211,238,0)"); g.fillStyle = gr; g.fill(); }
      return;
    }
    const up = new Path2D(), dn = new Path2D(), upB = new Path2D(), dnB = new Path2D(), hollowUp = new Path2D();
    for (let i = this.i0; i <= this.i1; i++) {
      const k = V[i], x = this.xOf(i), isUp = k.c >= k.o, W = isUp ? up : dn, B = isUp ? upB : dnB, yo = y(k.o), yc = y(k.c);
      if (type === "ohlc") { W.moveTo(x, y(k.h)); W.lineTo(x, y(k.l)); W.moveTo(x - w / 2, yo); W.lineTo(x, yo); W.moveTo(x, yc); W.lineTo(x + w / 2, yc); continue; }
      W.moveTo(x, y(k.h)); W.lineTo(x, y(k.l));
      const top = Math.min(yo, yc), h = Math.max(1, Math.abs(yo - yc));
      if (type === "hollow" && isUp) hollowUp.rect(Math.round(x - w / 2) + 0.5, top, Math.round(w), h); else B.rect(x - w / 2, top, w, h);
    }
    g.lineWidth = 1; g.strokeStyle = COLORS.up; g.stroke(up); g.strokeStyle = COLORS.down; g.stroke(dn); g.fillStyle = COLORS.up; g.fill(upB); g.fillStyle = COLORS.down; g.fill(dnB);
    if (type === "hollow") { g.strokeStyle = COLORS.up; g.stroke(hollowUp); }
  }
  ann(i, step) {
    const b = this.d.bars[i], key = b.t + "|" + step + "|" + this.d.fp.ratio, c = this.annCache.get(key);
    if (c && c.v === b.v && c.n === b.trades) return c.a;
    const a = annotate(b, { step, ratio: this.d.fp.ratio, avgVol: this.avgVol[i], avgRange: this.avgRange[i] });
    this.annCache.set(key, { v: b.v, n: b.trades, a }); if (this.annCache.size > 2500) this.annCache.delete(this.annCache.keys().next().value); return a;
  }
  drawFootprint(p, y, step, text) {
    const g = this.g, d = this.d, mode = d.fp.mode, bw = this.barW, rowH = Math.max(2, (step / (p.hi - p.lo)) * (p.h - 8)), cw = Math.max(4, bw - 7);
    g.textBaseline = "middle"; g.font = SMALL;
    for (let i = this.i0; i <= this.i1; i++) {
      const b = d.bars[i]; if (!b.levels || !b.levels.size) continue; const a = this.ann(i, step), x0 = this.xOf(i) - bw / 2 + 1, cx = x0 + 5, maxD = Math.max(1, ...a.ps.map((q) => Math.abs(a.levels.get(q)[1] - a.levels.get(q)[0])));
      const isUp = b.c >= b.o, col = isUp ? COLORS.up : COLORS.down;
      g.fillStyle = col; g.fillRect(x0 + 1, y(b.h), 2, Math.max(1, y(b.l) - y(b.h))); // thin candle body on the left edge
      g.fillRect(x0, Math.min(y(b.o), y(b.c)), 4, Math.max(1, Math.abs(y(b.o) - y(b.c)))); g.globalAlpha = 0.5; g.fillRect(x0, Math.min(y(b.o), y(b.c)), 4, Math.max(1, Math.abs(y(b.o) - y(b.c)))); g.globalAlpha = 1;
      for (const q of a.ps) {
        const [s, bu] = a.levels.get(q), yy = y(q), top = yy - rowH / 2, imb = a.imb.get(q), tot = s + bu;
        if (mode === "bidask") {
          const half = cw / 2; g.fillStyle = `rgba(239,68,68,${0.06 + 0.5 * Math.min(1, s / a.max)})`; g.fillRect(cx, top + 0.5, half, rowH - 1); g.fillStyle = `rgba(34,197,94,${0.06 + 0.5 * Math.min(1, bu / a.max)})`; g.fillRect(cx + half, top + 0.5, half, rowH - 1);
          if (imb) { g.strokeStyle = imb > 0 ? "#86efac" : "#fca5a5"; g.lineWidth = 1.5; g.strokeRect(imb > 0 ? cx + half : cx, top + 1, half, rowH - 2); g.lineWidth = 1; }
          if (text) { g.fillStyle = imb < 0 ? "#fff" : "#fecaca"; g.textAlign = "right"; g.fillText(fmtV(s), cx + half - 3, yy); g.fillStyle = imb > 0 ? "#fff" : "#bbf7d0"; g.textAlign = "left"; g.fillText(fmtV(bu), cx + half + 3, yy); }
        } else if (mode === "delta") {
          const dl = bu - s, al = 0.08 + 0.6 * Math.min(1, Math.abs(dl) / maxD); g.fillStyle = dl >= 0 ? `rgba(34,197,94,${al})` : `rgba(239,68,68,${al})`; g.fillRect(cx, top + 0.5, cw, rowH - 1);
          if (imb) { g.strokeStyle = imb > 0 ? "#86efac" : "#fca5a5"; g.strokeRect(cx + 0.5, top + 1, cw - 1, rowH - 2); }
          if (text) { g.fillStyle = "#e2e8f0"; g.textAlign = "center"; g.fillText(fmtV(dl), cx + cw / 2, yy); }
        } else {
          g.fillStyle = `rgba(34,211,238,${0.06 + 0.6 * Math.min(1, tot / a.max)})`; g.fillRect(cx, top + 0.5, cw, rowH - 1);
          if (imb) { g.strokeStyle = imb > 0 ? "#86efac" : "#fca5a5"; g.strokeRect(cx + 0.5, top + 1, cw - 1, rowH - 2); }
          if (text) { g.fillStyle = "#e2e8f0"; g.textAlign = "center"; g.fillText(fmtV(tot), cx + cw / 2, yy); }
        }
        if (q === a.poc) { g.strokeStyle = COLORS.amber; g.lineWidth = 1.5; g.strokeRect(cx, top + 0.5, cw, rowH - 1); g.lineWidth = 1; }
      }
      for (const st of a.stacked) { const ya = y(st.to) - rowH / 2, yb = y(st.from) + rowH / 2; g.fillStyle = st.side > 0 ? "#86efac" : "#fca5a5"; g.fillRect(st.side > 0 ? cx + cw + 1 : x0 - 1 + 6, ya, 2, yb - ya); }
      g.textAlign = "center"; g.font = SMALL;
      const hiY = y(a.ps[a.ps.length - 1]) - rowH / 2, loY = y(a.ps[0]) + rowH / 2, mx = cx + cw / 2;
      if (bw >= 40) { // auction state at the extremes: F finished, U unfinished
        g.fillStyle = a.unfinishedHigh ? COLORS.amber : "#64748b"; g.fillText(a.unfinishedHigh ? "U" : "F", mx - 8, hiY - 6); g.fillStyle = a.unfinishedLow ? COLORS.amber : "#64748b"; g.fillText(a.unfinishedLow ? "U" : "F", mx - 8, loY + 7);
      }
      if (a.exhaustion === "high") { g.fillStyle = COLORS.pink; g.fillText("EXH", mx + 8, hiY - 6); } else if (a.exhaustion === "low") { g.fillStyle = COLORS.pink; g.fillText("EXH", mx + 8, loY + 7); }
      if (a.absorption) { g.fillStyle = COLORS.violet; g.fillText(a.absorption > 0 ? "ABS▲" : "ABS▼", mx, a.absorption > 0 ? loY + 18 : hiY - 17); }
      if (bw >= 40 && rowH >= 6) { const dl = b.delta; g.fillStyle = dl >= 0 ? COLORS.up : COLORS.down; g.fillText((dl >= 0 ? "+" : "") + fmtV(dl), mx, loY + (a.absorption > 0 ? 30 : 19)); }
    }
    g.textBaseline = "alphabetic"; g.textAlign = "left";
  }
  drawOverlays(p, y) {
    const g = this.g; let ci = 0;
    for (const o of this.d.overlays) {
      for (const [k, arr] of Object.entries(o.series)) {
        const col = o.colors && o.colors[k] || PAL[ci++ % PAL.length]; g.strokeStyle = col; g.lineWidth = /^(upper|lower)/.test(k) || o.dashed ? 1 : 1.4; g.setLineDash(/^(upper|lower)/.test(k) || /^[RS]\d/.test(k) ? [4, 3] : []);
        g.beginPath(); let pen = false, prev = NaN;
        for (let i = this.i0; i <= this.i1; i++) {
          const v = arr[i]; if (Number.isNaN(v) || v == null) { pen = false; continue; }
          const x = this.xOf(i), yy = y(v);
          if (o.stepped && pen && v !== prev) { g.moveTo(x - this.barW / 2, yy); } else if (!pen) g.moveTo(x - (o.stepped ? this.barW / 2 : 0), yy);
          g.lineTo(x + (o.stepped ? this.barW / 2 : 0), yy); pen = true; prev = v;
        }
        g.stroke(); g.setLineDash([]);
        const last = arr[this.i1]; if (last != null && !Number.isNaN(last) && o.label) { g.fillStyle = col; g.font = SMALL; g.fillText(Object.keys(o.series).length === 1 ? o.label : k.length < 8 ? k : o.label, Math.min(this.plotR + 4, this.xOf(this.i1) + 6), y(last) + 3); }
      }
    }
    g.lineWidth = 1;
  }
  drawProfiles(p, y) {
    const g = this.g, d = this.d, list = [];
    if (d.showProfile && d.sessionProfile) list.push({ prof: d.sessionProfile, x0: this.plotR + 4, w: this.profR - this.plotR - 6, dir: 1, session: true });
    for (const f of d.profiles) { const i1 = f.i1 ?? d.bars.length - 1; if (f.prof) list.push({ prof: f.prof, x0: this.xOf(f.i0) - this.barW / 2, w: Math.max(60, Math.min(160, (i1 - f.i0 + 1) * this.barW * 0.9)), dir: 1, session: false, i0: f.i0, i1 }); }
    for (const it of list) {
      const P = it.prof, rowH = Math.max(1.5, ((P.step) / (p.hi - p.lo)) * (p.h - 8) - 0.5);
      if (!it.session) { g.fillStyle = "rgba(167,139,250,.05)"; g.fillRect(it.x0, p.top, (it.i1 - it.i0 + 1) * this.barW, p.h); g.strokeStyle = "rgba(167,139,250,.5)"; g.setLineDash([3, 3]); g.strokeRect(it.x0 + 0.5, p.top + 0.5, (it.i1 - it.i0 + 1) * this.barW - 1, p.h - 1); g.setLineDash([]); }
      const xr = it.x0, vaTop = y(P.vah) - rowH / 2, vaBot = y(P.val) + rowH / 2; g.fillStyle = "rgba(34,211,238,.06)"; g.fillRect(xr, vaTop, it.session ? it.w : it.w, vaBot - vaTop);
      for (const L of P.levels) {
        const yy = y(L.p); if (yy < p.top - 4 || yy > p.top + p.h + 4) continue; const wv = (L.v / P.max) * it.w, wb = (L.buy / P.max) * it.w;
        g.fillStyle = "rgba(239,68,68,.55)"; g.fillRect(xr + wb, yy - rowH / 2, wv - wb, rowH); g.fillStyle = "rgba(34,197,94,.55)"; g.fillRect(xr, yy - rowH / 2, wb, rowH);
      }
      const line = (v, col, lab) => { if (v == null) return; const yy = Math.round(y(v)) + 0.5; g.strokeStyle = col; g.setLineDash([5, 3]); g.beginPath(); g.moveTo(it.session ? 0 : it.x0, yy); g.lineTo(it.x0 + it.w, yy); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.font = SMALL; g.textAlign = "left"; g.fillText(lab + " " + fmtP(v), it.x0 + 3, yy - 3); };
      line(P.poc, COLORS.amber, "POC"); line(P.vah, COLORS.brand, "VAH"); line(P.val, COLORS.brand, "VAL");
      g.font = SMALL; for (const v of P.hvn) { const yy = y(v); g.fillStyle = COLORS.up; g.fillText("HVN", it.x0 + it.w - 24, yy + 3); } for (const v of P.lvn) { const yy = y(v); g.fillStyle = COLORS.pink; g.fillText("LVN", it.x0 + it.w - 24, yy + 3); }
    }
  }
  drawPrints(p, y) {
    const g = this.g, d = this.d, bars = d.bars; if (!d.prints.length) return; const tfs = d.tf * 60;
    for (const pr of d.prints) {
      const t0 = bucket(pr.t, d.tf); let lo = 0, hi = bars.length - 1, idx = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].t === t0) { idx = m; break; } bars[m].t < t0 ? (lo = m + 1) : (hi = m - 1); }
      if (idx < this.i0 || idx > this.i1) continue; const fpOn = d.fp.mode !== "off" && this.barW >= 40, x = this.xOf(idx) + (fpOn ? this.barW / 2 + 6 : 0), yy = y(pr.price); if (yy < p.top || yy > p.top + p.h) continue;
      const r = Math.max(5, Math.min(fpOn ? 9 : 24, Math.sqrt(pr.size / d.bigSize) * 7)); g.fillStyle = pr.side > 0 ? "rgba(34,197,94,.35)" : "rgba(239,68,68,.35)"; g.strokeStyle = pr.side > 0 ? COLORS.up : COLORS.down;
      g.beginPath(); g.arc(x, yy, r, 0, 6.2832); g.fill(); g.stroke(); if (r > 9 && this.barW > 14) { g.fillStyle = COLORS.ink; g.font = SMALL; g.textAlign = "center"; g.fillText(fmtV(pr.size), x, yy + 3); g.textAlign = "left"; }
    }
  }
  drawMarkers(p, y) {
    const g = this.g, bars = this.d.bars; g.font = SMALL; g.textAlign = "center";
    for (const dv of this.d.divs) {
      if (dv.i < this.i0 || dv.i > this.i1) continue; const b = bars[dv.i], x = this.xOf(dv.i);
      if (dv.side < 0) { g.fillStyle = COLORS.pink; g.fillText("▼ DIV", x, y(b.h) - 9); } else { g.fillStyle = COLORS.brand; g.fillText("▲ DIV", x, y(b.l) + 17); }
    }
    for (const m of this.d.markers || []) { if (m.i < this.i0 || m.i > this.i1) continue; g.fillStyle = m.color || COLORS.amber; g.fillText(m.text, this.xOf(m.i), m.above ? y(bars[m.i].h) - 9 : y(bars[m.i].l) + 17); }
    g.textAlign = "left";
  }
  drawVol(p) {
    const g = this.g, d = this.d, b = d.bars; this.axisBox(p); const [, hi] = this.range((i) => [0, b[i].v]);
    const y = (v) => p.top + 3 + (1 - v / hi) * (p.h - 8); this.gridV(p);
    const up = new Path2D(), dn = new Path2D(), w = Math.max(1, this.barW * 0.7);
    for (let i = this.i0; i <= this.i1; i++) {
      const k = b[i], isUp = d.volMode === "delta" && k.buy != null ? k.buy - k.sell >= 0 : k.c >= k.o; (isUp ? up : dn).rect(this.xOf(i) - w / 2, y(k.v), w, p.top + p.h - 5 - y(k.v));
    }
    g.fillStyle = "rgba(34,197,94,.65)"; g.fill(up); g.fillStyle = "rgba(239,68,68,.65)"; g.fill(dn);
    g.strokeStyle = COLORS.amber; g.beginPath(); let pen = false; for (let i = this.i0; i <= this.i1; i++) { const v = this.volMA[i]; if (Number.isNaN(v)) continue; const x = this.xOf(i); pen ? g.lineTo(x, y(v)) : g.moveTo(x, y(v)); pen = true; } g.stroke();
    for (let i = this.i0; i <= this.i1; i++) { // volume shockers: >= 2x / 3x the 20-bar average
      const m = this.avgVol[i]; if (!m) continue; const r = b[i].v / m; if (r < 2) continue; g.strokeStyle = r >= 3 ? "#fb923c" : COLORS.amber; g.lineWidth = r >= 3 ? 2 : 1.2; g.strokeRect(this.xOf(i) - w / 2, y(b[i].v), w, p.top + p.h - 5 - y(b[i].v)); g.lineWidth = 1;
      if (this.barW > 8) { g.fillStyle = r >= 3 ? "#fb923c" : COLORS.amber; g.font = SMALL; g.textAlign = "center"; g.fillText("⚡", this.xOf(i), y(b[i].v) - 2); g.textAlign = "left"; }
    }
    this.yAxis(p, y, 0, hi, fmtV, 2); g.fillStyle = COLORS.text; g.font = SMALL; g.fillText("Volume (MA20 · ⚡ shocker ≥2×/3×)", 8, p.top + 13);
  }
  drawDelta(p) {
    const g = this.g, b = this.d.bars; this.axisBox(p); const [lo, hi] = this.range((i) => { const dl = (b[i].buy || 0) - (b[i].sell || 0); return [Math.min(0, dl), Math.max(0, dl)]; });
    const y = (v) => p.top + 4 + (hi - v) / (hi - lo) * (p.h - 8); this.gridV(p); const w = Math.max(1, this.barW * 0.7), y0 = y(0);
    for (let i = this.i0; i <= this.i1; i++) { const dl = (b[i].buy || 0) - (b[i].sell || 0); g.fillStyle = dl >= 0 ? "rgba(34,197,94,.75)" : "rgba(239,68,68,.75)"; g.fillRect(this.xOf(i) - w / 2, Math.min(y0, y(dl)), w, Math.max(1, Math.abs(y(dl) - y0))); }
    g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(0, Math.round(y0) + 0.5); g.lineTo(this.plotR, Math.round(y0) + 0.5); g.stroke(); this.yAxis(p, y, lo, hi, fmtV, 3); g.fillStyle = COLORS.text; g.font = SMALL; g.fillText("Bar delta (buy − sell)", 8, p.top + 13);
  }
  drawCvd(p) {
    const g = this.g, b = this.d.bars; this.axisBox(p); const [lo, hi] = this.range((i) => [b[i].cvd || 0, b[i].cvd || 0]);
    const y = (v) => p.top + 4 + (hi - v) / (hi - lo) * (p.h - 8); this.gridV(p);
    g.strokeStyle = COLORS.line; g.beginPath(); g.moveTo(0, Math.round(y(0)) + 0.5); g.lineTo(this.plotR, Math.round(y(0)) + 0.5); g.stroke();
    g.strokeStyle = COLORS.brand; g.lineWidth = 1.6; g.beginPath(); let pen = false, day = null;
    for (let i = this.i0; i <= this.i1; i++) { const x = this.xOf(i); if (b[i].day !== day) { if (day !== null) { pen = false; g.save(); g.strokeStyle = COLORS.line; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x - this.barW / 2, p.top); g.lineTo(x - this.barW / 2, p.top + p.h); g.stroke(); g.restore(); } day = b[i].day; } pen ? g.lineTo(x, y(b[i].cvd || 0)) : g.moveTo(x, y(b[i].cvd || 0)); pen = true; }
    g.stroke(); g.lineWidth = 1; this.yAxis(p, y, lo, hi, fmtV, 3); g.fillStyle = COLORS.text; g.font = SMALL; g.fillText("CVD (cumulative delta, resets each session)", 8, p.top + 13);
  }
  drawSub(p) {
    const g = this.g, s = p.sub; this.axisBox(p); const keys = Object.keys(s.series), hist = new Set(s.hist || ["hist"]);
    let [lo, hi] = s.fixed || this.range((i) => { let a = Infinity, z = -Infinity; for (const k of keys) { const v = s.series[k][i]; if (v == null || Number.isNaN(v)) continue; if (v < a) a = v; if (v > z) z = v; if (hist.has(k)) { a = Math.min(a, 0); z = Math.max(z, 0); } } return a === Infinity ? null : [a, z]; });
    const y = (v) => p.top + 4 + (hi - v) / (hi - lo) * (p.h - 8); this.gridV(p);
    for (const lv of s.levels || []) { if (lv < lo || lv > hi) continue; g.strokeStyle = "#334766"; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(0, Math.round(y(lv)) + 0.5); g.lineTo(this.plotR, Math.round(y(lv)) + 0.5); g.stroke(); g.setLineDash([]); }
    if (s.fixed && s.levels && s.levels.length === 2) { g.fillStyle = "rgba(167,139,250,.06)"; g.fillRect(0, y(s.levels[1]), this.plotR, y(s.levels[0]) - y(s.levels[1])); }
    let ci = 0; const w = Math.max(1, this.barW * 0.7);
    for (const k of keys) {
      const arr = s.series[k], col = PAL[(ci++ + (s.colorOffset || 0)) % PAL.length];
      if (hist.has(k)) { for (let i = this.i0; i <= this.i1; i++) { const v = arr[i]; if (v == null || Number.isNaN(v)) continue; g.fillStyle = v >= 0 ? "rgba(34,197,94,.65)" : "rgba(239,68,68,.65)"; g.fillRect(this.xOf(i) - w / 2, Math.min(y(0), y(v)), w, Math.max(1, Math.abs(y(v) - y(0)))); } continue; }
      g.strokeStyle = col; g.lineWidth = 1.3; g.beginPath(); let pen = false; for (let i = this.i0; i <= this.i1; i++) { const v = arr[i]; if (v == null || Number.isNaN(v)) { pen = false; continue; } pen ? g.lineTo(this.xOf(i), y(v)) : g.moveTo(this.xOf(i), y(v)); pen = true; } g.stroke(); g.lineWidth = 1;
    }
    this.yAxis(p, y, lo, hi, (v) => (Math.abs(v) >= 1000 ? fmtV(v) : (+v.toFixed(2)).toString()), 3); g.fillStyle = COLORS.text; g.font = SMALL; g.fillText(s.label, 8, p.top + 13);
  }
  drawTimeAxis(panes) {
    const g = this.g, b = this.d.bars, y = this.h - TAXIS; g.fillStyle = "#0e1627"; g.fillRect(0, y, this.w, TAXIS); g.fillStyle = COLORS.text; g.font = SMALL; g.textAlign = "center";
    const every = Math.max(1, Math.round(100 / this.barW)); let lastDay = null;
    for (let i = Math.ceil(this.i0 / every) * every; i <= this.i1; i += every) {
      const dt = ist(b[i].t); const lab = this.d.intraday ? (dt.getUTCDate() + "" !== lastDay ? `${pad2(dt.getUTCDate())} ${MON[dt.getUTCMonth()]} ` : "") + `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}` : `${pad2(dt.getUTCDate())} ${MON[dt.getUTCMonth()]}`;
      lastDay = dt.getUTCDate() + ""; g.fillText(lab, this.xOf(i), y + 14);
    }
    g.textAlign = "left";
  }
  legend(p) {
    const g = this.g, d = this.d, i = this.mouse && this.hoverIdx != null ? Math.min(Math.max(this.hoverIdx, 0), d.bars.length - 1) : d.bars.length - 1, b = d.bars[i]; if (!b) return;
    const dl = (b.buy || 0) - (b.sell || 0); g.font = FONT; g.textAlign = "left"; let x = 8; const seg = (t, c) => { g.fillStyle = c; g.fillText(t, x, p.top + 14); x += g.measureText(t).width + 8; };
    seg(d.title || "", COLORS.ink); seg(`O ${fmtP(b.o)}`, COLORS.text); seg(`H ${fmtP(b.h)}`, COLORS.text); seg(`L ${fmtP(b.l)}`, COLORS.text); seg(`C ${fmtP(b.c)}`, b.c >= b.o ? COLORS.up : COLORS.down); seg(`Vol ${fmtV(b.v)}`, COLORS.text);
    if (b.buy != null) { seg(`Δ ${dl >= 0 ? "+" : ""}${fmtV(dl)}`, dl >= 0 ? COLORS.up : COLORS.down); seg(`CVD ${fmtV(b.cvd || 0)}`, COLORS.brand); }
    if (this.mode) seg(this.mode === "avwap" ? "Click a candle to anchor VWAP" : "Drag to draw a fixed-range volume profile", COLORS.amber);
  }
  drawCrosshair(panes) {
    const m = this.mouse; if (!m || m.x > this.plotR + (this.profR - this.plotR) || m.x < 0) return; const g = this.g, i = this.idxAt(m.x); this.hoverIdx = i;
    if (i < 0 || i >= this.d.bars.length) return; const x = Math.round(this.xOf(i)) + 0.5;
    g.strokeStyle = "rgba(148,163,184,.45)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, this.h - TAXIS); g.stroke();
    const pane = panes.find((p) => m.y >= p.top && m.y < p.top + p.h); if (pane) { g.beginPath(); g.moveTo(0, m.y + 0.5); g.lineTo(this.w - AXIS, m.y + 0.5); g.stroke(); }
    g.setLineDash([]);
    if (pane && pane.kind === "price" && pane.y) { const pr = pane.lo + (1 - (m.y - pane.top - 4) / (pane.h - 8)) * (pane.hi - pane.lo); g.fillStyle = "#334766"; g.fillRect(this.w - AXIS, m.y - 8, AXIS, 16); g.fillStyle = COLORS.ink; g.font = FONT; g.fillText(fmtP(pr), this.w - AXIS + 6, m.y + 4); }
    const b = this.d.bars[i], dt = ist(b.t), lab = this.d.intraday ? `${pad2(dt.getUTCDate())} ${MON[dt.getUTCMonth()]} ${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}` : `${pad2(dt.getUTCDate())} ${MON[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
    const wd = g.measureText(lab).width + 12; g.fillStyle = "#334766"; g.fillRect(Math.min(Math.max(0, x - wd / 2), this.w - AXIS - wd), this.h - TAXIS, wd, TAXIS); g.fillStyle = COLORS.ink; g.font = SMALL; g.fillText(lab, Math.min(Math.max(6, x - wd / 2 + 6), this.w - AXIS - wd + 6), this.h - 7);
    if (this.dragRange) { const a = Math.min(this.dragRange.i0, this.dragRange.i1), z = Math.max(this.dragRange.i0, this.dragRange.i1); g.fillStyle = "rgba(167,139,250,.15)"; g.fillRect(this.xOf(a) - this.barW / 2, 0, (z - a + 1) * this.barW, this.h - TAXIS); }
  }

  // ---------------------------------------------------------------------------------------------- input
  bind() {
    const cv = this.cv, pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const divider = (y) => { const ps = this.layout.panes; for (let k = 0; k < ps.length - 1; k++) if (Math.abs(y - (ps[k].top + ps[k].h)) <= 4) return k; return -1; };
    cv.addEventListener("pointerdown", (e) => {
      const m = pos(e); cv.setPointerCapture(e.pointerId); this.mouse = m; const dv = divider(m.y);
      if (dv >= 0) { this.drag = { type: "div", k: dv, y: m.y, w: this.layout.panes.map((p) => p.w), h: this.layout.panes.map((p) => p.h) }; return; }
      if (this.mode === "avwap") { const i = this.idxAt(m.x); if (i >= 0 && i < this.d.bars.length) this.emit("anchor", i); return; }
      if (this.mode === "frvp") { const i = Math.min(Math.max(this.idxAt(m.x), 0), this.d.bars.length - 1); this.dragRange = { i0: i, i1: i }; this.drag = { type: "range" }; return; }
      this.drag = { type: "pan", x: m.x, end: this.endIdx }; cv.style.cursor = "grabbing";
    });
    cv.addEventListener("pointermove", (e) => {
      const m = pos(e); this.mouse = m;
      if (!this.drag) { cv.style.cursor = divider(m.y) >= 0 ? "row-resize" : this.mode ? "crosshair" : "default"; this.emit("hover", this.idxAt(m.x)); }
      else if (this.drag.type === "pan") { this.follow = false; this.endIdx = this.drag.end - (m.x - this.drag.x) / this.barW; if (this.endIdx >= this.d.bars.length + 2.5) this.follow = true; }
      else if (this.drag.type === "range") this.dragRange.i1 = Math.min(Math.max(this.idxAt(m.x), 0), this.d.bars.length - 1);
      else if (this.drag.type === "div") { // move the divider: pane k grows, pane k+1 shrinks, everything else keeps its size
        const dy = m.y - this.drag.y, k = this.drag.k, ps = this.layout.panes, hs = this.drag.h, ws = this.drag.w, pair = hs[k] + hs[k + 1];
        const hk = Math.min(pair - MINH, Math.max(MINH, hs[k] + dy)), perPx = ws.reduce((a, b) => a + b, 0) / hs.reduce((a, b) => a + b, 0);
        this.weights[ps[k].id] = hk * perPx; this.weights[ps[k + 1].id] = (pair - hk) * perPx;
      }
      this.requestDraw();
    });
    const up = (e) => {
      if (this.drag && this.drag.type === "range" && this.dragRange) { const r = this.dragRange; this.dragRange = null; if (Math.abs(r.i1 - r.i0) >= 2) this.emit("range", Math.min(r.i0, r.i1), Math.max(r.i0, r.i1)); }
      this.drag = null; cv.style.cursor = this.mode ? "crosshair" : "default"; try { cv.releasePointerCapture(e.pointerId); } catch {} this.requestDraw();
    };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => { if (!this.drag) { this.mouse = null; this.requestDraw(); } });
    cv.addEventListener("wheel", (e) => {
      e.preventDefault(); const m = pos(e);
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.follow = false; this.endIdx += e.deltaX / this.barW; }
      else { const i = (m.x - this.plotL) / this.barW + this.first, f = Math.exp(-e.deltaY * 0.0015), nb = Math.min(180, Math.max(2.5, this.barW * f)); this.barW = nb; const vis = this.plotW / nb; this.first = i - (m.x - this.plotL) / nb; this.endIdx = this.first + vis; if (this.endIdx < this.d.bars.length + 2.5) this.follow = false; }
      this.requestDraw();
    }, { passive: false });
    cv.addEventListener("dblclick", () => this.scrollToEnd());
  }
}
