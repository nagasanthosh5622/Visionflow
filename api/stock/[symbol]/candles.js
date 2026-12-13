import { makeApi } from "../../_lib/handlers.js"; import { makeCache } from "../../_lib/cache.js"; import { getYahoo } from "../../_lib/yahoo.js";
const api = makeApi({ getYf: getYahoo, cache: makeCache() });
export default async function handler(req, res) {
  const sym = String(req.query.symbol || "").toUpperCase().replace(/[^A-Z0-9&.\-]/g, "").slice(0, 20), exch = req.query.exch === "BSE" ? "BSE" : "NSE";
  if (!sym) return res.status(400).json({ error: "symbol required" });
  const d = await api.candles(sym, exch, String(req.query.interval || "5m"), String(req.query.range || "5d")); res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300"); res.status(200).json(d);
}
