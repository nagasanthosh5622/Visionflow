// Engine worker: evaluates each market when a 4H candle closes. Run with `node worker/index.js` or via Docker.
import http from "node:http";
import { MARKETS, DEFAULT_MARKETS } from "../engine/config/markets.js";
import { settingsFromEnv } from "../engine/config/settings.js";
import { FirestoreStore } from "../engine/security/store.js";
import { Executor } from "../engine/executor.js";
import { makeLogger } from "../engine/log.js";
import { tick } from "../engine/service.js";
import { getYahoo } from "../api/_lib/yahoo.js";
const log = makeLogger({ base: { svc: "engine-worker" }, level: process.env.LOG_LEVEL || "info" }), env = process.env;
for (const k of ["FIREBASE_SERVICE_ACCOUNT_JSON", "ENGINE_OWNER_UID", "ENGINE_HMAC_SECRET"]) if (!env[k]) { log.error("missing required environment variable", { name: k }); process.exit(1); }
const settings = settingsFromEnv(env), ids = (env.ENGINE_MARKETS || DEFAULT_MARKETS.join(",")).split(",").map((x) => x.trim()).filter((x) => MARKETS[x]);
const admin = (await import("firebase-admin")).default; admin.initializeApp({ credential: admin.credential.cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)) });
const store = new FirestoreStore(admin.firestore(), env.ENGINE_OWNER_UID), executor = new Executor({ store, settings, markets: MARKETS, logger: log, envKill: env.ENGINE_KILL_SWITCH === "1" });
const yf = await getYahoo();
async function fetchBars(id, kind) { const sym = MARKETS[id].yahoo, now = new Date(), period1 = new Date(now - (kind === "intraday" ? 150 : 600) * 864e5), r = await yf.chart(sym, { period1, period2: now, interval: kind === "intraday" ? "60m" : "1d" }); return (r.quotes || []).filter((q) => q.close != null && q.open != null).map((q) => ({ t: Math.floor(new Date(q.date).getTime() / 1000), o: q.open, h: q.high, l: q.low, c: q.close, v: q.volume || 0 })); }
const deliver = env.ENGINE_WEBHOOK_URL ? async (raw, headers) => { const r = await fetch(env.ENGINE_WEBHOOK_URL, { method: "POST", headers, body: raw }); return { status: r.status }; } : null;
let last = { at: 0, ok: false }; const every = Number(env.ENGINE_POLL_SECONDS || 120) * 1000;
async function loop() { try { const rep = await tick({ executor, settings, markets: MARKETS, marketIds: ids, fetchBars, log, secret: env.ENGINE_HMAC_SECRET, deliver }); last = { at: Date.now(), ok: rep.every((r) => !r.error) }; log.info("tick", { rep }); } catch (e) { log.error("tick crashed", { err: e.message }); } setTimeout(loop, every); }
http.createServer((q, s) => { if (q.url === "/healthz") { const fresh = Date.now() - last.at < every * 3 + 60000; s.writeHead(last.ok && fresh ? 200 : 503, { "content-type": "application/json" }); s.end(JSON.stringify({ ok: last.ok && fresh, mode: "paper", lastTickAgeSec: Math.floor((Date.now() - last.at) / 1000) })); } else { s.writeHead(404); s.end(); } }).listen(Number(env.PORT || 8080), () => log.info("worker started", { markets: ids, mode: "paper", everySec: every / 1000 }));
loop();
