// Market Lab feeds. Three layers:
//   MockFeed      simulated tick replay (deterministic), runs when no live feed is available or the market is closed
//   WSFeed        WebSocket client with heartbeat watchdog and exponential back-off + jitter
//   ResilientFeed uses the live feed when it is up, falls back to MockFeed when it is down, switches back on reconnect
// Live message format (JSON, one tick or an array of ticks):
//   {"sym":"NIFTY-FUT","t":1765432100.4,"ltp":24512.5,"vol":1234567,"bids":[[24512.45,300,4],...],"asks":[[24512.5,150,3],...]}
// "vol" is the cumulative day volume (or send "ltq" instead). Prices are in rupees. bids/asks are optional (5 or 10 levels).
import { FlowBook, DomTracker } from "./orderflow.js";
import { UNIVERSE, SymGen, run, weekdayStart, genDaily, niceStep } from "./mockgen.js";

const WARM_MIN = 75; // simulated minutes of history before the replay starts

export class MockFeed {
  constructor({ speed = 10, seed = 1, now = Date.now() } = {}) {
    this.speed = speed; this.seed = seed; this.nowMs = now; this.active = UNIVERSE[0][0]; this.listeners = new Set(); this.timer = null; this.running = false;
    this.build();
  }
  build() {
    this.sessionStart = weekdayStart(this.nowMs); this.simT = this.sessionStart + WARM_MIN * 60; this.finished = false;
    this.s = new Map(); this.queue = [];
    for (const [sym, sector, price, liq] of UNIVERSE) {
      const daily = genDaily(sym, price, 300, this.seed, this.sessionStart);
      const last = daily[daily.length - 1].c, gen = new SymGen(sym, last, liq, this.seed);
      gen.sessionStart = this.sessionStart; gen.base = sym === this.active ? 2 : 0.5;
      const book = new FlowBook(sym, liq * 12), dom = new DomTracker();
      book.onTrade = (p, size, side) => dom.trade(p, size, side);
      this.s.set(sym, { sym, sector, price: last, step: niceStep(last), liq, gen, book, dom, daily, warm: false });
      this.queue.push(sym);
    }
    this.warm(this.active);
  }
  warm(sym) {
    const e = this.s.get(sym); if (!e || e.warm) return; e.warm = true;
    e.gen.base = sym === this.active ? 2 : 0.5;
    run(e.gen, this.sessionStart, WARM_MIN * 60, (k) => e.book.onTick(k));
    const b = e.gen.book(); e.dom.update(b.bids, b.asks);
  }
  warmBackground() { // one symbol per idle slice so the page never blocks
    const sym = this.queue.shift(); if (!sym) return false; this.warm(sym); return this.queue.length > 0;
  }
  symbols() { return [...this.s.keys()]; }
  meta(sym) { const e = this.s.get(sym); return e && { sym, sector: e.sector, step: e.step, price: e.price, liq: e.liq }; }
  engine(sym) { const e = this.s.get(sym); if (e && !e.warm) this.warm(sym); return e && e.book; }
  dom(sym) { const e = this.s.get(sym); return e && e.dom; }
  daily(sym) { const e = this.s.get(sym); return e ? e.daily : []; }
  setActive(sym) { if (!this.s.has(sym)) return; this.active = sym; this.warm(sym); this.s.get(sym).gen.base = 2; }
  onUpdate(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  status() { return { mode: "mock", running: this.running, finished: this.finished, speed: this.speed, simT: this.simT }; }
  setSpeed(x) { this.speed = x; }
  start() {
    if (this.timer) return; this.running = true; let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now(), dtReal = Math.min(0.25, (now - last) / 1000); last = now;
      if (this.warmBackground() === false && this.queue.length === 0) { /* all warm */ }
      this.advance(dtReal * this.speed);
    }, 33);
  }
  advance(dt) {
    if (this.finished) return; const a = this.simT, b = Math.min(a + dt, this.sessionStart + 375 * 60);
    for (const e of this.s.values()) {
      if (!e.warm) continue; const act = e.sym === this.active;
      run(e.gen, a, b - a, (k) => { e.book.onTick(k); if (act) e.dom.update(k.bids, k.asks); });
    }
    this.simT = b; if (b >= this.sessionStart + 375 * 60) { this.finished = true; this.running = false; }
    for (const f of this.listeners) f();
  }
  pause() { clearInterval(this.timer); this.timer = null; this.running = false; }
  restart() { this.pause(); this.seed++; this.build(); this.start(); }
  stop() { this.pause(); this.listeners.clear(); }
}

