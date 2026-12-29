import { ctx } from "./_ctx.js";
export default async function handler(req, res) {
  const out = { ok: true, mode: "paper", time: new Date().toISOString(), version: "1" }, c = await ctx();
  if (c.error) { out.ok = false; out.store = "not configured"; return res.status(503).json(out); }
  try { const w = await c.store.get("status", "worker"), k = await c.executor.killState(); out.store = "ok"; out.killSwitch = k === true; out.worker = w ? { lastTick: w.lastTick, ageSec: Math.floor(Date.now() / 1000) - w.lastTick, ok: w.ok } : null; out.workerStale = !w || Math.floor(Date.now() / 1000) - w.lastTick > 3 * 3600 + 600; }
  catch (e) { out.ok = false; out.store = "unreachable"; }
  res.status(out.ok ? 200 : 503).setHeader("cache-control", "no-store").json(out);
}
