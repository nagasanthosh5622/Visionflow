// API logic with the Yahoo client and cache injected, so it can be tested without network.
import { STOCKS, INDICES, bySym, yahooSym, peersOf } from "../../public/js/shared/universe.js";
import { overviewSim, summarySim, barsSim, sectorsFrom, quoteSim, fixHolders, peerRatiosSim } from "../../public/js/shared/sim.js";
const TTL = { overview: 3 * 60e3, summary: 5 * 60e3, candlesIntraday: 2 * 60e3, candlesDaily: 10 * 60e3 };
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : v && typeof v === "object" && typeof v.raw === "number" ? v.raw : null);
const pick = (...v) => { for (const x of v) { const n = num(x); if (n !== null) return n; } return null; };
export const RANGE_MS = { "1d": 864e5, "5d": 5 * 864e5, "1mo": 31 * 864e5, "3mo": 93 * 864e5, "6mo": 186 * 864e5, "1y": 366 * 864e5, "3y": 3 * 366 * 864e5, "5y": 5 * 366 * 864e5, max: 25 * 366 * 864e5 };
// Yahoo's own limits for how far back each interval goes.
const MAX_BACK = { "1m": 7 * 864e5, "2m": 59 * 864e5, "5m": 59 * 864e5, "15m": 59 * 864e5, "30m": 59 * 864e5, "60m": 729 * 864e5, "1h": 729 * 864e5, "90m": 59 * 864e5 };
export const INTERVALS = ["1m", "2m", "5m", "15m", "30m", "60m", "1h", "90m", "1d", "1wk", "1mo"];

export function normQuote(q, sym) {
  const px = pick(q.regularMarketPrice), prev = pick(q.regularMarketPreviousClose, q.previousClose);
  if (px === null) return null;
  return { sym, name: q.shortName || q.longName || sym, px, chg: pick(q.regularMarketChange) ?? (prev ? px - prev : 0), pct: pick(q.regularMarketChangePercent) ?? (prev ? (px / prev - 1) * 100 : 0),
    open: pick(q.regularMarketOpen), high: pick(q.regularMarketDayHigh), low: pick(q.regularMarketDayLow), prevClose: prev, volume: pick(q.regularMarketVolume) ?? 0,
    avgVol: pick(q.averageDailyVolume3Month, q.averageDailyVolume10Day) ?? 0, mcap: pick(q.marketCap), w52Low: pick(q.fiftyTwoWeekLow), w52High: pick(q.fiftyTwoWeekHigh) };
}
export function normBars(quotes) {
  return (quotes || []).filter((b) => b && b.date && [b.open, b.high, b.low, b.close].every((x) => typeof x === "number" && Number.isFinite(x)))
    .map((b) => ({ t: Math.floor(new Date(b.date).getTime() / 1000), o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume || 0 }));
}
const incomeRows = (rows, annual) => (rows || []).filter((r) => r && r.date).sort((a, b) => new Date(a.date) - new Date(b.date)).map((r) => {
  const d = new Date(r.date), rev = pick(r.totalRevenue, r.operatingRevenue), op = pick(r.operatingIncome, r.EBIT, r.ebit), net = pick(r.netIncome, r.netIncomeCommonStockholders);
  const q = Math.floor(d.getUTCMonth() / 3) + 1; return { label: annual ? "FY" + String(d.getUTCFullYear()).slice(2) : `Q${q} ${String(d.getUTCFullYear()).slice(2)}`, rev, op, net };
}).filter((r) => r.rev !== null && r.net !== null);