export class WSFeed {
  constructor(url, { onTick, onStatus, heartbeatMs = 15000, maxBackoffMs = 30000, WS = globalThis.WebSocket } = {}) {
    Object.assign(this, { url, onTick, onStatus, heartbeatMs, maxBackoffMs, WS, attempts: 0, state: "idle", ws: null, wd: null, retry: null, closed: false, got: 0 });
  }
  set(state, extra = {}) { this.state = state; this.onStatus && this.onStatus({ state, attempts: this.attempts, ...extra }); }
  connect() {
    if (this.closed) return; this.set(this.attempts ? "reconnecting" : "connecting");
    let ws; try { ws = new this.WS(this.url); } catch (e) { return this.failed(e); }
    this.ws = ws;
    ws.onopen = () => { this.attempts = 0; this.got = 0; this.arm(); this.set("open"); };
    ws.onmessage = (m) => { this.arm(); this.handle(m.data); };
    ws.onerror = () => {};
    ws.onclose = () => this.failed();
  }
  arm() { clearTimeout(this.wd); this.wd = setTimeout(() => { try { this.ws.close(); } catch {} this.failed(new Error("no data (watchdog)")); }, this.heartbeatMs); }
  failed(err) {
    clearTimeout(this.wd); if (this.closed || this.retry) return;
    this.attempts++; const delay = Math.min(1000 * 2 ** (this.attempts - 1), this.maxBackoffMs) * (0.75 + Math.random() * 0.5);
    this.set("down", { retryInMs: Math.round(delay), error: err && err.message });
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, delay);
  }
  handle(data) {
    let j; try { j = JSON.parse(data); } catch { return; }
    for (const k of Array.isArray(j) ? j : [j]) {
      if (!k || k.type === "ping" || typeof k.sym !== "string" || !Number.isFinite(k.ltp) || !(k.ltp > 0) || !Number.isFinite(k.t)) continue;
      this.got++; if (this.got === 1) this.set("live");
      this.onTick && this.onTick(k);
    }
  }
  close() { this.closed = true; clearTimeout(this.wd); clearTimeout(this.retry); try { this.ws && this.ws.close(); } catch {} this.set("closed"); }
}

export class ResilientFeed {
  constructor({ url = null, mock = new MockFeed(), fallbackAfter = 2, WS } = {}) {
    this.mock = mock; this.url = url; this.fallbackAfter = fallbackAfter; this.mode = "mock"; this.ws = null; this.books = new Map(); this.doms = new Map();
    this.listeners = new Set(); this.statusCbs = new Set(); this.wsInfo = { state: "idle", attempts: 0 }; this.WS = WS; this.liveSyms = new Set();
    this.mock.onUpdate(() => this.mode !== "live" && this.emit());
  }
  emit() { for (const f of this.listeners) f(); }
  onUpdate(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onStatus(fn) { this.statusCbs.add(fn); fn(this.status()); return () => this.statusCbs.delete(fn); }
  notify() { const s = this.status(); for (const f of this.statusCbs) f(s); }
  status() { return { mode: this.mode, ws: this.wsInfo, mock: this.mock.status(), url: this.url }; }
  start() {
    if (this.url) {
      this.ws = new WSFeed(this.url, { WS: this.WS, onTick: (k) => this.live(k), onStatus: (i) => this.wsStatus(i) }); this.ws.connect();
      this.mode = "connecting";
    }
    if (this.mode !== "live") this.mock.start();
    this.notify();
  }
  wsStatus(i) {
    this.wsInfo = i;
    if (i.state === "live") { if (this.mode !== "live") { this.mode = "live"; this.mock.pause(); } }
    else if (i.state === "down" || i.state === "closed") {
      if (this.mode === "live" || i.attempts >= this.fallbackAfter || i.state === "closed") { if (this.mode !== "fallback") { this.mode = "fallback"; this.mock.start(); } }
    }
    this.notify();
  }
  live(k) {
    let b = this.books.get(k.sym);
    if (!b) { b = new FlowBook(k.sym, 5000); const d = new DomTracker(); b.onTrade = (p, size, side) => d.trade(p, size, side); this.books.set(k.sym, b); this.doms.set(k.sym, d); }
    b.onTick(k); if (k.bids && k.asks && this.active === k.sym) this.doms.get(k.sym).update(k.bids, k.asks);
    this.liveSyms.add(k.sym); this.emit();
  }
  get active() { return this.mock.active; }
  setActive(sym) { this.mock.setActive(sym); }
  symbols() { return this.mode === "live" && this.liveSyms.size ? [...this.liveSyms] : this.mock.symbols(); }
  meta(sym) {
    const m = this.mock.meta(sym); if (m) return m;
    const b = this.books.get(sym); return b && { sym, sector: "", step: niceStep(b.lastPrice || 100), price: b.lastPrice || 0, liq: 100 };
  }
  engine(sym) { return this.mode === "live" && this.books.has(sym) ? this.books.get(sym) : this.mock.engine(sym); }
  dom(sym) { return this.mode === "live" && this.doms.has(sym) ? this.doms.get(sym) : this.mock.dom(sym); }
  daily(sym) { return this.mock.daily(sym); } // END-OF-DAY HISTORY IS SIMULATED until a real EOD source is connected
  isSimulated() { return this.mode !== "live"; }
  stop() { this.ws && this.ws.close(); this.mock.stop(); }
}
