import { ctx, rawBody } from "./_ctx.js";
import { handleWebhook } from "../../engine/webhook.js";
export const config = { api: { bodyParser: false } }; // the signature covers the raw bytes
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const c = await ctx(); if (c.error) return res.status(503).json({ ok: false, code: "NOT_CONFIGURED" });
  let body; try { body = await rawBody(req); } catch { return res.status(413).json({ ok: false, code: "TOO_LARGE" }); }
  const r = await handleWebhook({ headers: req.headers, rawBody: body, secret: process.env.ENGINE_HMAC_SECRET, executor: c.executor, markets: c.markets, settings: c.settings, log: c.log });
  res.status(r.status).json(r.body);
}
