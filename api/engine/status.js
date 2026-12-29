// Public, non-secret view of the engine configuration for the dashboard.
import { MARKETS, DEFAULT_MARKETS } from "../../engine/config/markets.js";
import { settingsFromEnv } from "../../engine/config/settings.js";
export default function handler(req, res) {
  let s; try { s = settingsFromEnv(process.env); } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }
  res.setHeader("cache-control", "no-store"); res.status(200).json({ ok: true, mode: "paper", configured: !!(process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.ENGINE_OWNER_UID && process.env.ENGINE_HMAC_SECRET), settings: { ...s, blackouts: s.blackouts }, markets: Object.fromEntries(Object.entries(MARKETS).map(([k, v]) => [k, { name: v.name, lotSize: v.lotSize, pointValue: v.pointValue }])), enabled: (process.env.ENGINE_MARKETS || DEFAULT_MARKETS.join(",")).split(",") });
}
