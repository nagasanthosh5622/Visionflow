// Shared setup for the engine API routes. Everything comes from environment variables; nothing secret is in the repo.
import { MARKETS } from "../../engine/config/markets.js";
import { settingsFromEnv } from "../../engine/config/settings.js";
import { FirestoreStore } from "../../engine/security/store.js";
import { Executor } from "../../engine/executor.js";
import { makeLogger } from "../../engine/log.js";
let cached;
export async function ctx() {
  if (cached) return cached; const log = makeLogger({ base: { svc: "engine-api" } }), settings = settingsFromEnv(process.env), raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || !process.env.ENGINE_OWNER_UID) return { error: "FIREBASE_SERVICE_ACCOUNT_JSON and ENGINE_OWNER_UID are required", log, settings };
  const admin = (await import("firebase-admin")).default ?? (await import("firebase-admin")); if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  const store = new FirestoreStore(admin.firestore(), process.env.ENGINE_OWNER_UID);
  return (cached = { admin, store, log, settings, markets: MARKETS, executor: new Executor({ store, settings, markets: MARKETS, logger: log, envKill: process.env.ENGINE_KILL_SWITCH === "1" || process.env.ENGINE_KILL_SWITCH === "true" }) });
}
export const rawBody = (req) => new Promise((ok, no) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > 100000) { no(new Error("too large")); req.destroy(); } }); req.on("end", () => ok(b)); req.on("error", no); });
