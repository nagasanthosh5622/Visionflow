import test from "node:test";
import assert from "node:assert/strict";
import { MockFeed, WSFeed, ResilientFeed } from "../public/js/ml/feed.js";
import * as OF from "../public/js/ml/orderflow.js";

const NOW = Date.parse("2026-12-11T10:00:00+05:30");
test("mock market is deterministic and produces both sides, depth, blocks and big prints", () => {
  const a = new MockFeed({ seed: 3, now: NOW }), b = new MockFeed({ seed: 3, now: NOW });
  const ea = a.engine("NIFTY-FUT"), eb = b.engine("NIFTY-FUT");
  assert.equal(ea.buy, eb.buy); assert.equal(ea.sell, eb.sell); assert.equal(ea.n, eb.n);
  assert.ok(ea.n > 5000, "history ticks: " + ea.n);
  assert.ok(ea.buy > 0 && ea.sell > 0 && Math.abs(ea.buy - ea.sell) < 0.6 * (ea.buy + ea.sell), "both sides traded");
  assert.ok(ea.depth.bids.length === 10 && ea.depth.asks.length === 10);
  assert.ok(ea.depth.bids[0][0] < ea.depth.asks[0][0], "book is not crossed");
  assert.ok(ea.prints.length > 0, "block prints are detected");
  const bars = ea.bars(1, 100); assert.ok(bars.length >= 70);
  assert.ok(bars.every((x) => x.h >= x.l && x.h >= Math.max(x.o, x.c) && x.l <= Math.min(x.o, x.c)), "bars are valid OHLC");
  const day = a.daily("NIFTY-FUT"); assert.equal(day.length, 300); assert.ok(day.every((d) => d.h >= d.l && d.delivery >= 30));
});
test("streaming advances the session, feeds the DOM tracker and finishes at 15:30", () => {
  const f = new MockFeed({ seed: 4, now: NOW }); const e = f.engine("NIFTY-FUT"), n0 = e.n;
  f.advance(120); assert.ok(e.n > n0);
  assert.ok([...f.dom("NIFTY-FUT").bids.values()].some((l) => l.delta !== 0), "DOM sees additions and cancellations");
  f.advance(1e6); assert.equal(f.finished, true);
  const last = e.bars(1, 5).at(-1); assert.ok(last.t < f.sessionStart + 375 * 60 + 60);
});
test("an absorbing iceberg shows up as a refilling DOM level", () => {
  const f = new MockFeed({ seed: 5, now: NOW }); f.engine("NIFTY-FUT"); let seen = false;
  for (let i = 0; i < 600 && !seen; i++) { f.advance(20); const d = f.dom("NIFTY-FUT"); seen = [...d.bids.values(), ...d.asks.values()].some((l) => l.iceberg); }
  assert.ok(seen, "iceberg cue appeared within the replay");
});

class FakeWS { // scriptable WebSocket
  static all = [];
  constructor(url) { this.url = url; FakeWS.all.push(this); }
  open() { this.onopen && this.onopen(); } send_(o) { this.onmessage && this.onmessage({ data: JSON.stringify(o) }); } drop() { this.onclose && this.onclose(); }
  close() { this.onclose && this.onclose(); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
test("WSFeed: reconnects with backoff, drops bad ticks, watchdog restarts a silent socket", async () => {
  FakeWS.all = []; const ticks = [], st = [];
  const w = new WSFeed("ws://x", { WS: FakeWS, onTick: (k) => ticks.push(k), onStatus: (s) => st.push(s.state), heartbeatMs: 120, maxBackoffMs: 40 });
  w.connect(); const s1 = FakeWS.all[0]; s1.open();
  s1.send_({ sym: "A", t: 1, ltp: 10 }); s1.send_({ sym: "A", t: 2, ltp: -1 }); s1.send_({ sym: "A", t: 3 }); s1.onmessage({ data: "garbage" }); s1.send_([{ sym: "B", t: 4, ltp: 5 }, { type: "ping" }]);
  assert.deepEqual(ticks.map((k) => k.sym), ["A", "B"]); assert.ok(st.includes("live"));
  s1.drop(); await wait(80); assert.equal(FakeWS.all.length, 2, "reconnected after a drop");
  const s2 = FakeWS.all[1]; s2.open(); await wait(200); // silent: watchdog should close and reconnect
  assert.ok(FakeWS.all.length >= 3, "watchdog forced a reconnect"); w.close();
});
test("ResilientFeed: mock -> live -> fallback -> live, with the right engine each time", async () => {
  FakeWS.all = [];
  const mock = new MockFeed({ seed: 6, now: NOW }), f = new ResilientFeed({ url: "ws://x", mock, fallbackAfter: 1, WS: FakeWS });
  const modes = []; f.onStatus((s) => modes.push(s.mode)); f.start();
  assert.equal(f.mode, "connecting"); assert.ok(f.isSimulated());
  const sock = FakeWS.all[0]; sock.open();
  const live = (t, p, v) => sock.send_({ sym: "NIFTY-FUT", t, ltp: p, vol: v, bids: [[p - 0.05, 100, 1]], asks: [[p, 100, 1]] });
  live(1765432100, 24500, 1000); live(1765432101, 24500, 1060);
  assert.equal(f.mode, "live"); assert.equal(f.isSimulated(), false); assert.equal(mock.running, false, "mock paused while live");
  assert.equal(f.engine("NIFTY-FUT").buy, 60, "live engine classified the trade at the ask as a buy"); assert.notEqual(f.engine("NIFTY-FUT"), mock.engine("NIFTY-FUT"));
  sock.drop(); assert.equal(f.mode, "fallback"); assert.equal(mock.running, true); assert.equal(f.engine("NIFTY-FUT"), mock.engine("NIFTY-FUT"));
  await wait(1300); const s2 = FakeWS.all[1]; assert.ok(s2, "retry happened"); s2.open(); s2.send_({ sym: "NIFTY-FUT", t: 1765432200, ltp: 24510, vol: 2000 });
  assert.equal(f.mode, "live"); f.stop(); assert.ok(modes.includes("fallback") && modes.includes("live"));
});
