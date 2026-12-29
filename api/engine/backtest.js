import { runBacktest } from "../../engine/backtest/request.js";
import { fetchMarketBars } from "../../engine/data.js";
import { MARKETS } from "../../engine/config/markets.js";
import { getYahoo } from "../_lib/yahoo.js";
import { makeCache } from "../_lib/cache.js";
const cache = makeCache({ useFirestore: false });
export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ ok: false });
  try { const yf = await getYahoo(), r = await runBacktest(req.query || {}, (id, kind) => cache.get(`eng_${id}_${kind}`, 15 * 60 * 1000, () => fetchMarketBars(yf, MARKETS[id], kind)));
    res.setHeader("cache-control", "private, max-age=60"); return res.status(r.status).json(r.body); } catch (e) { return res.status(502).json({ ok: false, error: "Could not load market data: " + e.message }); }
}
