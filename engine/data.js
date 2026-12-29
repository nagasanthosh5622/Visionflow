// Market data for the engine (delayed Yahoo candles). Used by the worker and the backtest API.
export async function fetchMarketBars(yf, mk, kind, now = new Date()) {
  const days = kind === "intraday" ? 700 : 900, r = await yf.chart(mk.yahoo, { period1: new Date(now - days * 864e5), period2: now, interval: kind === "intraday" ? "60m" : "1d" });
  return (r.quotes || []).filter((q) => q.close != null && q.open != null && q.high != null && q.low != null).map((q) => ({ t: Math.floor(new Date(q.date).getTime() / 1000), o: q.open, h: q.high, l: q.low, c: q.close, v: q.volume || 0 }));
}
