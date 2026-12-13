// Client for the /api routes. If the API isn't reachable (e.g. opened on static hosting) it falls back to the same labelled simulated data.
import { overviewSim, summarySim, barsSim, peerRatiosSim } from "../shared/sim.js";
async function get(path, ms = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(path, { signal: c.signal, headers: { accept: "application/json" } }); if (!r.ok || !/json/.test(r.headers.get("content-type") || "")) throw new Error("HTTP " + r.status); return await r.json(); } finally { clearTimeout(t); }
}
const sim = (o) => ({ ...o, source: "simulated", error: o.error || "API not reachable" });
export const api = {
  overview: () => get("/api/overview").catch(() => sim(overviewSim())),
  summary: (sym, exch = "NSE") => get(`/api/stock/${encodeURIComponent(sym)}/summary?exch=${exch}`).catch(() => sim({ ...summarySim(sym), peerRatios: peerRatiosSim(sym) })),
  candles: (sym, exch = "NSE", interval = "5m", range = "5d") => get(`/api/stock/${encodeURIComponent(sym)}/candles?exch=${exch}&interval=${interval}&range=${range}`).catch(() => sim({ symbol: sym, interval, range, bars: barsSim(sym, interval, 300) })),
};
