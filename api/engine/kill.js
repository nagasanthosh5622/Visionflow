// Kill switch control. Requires a Firebase login belonging to ENGINE_OWNER_UID. Turning it ON needs no confirmation; OFF is allowed only for the owner too.
import { ctx } from "./_ctx.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const c = await ctx(); if (c.error) return res.status(503).json({ ok: false, code: "NOT_CONFIGURED" });
  const tok = (req.headers.authorization || "").replace(/^Bearer /i, ""); let uid; try { uid = (await c.admin.auth().verifyIdToken(tok)).uid; } catch { return res.status(401).json({ ok: false, code: "UNAUTHENTICATED" }); }
  if (uid !== process.env.ENGINE_OWNER_UID) return res.status(403).json({ ok: false, code: "FORBIDDEN" });
  const b = typeof req.body === "object" && req.body ? req.body : {}; const out = await c.executor.setKill(b.on === true, { flatten: b.flatten === true, by: uid }); res.status(200).json({ ok: true, ...out });
}
