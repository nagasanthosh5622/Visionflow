// HMAC-SHA256 webhook signing. Signature covers `${timestamp}.${rawBody}` so a captured request cannot be replayed with a new time
// or a changed body. Verification fails closed: a missing secret or header always rejects.
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
export const HEADERS = { ts: "x-engine-timestamp", sig: "x-engine-signature" };
export const sign = (secret, ts, rawBody) => { if (!secret || String(secret).length < 16) throw new Error("ENGINE_HMAC_SECRET must be set (at least 16 characters)"); return "v1=" + createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex"); };
export function signedHeaders(secret, rawBody, now = Math.floor(Date.now() / 1000)) { return { "content-type": "application/json", [HEADERS.ts]: String(now), [HEADERS.sig]: sign(secret, now, rawBody) }; }
/** @returns {{ok:true}|{ok:false, code:string}} */
export function verify(secret, headers, rawBody, now = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!secret || String(secret).length < 16) return { ok: false, code: "NO_SECRET" };
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v[0] : v])), ts = h[HEADERS.ts], sig = h[HEADERS.sig];
  if (!ts || !sig) return { ok: false, code: "MISSING_HEADERS" }; if (!/^\d{9,12}$/.test(ts)) return { ok: false, code: "BAD_TIMESTAMP" };
  if (Math.abs(now - Number(ts)) > toleranceSec) return { ok: false, code: "STALE" };
  if (typeof rawBody !== "string") return { ok: false, code: "BAD_BODY" };
  const want = Buffer.from(sign(secret, ts, rawBody)), got = Buffer.from(String(sig)); if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, code: "BAD_SIGNATURE" };
  return { ok: true };
}
/** Stable id for a signal: same market, timeframe, candle close, side and rules version always give the same id. */
export const signalId = (key) => createHash("sha256").update(String(key)).digest("hex").slice(0, 32);
