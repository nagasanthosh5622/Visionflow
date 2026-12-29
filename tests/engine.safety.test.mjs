import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path";
import { sign, verify, signedHeaders, signalId } from "../engine/security/sign.js";
import { MemoryStore, FirestoreStore } from "../engine/security/store.js";
import { checkRisk } from "../engine/risk/guard.js";
import { newAccount, queueOrder, applyCandle, equityOf, unrealised, flattenAll } from "../engine/paper/broker.js";
import { Executor } from "../engine/executor.js";
import { handleWebhook, buildPayload, validateSignal } from "../engine/webhook.js";
import { withRetry } from "../engine/retry.js";
import { makeLogger } from "../engine/log.js";
import { tick } from "../engine/service.js";
import { makeSettings } from "../engine/config/settings.js"; import { MARKETS } from "../engine/config/markets.js";
import { signalKey, evaluate, buildTF } from "../engine/core/index.js";
const SECRET = "test-secret-0123456789abcdef", S = makeSettings(), M = MARKETS, T0 = 1700000000;
const mkSignal = (o = {}) => { const barCloseT = o.barCloseT ?? T0, side = o.side ?? "long", market = o.market ?? "NIFTY", d = side === "long" ? 1 : -1, entry = 21000, sd = 100;
  return { market, side, barCloseT, key: signalKey(market, 240, barCloseT, side), entry, stop: entry - d * sd, target: entry + d * 2 * sd, atr: sd / 1.4, stopDistance: sd, rr: 2, qty: 75, lots: 1, riskAmount: 7500, score: 80, reasons: ["r"], ...o.over }; };
const cndl = (t, o, h, l, c, dur = 14400) => ({ t, closeT: t + dur, o, h, l, c, complete: true });
const mkExec = (settings = S, store = new MemoryStore()) => ({ store, ex: new Executor({ store, settings, markets: M }) });

