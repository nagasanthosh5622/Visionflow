// Webhook receiver logic (framework-free so it can be unit-tested). Order of checks: signature -> size -> JSON -> schema -> mode -> id -> executor.
import { verify, signalId } from "./security/sign.js";
import { signalKey } from "./core/signal.js";
export const MAX_BODY = 20000;
const num = (v) => typeof v === "number" && Number.isFinite(v), str = (v, n = 80) => typeof v === "string" && v.length > 0 && v.length <= n;
export function validateSignal(p, { markets, settings }) {
  const e = []; if (!p || typeof p !== "object" || Array.isArray(p)) return ["body must be a JSON object"];
  if (p.mode !== "paper") e.push('mode must be "paper"'); if (!str(p.id, 64)) e.push("id required"); const g = p.signal;
  if (!g || typeof g !== "object") return [...e, "signal required"];
  if (!(g.market in markets)) e.push("unknown market"); if (!["long", "short"].includes(g.side)) e.push("side must be long or short");
  for (const k of ["entry", "stop", "target", "atr", "stopDistance", "rr", "qty", "lots", "barCloseT"]) if (!num(g[k]) || g[k] <= 0) e.push(`${k} must be a positive number`);
  if (!str(g.key, 120)) e.push("key required"); else if (g.market in markets && g.side && num(g.barCloseT)) { const want = signalKey(g.market, settings.timeframeMin, g.barCloseT, g.side); if (g.key !== want) e.push("key does not match market, timeframe, candle time and side"); }
  if (p.id && g.key && p.id !== signalId(g.key)) e.push("id does not match key");
  if (g.side === "long" && !(g.stop < g.entry && g.target > g.entry)) e.push("long needs stop below entry and target above"); if (g.side === "short" && !(g.stop > g.entry && g.target < g.entry)) e.push("short needs stop above entry and target below");
  const lot = markets[g.market]?.lotSize; if (lot && num(g.qty) && g.qty % lot !== 0) e.push("qty must be a whole number of lots"); if (num(g.riskAmount) && g.riskAmount > settings.equity * 0.05) e.push("riskAmount is implausibly large");
  return e;
}
export async function handleWebhook({ headers, rawBody, now = Math.floor(Date.now() / 1000), secret, executor, markets, settings, log }) {
  const r = (status, body) => ({ status, body });
  const v = verify(secret, headers, rawBody, now); if (!v.ok) { log?.warn("webhook rejected", { code: v.code }); return r(v.code === "NO_SECRET" ? 503 : 401, { ok: false, code: v.code }); }
  if (rawBody.length > MAX_BODY) return r(413, { ok: false, code: "TOO_LARGE" });
  let p; try { p = JSON.parse(rawBody); } catch { return r(400, { ok: false, code: "BAD_JSON" }); }
  const errs = validateSignal(p, { markets, settings }); if (errs.length) { log?.warn("webhook invalid", { errs }); return r(400, { ok: false, code: "INVALID", errors: errs }); }
  try { const out = await executor.handleSignal(p.signal, { now, mode: p.mode }); return r(200, { ok: true, ...out }); } catch (e) { log?.error("webhook failed", { err: e.message }); return r(500, { ok: false, code: "INTERNAL" }); }
}
export const buildPayload = (signal) => ({ mode: "paper", id: signalId(signal.key), sentAt: Math.floor(Date.now() / 1000), signal: { market: signal.market, side: signal.side, key: signal.key, barCloseT: signal.barCloseT, entry: signal.entry, stop: signal.stop, target: signal.target, atr: signal.atr, stopDistance: signal.stopDistance, rr: signal.rr, qty: signal.qty, lots: signal.lots, riskAmount: signal.riskAmount, score: signal.score, reasons: signal.reasons, scoreItems: signal.scoreItems, volatility: signal.volatility } });