export function makeApi({ getYf, cache, now = () => Date.now() }) {
  const live = async (key, ttl, loader, fallback) => {
    try { const v = await cache.get(key, ttl, async () => ({ ...(await loader()), source: "yahoo", asOf: now() })); return v; }
    catch (e) { return { ...fallback(), error: String(e && e.message || e).slice(0, 160) }; }
  };
  return {
    overview: () => live("overview", TTL.overview, async () => {
      const yf = await getYf(), syms = [...INDICES.map((i) => i.y), ...STOCKS.map((s) => s.sym + ".NS")], res = await yf.quote(syms), by = new Map((Array.isArray(res) ? res : [res]).map((q) => [q.symbol, q]));
      const indices = INDICES.map((i) => { const q = by.get(i.y) && normQuote(by.get(i.y), i.sym); return q && { sym: i.sym, name: i.name, px: q.px, chg: q.chg, pct: q.pct }; }).filter(Boolean);
      const stocks = STOCKS.map((s) => { const q = by.get(s.sym + ".NS") && normQuote(by.get(s.sym + ".NS"), s.sym); return q && { sym: s.sym, name: s.name, sector: s.sector, px: q.px, chg: q.chg, pct: q.pct, volume: q.volume, avgVol: q.avgVol, rvol: q.avgVol ? q.volume / q.avgVol : 0 }; }).filter(Boolean);
      if (!indices.length || stocks.length < 5) throw new Error("yahoo returned too little data");
      return { indices, stocks, sectors: sectorsFrom(stocks) };
    }, overviewSim),

    summary: (sym, exch = "NSE") => live(`sum_${sym}_${exch}`, TTL.summary, async () => {
      const yf = await getYf(), ys = yahooSym(sym, exch);
      const [qs, news, qIncome, aIncome] = await Promise.all([
        yf.quoteSummary(ys, { modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData", "majorHoldersBreakdown"] }),
        yf.search(ys, { newsCount: 6, quotesCount: 0 }).catch(() => ({ news: [] })),
        yf.fundamentalsTimeSeries(ys, { period1: "2022-01-01", type: "quarterly", module: "financials" }).catch(() => []),
        yf.fundamentalsTimeSeries(ys, { period1: "2018-01-01", type: "annual", module: "financials" }).catch(() => []),
      ]);
      const p = qs.price || {}, d = qs.summaryDetail || {}, k = qs.defaultKeyStatistics || {}, f = qs.financialData || {}, h = qs.majorHoldersBreakdown || {}, sim = summarySim(sym), simF = [];
      const px = pick(p.regularMarketPrice); if (px === null) throw new Error("no price");
      const prev = pick(p.regularMarketPreviousClose, d.previousClose), q = { sym, name: p.shortName || p.longName || sim.name, px, chg: pick(p.regularMarketChange) ?? (prev ? px - prev : 0), pct: 0, open: pick(p.regularMarketOpen, d.open), high: pick(p.regularMarketDayHigh, d.dayHigh), low: pick(p.regularMarketDayLow, d.dayLow), prevClose: prev, volume: pick(p.regularMarketVolume, d.volume) ?? 0, avgVol: pick(d.averageVolume, d.averageVolume10days) ?? 0, mcap: pick(p.marketCap, d.marketCap), w52Low: pick(d.fiftyTwoWeekLow), w52High: pick(d.fiftyTwoWeekHigh) };
      q.pct = prev ? (px / prev - 1) * 100 : 0; // derived from prices so the unit (percent vs fraction) is never ambiguous
      q.vwap = q.high && q.low ? (q.high + q.low + px) / 3 : px; q.lower = prev ? prev * 0.8 : null; q.upper = prev ? prev * 1.2 : null; // circuit bands: the real limits vary per stock and are not on the free feed
      const fill = (name, v, alt) => { if (v === null || v === undefined) { simF.push(name); return alt; } return v; };
      const divY = pick(d.dividendRate) !== null && px ? (d.dividendRate / px) * 100 : pick(d.trailingAnnualDividendYield) !== null ? d.trailingAnnualDividendYield * 100 : null;
      const de = pick(f.debtToEquity); // Yahoo reports this as a percentage (e.g. 45 = 0.45x)
      const ratios = { pe: fill("pe", pick(d.trailingPE), sim.ratios.pe), pb: fill("pb", pick(k.priceToBook), sim.ratios.pb), roa: fill("roa", pick(f.returnOnAssets) !== null ? f.returnOnAssets * 100 : null, sim.ratios.roa), roe: fill("roe", pick(f.returnOnEquity) !== null ? f.returnOnEquity * 100 : null, sim.ratios.roe),
        roce: fill("roce", null, sim.ratios.roce), quick: fill("quick", pick(f.quickRatio), sim.ratios.quick), evEbitda: fill("evEbitda", pick(k.enterpriseToEbitda), sim.ratios.evEbitda), de: fill("de", de !== null ? de / 100 : null, sim.ratios.de), divYield: fill("divYield", divY, sim.ratios.divYield), eps: fill("eps", pick(k.trailingEps), sim.ratios.eps), mcap: fill("mcap", q.mcap, sim.ratios.mcap) };
      const inst = pick(h.institutionsPercentHeld), ins = pick(h.insidersPercentHeld); let holders;
      if (ins !== null && inst !== null) { const total = ins * 100 + inst * 100; holders = fixHolders({ promoters: +(ins * 100).toFixed(1), fii: +(inst * 100 * 0.55).toFixed(1), dii: +(inst * 100 * 0.45).toFixed(1) }); simF.push("fii_dii_split"); if (total > 100) holders = sim.holders; }
      else { holders = sim.holders; simF.push("holders"); }
      const qi = incomeRows(qIncome, false), ai = incomeRows(aIncome, true); if (!qi.length) simF.push("income_quarterly"); if (!ai.length) simF.push("income_annual");
      const nws = (news.news || []).slice(0, 6).map((n) => ({ title: n.title, publisher: n.publisher, time: n.providerPublishTime ? new Date(n.providerPublishTime).getTime() / 1000 : null, link: n.link })).filter((n) => n.title);
      if (!nws.length) simF.push("news");
      return { symbol: sym, exchange: exch, name: q.name, sector: bySym(sym)?.sector || null, quote: q, ratios, holders, income: { quarterly: qi.length ? qi.slice(-8) : sim.income.quarterly, annual: ai.length ? ai.slice(-5) : sim.income.annual }, news: nws.length ? nws : sim.news, peers: peersOf(sym), simFields: simF };
    }, () => summarySim(sym)),

    candles: (sym, exch = "NSE", interval = "5m", range = "5d") => {
      interval = INTERVALS.includes(interval) ? interval : "5m"; if (!RANGE_MS[range]) range = "5d";
      const daily = !MAX_BACK[interval], sessions = !daily && (range === "1d" || range === "5d") ? (range === "1d" ? 1 : 5) : 0; // "1d"/"5d" mean the last 1/5 TRADING sessions, so look back far enough to cross weekends
      const back = Math.min(sessions ? (sessions === 1 ? 5 : 10) * 864e5 : RANGE_MS[range], MAX_BACK[interval] || Infinity);
      return live(`c_${sym}_${exch}_${interval}_${range}`, daily ? TTL.candlesDaily : TTL.candlesIntraday, async () => {
        const yf = await getYf(), r = await yf.chart(yahooSym(sym, exch), { period1: new Date(now() - back), period2: new Date(now()), interval });
        let bars = normBars(r.quotes);
        if (sessions) { const dk = (t) => Math.floor((t + 19800) / 86400), keep = new Set([...new Set(bars.map((x) => dk(x.t)))].slice(-sessions)); bars = bars.filter((x) => keep.has(dk(x.t))); }
        if (!bars.length) throw new Error("no bars"); return { symbol: sym, interval, range, clamped: !sessions && back < RANGE_MS[range], bars, tz: r.meta?.exchangeTimezoneName || "Asia/Kolkata" };
      }, () => ({ source: "simulated", symbol: sym, interval, range, clamped: false, bars: barsSim(sym, interval, interval.endsWith("m") || interval === "1h" ? 320 : 300), tz: "Asia/Kolkata" }));
    },
    peers: (sym) => ({ source: "simulated", symbol: sym, ratios: peerRatiosSim(sym) }), // free feed has no sector averages
  };
}