test("HMAC: valid signature verifies; tampering, wrong secret, stale, future, missing and malformed all reject", () => {
  const body = JSON.stringify({ a: 1 }), now = T0, h = signedHeaders(SECRET, body, now);
  assert.equal(verify(SECRET, h, body, now).ok, true);
  assert.equal(verify(SECRET, h, body + " ", now).code, "BAD_SIGNATURE"); assert.equal(verify("another-secret-0123456789", h, body, now).code, "BAD_SIGNATURE");
  assert.equal(verify(SECRET, h, body, now + 301).code, "STALE"); assert.equal(verify(SECRET, h, body, now - 301).code, "STALE"); assert.equal(verify(SECRET, h, body, now + 299).ok, true);
  assert.equal(verify(SECRET, {}, body, now).code, "MISSING_HEADERS"); assert.equal(verify(SECRET, { ...h, "x-engine-timestamp": "abc" }, body, now).code, "BAD_TIMESTAMP");
  assert.equal(verify(SECRET, { ...h, "x-engine-signature": "v1=00" }, body, now).code, "BAD_SIGNATURE"); assert.equal(verify("", h, body, now).code, "NO_SECRET"); assert.equal(verify("short", h, body, now).code, "NO_SECRET");
  assert.equal(verify(SECRET, { "X-Engine-Timestamp": h["x-engine-timestamp"], "X-Engine-Signature": h["x-engine-signature"] }, body, now).ok, true, "header names are case-insensitive");
  const replayChangedTs = { ...h, "x-engine-timestamp": String(now + 10) }; assert.equal(verify(SECRET, replayChangedTs, body, now + 10).code, "BAD_SIGNATURE");
  assert.throws(() => sign("", 1, "x"), /ENGINE_HMAC_SECRET/);
});
test("signal ids are stable and unique per market, candle, side", () => {
  assert.equal(signalId(mkSignal().key), signalId(mkSignal().key)); assert.notEqual(signalId(mkSignal().key), signalId(mkSignal({ side: "short" }).key)); assert.notEqual(signalId(mkSignal().key), signalId(mkSignal({ barCloseT: T0 + 14400 }).key)); assert.notEqual(signalId(mkSignal().key), signalId(mkSignal({ market: "BANKNIFTY" }).key)); assert.equal(signalId("x").length, 32);
});
test("store.createIfAbsent lets exactly one of many concurrent callers win", async () => {
  const st = new MemoryStore(), r = await Promise.all(Array.from({ length: 25 }, (_, i) => st.createIfAbsent("signals", "same", { i }))); assert.equal(r.filter(Boolean).length, 1);
  const n = await Promise.all(Array.from({ length: 20 }, () => st.transact("c", "ctr", async (cur) => ({ next: { n: (cur?.n ?? 0) + 1 }, out: 1 })))); assert.equal((await st.get("c", "ctr")).n, 20);
});
test("FirestoreStore maps to create/transaction semantics and strips undefined", async () => {
  const docs = new Map(), mkRef = (p) => ({ create: async (d) => { if (docs.has(p)) { const e = new Error("ALREADY_EXISTS: already exists"); e.code = 6; throw e; } docs.set(p, d); }, get: async () => ({ exists: docs.has(p), data: () => docs.get(p) }), set: async (d) => docs.set(p, d), update: async (d) => docs.set(p, { ...docs.get(p), ...d }) });
  const db = { doc: mkRef, runTransaction: async (f) => f({ get: async (r) => r.get(), set: (r, d) => r.set(d) }) }; const st = new FirestoreStore(db, "uid1");
  assert.equal(await st.createIfAbsent("signals", "a", { x: 1, y: undefined }), true); assert.equal(await st.createIfAbsent("signals", "a", { x: 2 }), false); assert.deepEqual(docs.get("users/uid1/engine_signals/a"), { x: 1 });
  assert.equal(await st.transact("account", "main", async (c) => ({ next: { n: (c?.n ?? 0) + 1, bad: NaN }, out: "ok" })), "ok"); assert.deepEqual(docs.get("users/uid1/engine_account/main"), { n: 1, bad: null }); assert.throws(() => new FirestoreStore(db, ""), /OWNER_UID/);
});
test("risk guard: kill switch, daily loss, max open, duplicates, and fail-closed on bad state", () => {
  const acct = (o = {}) => ({ equity: 1000000, dayStartEquity: 1000000, openCount: 0, hasPositionOrOrder: () => false, ...o }), chk = (o = {}) => checkRisk({ settings: S, killSwitch: false, market: "NIFTY", account: acct(), ...o });
  assert.equal(chk().ok, true); assert.equal(chk({ killSwitch: true }).code, "KILL_SWITCH"); assert.equal(chk({ settings: makeSettings({ killSwitch: true }) }).code, "KILL_SWITCH"); assert.equal(chk({ killSwitch: "unreadable" }).code, "STATE_UNAVAILABLE");
  assert.equal(chk({ account: acct({ equity: 970000 }) }).code, "DAILY_LOSS"); assert.equal(chk({ account: acct({ equity: 970001 }) }).ok, true);
  assert.equal(chk({ account: acct({ openCount: 2 }) }).code, "MAX_OPEN"); assert.equal(chk({ account: acct({ hasPositionOrOrder: (m) => m === "NIFTY" }) }).code, "ALREADY_OPEN");
  for (const bad of [null, acct({ equity: NaN }), acct({ dayStartEquity: 0 }), acct({ openCount: undefined })]) assert.equal(chk({ account: bad }).code, "STATE_UNAVAILABLE"); assert.equal(chk({ killSwitch: undefined, account: acct() }).ok, true);
});
test("paper broker: next-open fill with slippage, 2R target, fees and R", () => {
  const a = newAccount(1000000, T0), s = makeSettings({ slippageAtr: 0, fees: { perOrder: 20, taxPct: 0 } }); queueOrder(a, { id: "i1", signal: mkSignal(), market: "NIFTY" });
  let ev = applyCandle(a, "NIFTY", cndl(T0 + 3600, 21010, 21050, 20990, 21040), s, M.NIFTY); assert.equal(ev[0].type, "entry"); assert.equal(a.positions.NIFTY.entry, 21010); assert.equal(a.positions.NIFTY.stop, 20910); assert.equal(a.positions.NIFTY.target, 21210);
  ev = applyCandle(a, "NIFTY", cndl(T0 + 18000, 21040, 21230, 21000, 21200), s, M.NIFTY); const x = ev[0]; assert.equal(x.reason, "target"); assert.equal(x.exit, 21210); assert.equal(x.gross, 200 * 75); assert.equal(x.fees, 40); assert.equal(x.net, 15000 - 40); near(x.R, (15000 - 40) / (100 * 75)); assert.equal(a.realised, 14960); assert.equal(Object.keys(a.positions).length, 0);
});
function near(a, b, e = 1e-9) { assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`); }
test("paper broker: stop wins when a candle touches both, gaps fill at the open, slippage and taxes apply", () => {
  const s0 = makeSettings({ slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 } }), open = () => { const a = newAccount(1e6, T0); queueOrder(a, { id: "i", signal: mkSignal(), market: "NIFTY" }); applyCandle(a, "NIFTY", cndl(T0 + 100, 21000, 21010, 20995, 21000), s0, M.NIFTY); return a; };
  let a = open(); let e = applyCandle(a, "NIFTY", cndl(T0 + 20000, 21000, 21300, 20850, 21000), s0, M.NIFTY)[0]; assert.equal(e.reason, "stop"); assert.equal(e.exit, 20900);
  a = open(); e = applyCandle(a, "NIFTY", cndl(T0 + 20000, 20700, 20800, 20600, 20750), s0, M.NIFTY)[0]; assert.equal(e.reason, "stop_gap"); assert.equal(e.exit, 20700); assert.ok(e.R < -2);
  a = open(); e = applyCandle(a, "NIFTY", cndl(T0 + 20000, 21400, 21450, 21380, 21420), s0, M.NIFTY)[0]; assert.equal(e.reason, "target_gap"); assert.equal(e.exit, 21400);
  const sl = makeSettings({ slippageAtr: 0.1, fees: { perOrder: 20, taxPct: 0.01 } }); a = newAccount(1e6, T0); queueOrder(a, { id: "i", signal: mkSignal(), market: "NIFTY" }); applyCandle(a, "NIFTY", cndl(T0 + 100, 21000, 21010, 20995, 21000), sl, M.NIFTY); near(a.positions.NIFTY.entry, 21000 + 0.1 * (100 / 1.4));
  const sh = open(); const sa = newAccount(1e6, T0); queueOrder(sa, { id: "s", signal: mkSignal({ side: "short" }), market: "NIFTY" }); applyCandle(sa, "NIFTY", cndl(T0 + 100, 21000, 21005, 20990, 21000), s0, M.NIFTY); e = applyCandle(sa, "NIFTY", cndl(T0 + 20000, 21000, 21150, 20990, 21100), s0, M.NIFTY)[0]; assert.equal(e.reason, "stop"); assert.equal(e.exit, 21100); assert.ok(e.net < 0);
});
test("paper broker: marks, unrealised P&L, candle replay is ignored, kill flatten exits at next open", () => {
  const s0 = makeSettings({ slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 } }), a = newAccount(1e6, T0); queueOrder(a, { id: "i", signal: mkSignal(), market: "NIFTY" });
  const c1 = cndl(T0 + 100, 21000, 21040, 20990, 21030); assert.equal(applyCandle(a, "NIFTY", c1, s0, M.NIFTY).length, 1); assert.equal(applyCandle(a, "NIFTY", c1, s0, M.NIFTY).length, 0, "same candle twice does nothing");
  near(unrealised(a, M), 30 * 75); near(equityOf(a, M), 1e6 + 2250); flattenAll(a); const e = applyCandle(a, "NIFTY", cndl(T0 + 20000, 21050, 21060, 21040, 21055), s0, M.NIFTY)[0]; assert.equal(e.reason, "kill_switch"); assert.equal(e.exit, 21050);
});
test("executor: concurrent and repeated delivery of one signal creates exactly one order", async () => {
  const { ex, store } = mkExec(), sig = mkSignal(); const r = await Promise.all(Array.from({ length: 12 }, () => ex.handleSignal(sig, { now: T0 })));
  assert.equal(r.filter((x) => x.status === "accepted").length, 1); assert.equal(r.filter((x) => x.status === "duplicate").length, 11); assert.equal(Object.keys((await store.get("account", "main")).pending).length, 1);
  assert.equal((await ex.handleSignal(sig, { now: T0 + 5 })).status, "duplicate");
});
test("executor: risk rules, kill switch (store and env), paper-only mode and unknown markets", async () => {
  let { ex, store } = mkExec(); assert.equal((await ex.handleSignal(mkSignal(), { now: T0 })).status, "accepted"); assert.equal((await ex.handleSignal(mkSignal({ barCloseT: T0 + 14400 }), { now: T0 })).code, "ALREADY_OPEN");
  assert.equal((await ex.handleSignal(mkSignal({ market: "BANKNIFTY" }), { now: T0 })).status, "accepted"); const one = mkExec(makeSettings({ maxOpenPositions: 1 })); await one.ex.handleSignal(mkSignal(), { now: T0 }); assert.equal((await one.ex.handleSignal(mkSignal({ market: "BANKNIFTY" }), { now: T0 })).code, "MAX_OPEN");
  const k = mkExec(); await k.ex.setKill(true, { by: "me", now: T0 }); const r = await k.ex.handleSignal(mkSignal(), { now: T0 }); assert.equal(r.code, "KILL_SWITCH"); assert.equal(Object.keys((await k.store.get("account", "main")).pending).length, 0); await k.ex.setKill(false); assert.equal((await k.ex.handleSignal(mkSignal({ barCloseT: T0 + 99999 }), { now: T0 })).status, "accepted");
  assert.equal((await new Executor({ store: new MemoryStore(), settings: S, markets: M, envKill: true }).handleSignal(mkSignal(), { now: T0 })).code, "KILL_SWITCH");
  const bad = mkExec(); bad.store.get = async () => { throw new Error("down"); }; assert.equal((await bad.ex.handleSignal(mkSignal(), { now: T0 })).code, "STATE_UNAVAILABLE");
  assert.equal((await mkExec().ex.handleSignal(mkSignal(), { mode: "live" })).code, "PAPER_ONLY"); assert.equal((await mkExec().ex.handleSignal(mkSignal({ market: "FOO" }), {})).code, "UNKNOWN_MARKET");
});
test("executor: daily loss limit halts new entries and resets the next IST day", async () => {
  const s = makeSettings({ slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 }, maxDailyLossPct: 1 }), { ex, store } = mkExec(s); assert.equal((await ex.handleSignal(mkSignal(), { now: T0 })).status, "accepted");
  await ex.onCandle("NIFTY", cndl(T0 + 100, 21000, 21010, 20995, 21000)); const ev = await ex.onCandle("NIFTY", cndl(T0 + 7200, 20990, 20995, 20800, 20850)); assert.equal(ev[0].reason, "stop"); assert.ok(ev[0].net <= -7500);
  assert.equal((await ex.handleSignal(mkSignal({ market: "BANKNIFTY" }), { now: T0 + 7300 })).status, "accepted", "-0.75% is inside a 1% limit");
  await ex.onCandle("BANKNIFTY", cndl(T0 + 7400, 21000, 21010, 20995, 21000)); await ex.onCandle("BANKNIFTY", cndl(T0 + 9000, 20990, 20995, 20800, 20850)); assert.equal((await ex.handleSignal(mkSignal({ barCloseT: T0 + 9100 }), { now: T0 + 9100 })).code, "DAILY_LOSS");
  assert.equal((await ex.handleSignal(mkSignal({ barCloseT: T0 + 86400 + 100 }), { now: T0 + 86400 + 100 })).status, "accepted", "next IST day");
  assert.ok((await store.list("journal", { limit: 50 })).some((j) => j.type === "exit" && j.net < 0));
});
test("kill switch with flatten cancels pending orders and exits positions", async () => {
  const s = makeSettings({ slippageAtr: 0, fees: { perOrder: 0, taxPct: 0 } }), { ex, store } = mkExec(s); await ex.handleSignal(mkSignal(), { now: T0 }); await ex.onCandle("NIFTY", cndl(T0 + 100, 21000, 21010, 20995, 21000)); await ex.handleSignal(mkSignal({ market: "BANKNIFTY" }), { now: T0 });
  await ex.setKill(true, { flatten: true }); const a = await store.get("account", "main"); assert.equal(Object.keys(a.pending).length, 0); assert.equal(a.positions.NIFTY.flatten, true); const ev = await ex.onCandle("NIFTY", cndl(T0 + 20000, 21020, 21030, 21010, 21025)); assert.equal(ev[0].reason, "kill_switch");
});
test("webhook: bad signature, stale, bad JSON, wrong mode, tampered key and id are all rejected; valid delivery works and a retry is a duplicate", async () => {
  const { ex, store } = mkExec(), ctx = { secret: SECRET, executor: ex, markets: M, settings: S }, sig = mkSignal(), payload = buildPayload(sig), raw = JSON.stringify(payload), h = signedHeaders(SECRET, raw, T0);
  assert.equal((await handleWebhook({ ...ctx, headers: { ...h, "x-engine-signature": "v1=bad" }, rawBody: raw, now: T0 })).status, 401); assert.equal((await handleWebhook({ ...ctx, headers: h, rawBody: raw, now: T0 + 1000 })).status, 401); assert.equal((await handleWebhook({ ...ctx, headers: h, rawBody: raw, now: T0, secret: "" })).status, 503);
  const post = (obj, text) => { const r = text ?? JSON.stringify(obj); return handleWebhook({ ...ctx, headers: signedHeaders(SECRET, r, T0), rawBody: r, now: T0 }); };
  assert.equal((await post(null, "{not json")).body.code, "BAD_JSON"); assert.equal((await post({ ...payload, mode: "live" })).status, 400); assert.equal((await post({ ...payload, id: "x".repeat(32) })).status, 400);
  assert.equal((await post({ ...payload, signal: { ...payload.signal, key: "NIFTY|240|1|long|v1" } })).status, 400); assert.equal((await post({ ...payload, signal: { ...payload.signal, qty: 76 } })).status, 400); assert.equal((await post({ ...payload, signal: { ...payload.signal, stop: 22000 } })).status, 400);
  assert.equal(Object.keys((await store.list("signals"))).length, 0, "nothing stored for rejected requests");
  const ok = await handleWebhook({ ...ctx, headers: h, rawBody: raw, now: T0 }); assert.equal(ok.status, 200); assert.equal(ok.body.status, "accepted"); const again = await handleWebhook({ ...ctx, headers: signedHeaders(SECRET, raw, T0 + 30), rawBody: raw, now: T0 + 30 }); assert.equal(again.body.status, "duplicate");
  assert.equal((await post(null, "x".repeat(25000))).status, 413);
  assert.deepEqual(validateSignal(payload, { markets: M, settings: S }), []);
});
test("retry: transient failures retry with the same body, 4xx does not, exhaustion reports gave up", async () => {
  const waits = [], sleep = async (ms) => waits.push(ms); let n = 0; const calls = [];
  const r = await withRetry(async (i) => { calls.push(i); n++; return n < 3 ? { status: 503 } : { status: 200 }; }, { sleep, rand: () => 1, baseMs: 100 }); assert.equal(r.status, 200); assert.equal(r.attempts, 3); assert.deepEqual(waits, [100, 200]);
  assert.equal((await withRetry(async () => ({ status: 401 }), { sleep })).attempts, 1); assert.equal((await withRetry(async () => { throw new Error("ECONNRESET"); }, { sleep, attempts: 3 })).gaveUp, true); assert.equal((await withRetry(async () => ({ status: 429 }), { sleep, attempts: 2 })).gaveUp, true);
});
test("end to end: flaky delivery + retries still produce exactly one order", async () => {
  const { ex, store } = mkExec(), ctx = { secret: SECRET, executor: ex, markets: M, settings: S }, raw = JSON.stringify(buildPayload(mkSignal())); let fails = 2, hits = 0;
  const deliver = async () => { hits++; const h = signedHeaders(SECRET, raw, T0); if (fails-- > 0) { await handleWebhook({ ...ctx, headers: h, rawBody: raw, now: T0 }); return { status: 502 }; } const r = await handleWebhook({ ...ctx, headers: h, rawBody: raw, now: T0 }); return { status: r.status }; };
  const r = await withRetry(deliver, { sleep: async () => {}, attempts: 5 }); assert.equal(r.status, 200); assert.equal(hits, 3); assert.equal(Object.keys((await store.get("account", "main")).pending).length, 1);
});
test("logger: structured JSON lines, levels, redaction", () => {
  const lines = [], log = makeLogger({ sink: (l) => lines.push(l), level: "info", now: () => new Date("2026-01-01T00:00:00Z") }); log.debug("hidden"); log.info("hello", { market: "NIFTY", secret: "abc", nested: { signature: "v1=1", ok: 1 }, ENGINE_HMAC_SECRET: "x" }); log.child({ svc: "w" }).warn("careful");
  assert.equal(lines.length, 2); const a = JSON.parse(lines[0]); assert.deepEqual(a, { ts: "2026-01-01T00:00:00.000Z", level: "info", msg: "hello", market: "NIFTY", secret: "[redacted]", nested: { signature: "[redacted]", ok: 1 }, ENGINE_HMAC_SECRET: "[redacted]" }); assert.equal(JSON.parse(lines[1]).svc, "w"); assert.ok(!lines[0].includes("abc"));
});
test("service.tick: evaluates a closed candle once, never a forming one, and survives restarts", async () => {
  // build 1h bars on the NSE grid that end in a bullish flip; evaluate() tells us which closed 4H candle fires
  const day0 = Math.floor(1700000000 / 86400) * 86400, bars = []; let px = 21000;
  const addDay = (d, move) => { for (let h = 0; h < 7; h++) { const t = d * 86400 + (9 * 60 + 15 + h * 60) * 60 - 19800, o = px, c = o + move; bars.push({ t, o, h: Math.max(o, c) + 1, l: Math.min(o, c) - 1, c, v: 0 }); px = c; } };
  let d = Math.floor(day0 / 86400), fireDay = -1; for (let i = 0; i < 45; i++) { while ([0, 6].includes(new Date(d * 86400000).getUTCDay())) d++; addDay(d++, -4); } const settings = makeSettings({ dailyMode: "off", minScore: 0 });
  let end = 0; for (let k = 0; k < 40 && fireDay < 0; k++) { while ([0, 6].includes(new Date(d * 86400000).getUTCDay())) d++; addDay(d, 14); const tf = buildTF(bars, { ...M.NIFTY.session, tfMin: 240 }, 9e9); if (evaluate(tf, settings, M.NIFTY, { all: true }).some((x) => x.fired && x.index >= tf.length - 2)) { fireDay = d; } d++; }
  assert.ok(fireDay > 0, "synthetic data should produce a flip"); const tfAll = buildTF(bars, { ...M.NIFTY.session, tfMin: 240 }, 9e9), fired = evaluate(tfAll, settings, M.NIFTY, { all: true }).filter((x) => x.fired).at(-1), cut = tfAll[fired.index];
  const bars2 = bars.filter((b) => b.t < cut.closeT), fetchBars = async (id, kind) => (kind === "intraday" ? bars2 : []), { ex, store } = mkExec(settings);
  const mid = cut.closeT - 600; let rep = await tick({ executor: ex, settings, markets: M, marketIds: ["NIFTY"], fetchBars, now: mid }); assert.equal(rep[0].signal, null, "candle still forming: nothing");
  rep = await tick({ executor: ex, settings, markets: M, marketIds: ["NIFTY"], fetchBars, now: cut.closeT + 5 }); assert.equal(rep[0].error, null); assert.equal(rep[0].signal, fired.key.replace("MKT|", "NIFTY|")); assert.equal(rep[0].result, "accepted");
  rep = await tick({ executor: ex, settings, markets: M, marketIds: ["NIFTY"], fetchBars, now: cut.closeT + 600 }); assert.equal(rep[0].signal, null); assert.equal(rep[0].newCandles, 0); assert.equal(Object.keys((await store.get("account", "main")).pending).length, 1);
  const ex2 = new Executor({ store, settings, markets: M }); rep = await tick({ executor: ex2, settings, markets: M, marketIds: ["NIFTY"], fetchBars, now: cut.closeT + 900 }); assert.equal(rep[0].signal, null, "a restarted worker does not re-send");
  // delivery through a signed webhook path with retries
  const f2 = mkExec(settings), ctx = { secret: SECRET, executor: f2.ex, markets: M, settings }; let fail = 1; const deliver = async (raw, headers) => { if (fail-- > 0) return { status: 503 }; return { status: (await handleWebhook({ ...ctx, headers, rawBody: raw, now: cut.closeT + 5 })).status }; };
  rep = await tick({ executor: f2.ex, settings, markets: M, marketIds: ["NIFTY"], fetchBars, now: cut.closeT + 5, secret: SECRET, deliver, retry: { sleep: async () => {} } }); assert.equal(rep[0].delivery.attempts, 2); assert.equal(Object.keys((await f2.store.get("account", "main")).pending).length, 1);
  const h = await f2.store.get("status", "worker"); assert.ok(h.ok);
});
test("paper only: no live-broker order code exists in the engine, API routes or worker", () => {
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); f.isDirectory() ? walk(p) : p.endsWith(".js") && files.push(p); } }; for (const d of ["engine", "api/engine", "worker"]) walk(d);
  const banned = /kiteconnect|smartapi|angelone|angel-one|placeOrder|place_order|\/orders\/regular|api\.kite|zerodha|upstox|dhan/i; for (const f of files) assert.ok(!banned.test(fs.readFileSync(f, "utf8")), "banned broker reference in " + f);
});
