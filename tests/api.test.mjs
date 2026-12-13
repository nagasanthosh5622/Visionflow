import { test } from "node:test"; import assert from "node:assert/strict";
import { makeApi, normBars, normQuote } from "../api/_lib/handlers.js"; import { makeCache } from "../api/_lib/cache.js";
const mk = (yf) => makeApi({ getYf: async () => yf, cache: makeCache({ useFirestore: false }) });
const day = (n) => new Date(Date.UTC(2026, 11, 1 + n, 4));
const fakeYf = () => { const calls = []; return { calls,
  quote: async (syms) => { calls.push("quote"); return syms.map((s, i) => ({ symbol: s, shortName: s, regularMarketPrice: 100 + i, regularMarketPreviousClose: 99 + i, regularMarketChange: 1, regularMarketChangePercent: 1.01, regularMarketVolume: 2e6, averageDailyVolume3Month: 1e6, marketCap: 1e12 })); },
  quoteSummary: async () => { calls.push("qs"); return { price: { shortName: "Tata Power", regularMarketPrice: 392, regularMarketPreviousClose: 388, regularMarketChange: 4, regularMarketDayHigh: 395, regularMarketDayLow: 387, regularMarketOpen: 389, regularMarketVolume: 9e6, marketCap: 1.25e12 },
    summaryDetail: { trailingPE: 28.1, fiftyTwoWeekLow: 300, fiftyTwoWeekHigh: 450, dividendRate: 2, averageVolume: 8e6 }, defaultKeyStatistics: { priceToBook: 3.9, trailingEps: 13.9, enterpriseToEbitda: 12.4 },
    financialData: { returnOnAssets: 0.041, returnOnEquity: 0.12, quickRatio: 0.6, debtToEquity: 150 }, majorHoldersBreakdown: { insidersPercentHeld: 0.46, institutionsPercentHeld: 0.2 } }; },
  search: async () => ({ news: [{ title: "Tata Power wins order", publisher: "X", providerPublishTime: 1.7e12, link: "https://x" }] }),
  fundamentalsTimeSeries: async (s, o) => Array.from({ length: o.type === "annual" ? 5 : 8 }, (_, i) => ({ date: o.type === "annual" ? new Date(Date.UTC(2021 + i, 2, 31)) : new Date(Date.UTC(2025 + (i >> 2), (i % 4) * 3 + 2, 30)), totalRevenue: 1e10 * (i + 1), operatingIncome: 2e9 * (i + 1), netIncome: 1e9 * (i + 1) })),
  chart: async (s, o) => { calls.push("chart:" + o.interval + ":" + Math.round((o.period2 - o.period1) / 864e5)); return { meta: { exchangeTimezoneName: "Asia/Kolkata" }, quotes: [{ date: day(0), open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }, { date: day(1), open: 1.5, high: 2, low: 1, close: null, volume: 5 }, { date: day(2), open: 1.5, high: 2.5, low: 1, close: 2, volume: 7 }] }; } }; };

test("overview maps yahoo quotes, builds sectors, caches", async () => {
  makeCache().clear(); const yf = fakeYf(), api = mk(yf), a = await api.overview(), b = await api.overview();
  assert.equal(a.source, "yahoo"); assert.equal(a.indices.length, 4); assert.ok(a.stocks.length > 30); assert.equal(a.sectors.length, 6); assert.ok(a.stocks[0].rvol > 1.9);
  assert.equal(yf.calls.filter((c) => c === "quote").length, 1, "second call served from cache"); assert.deepEqual(a, b);
});
test("summary: real fields kept, missing fields filled and labelled", async () => {
  const d = await mk(fakeYf()).summary("TATAPOWER");
  assert.equal(d.source, "yahoo"); assert.equal(d.quote.px, 392); assert.ok(Math.abs(d.quote.pct - (392 / 388 - 1) * 100) < 1e-9);
  assert.equal(d.ratios.pe, 28.1); assert.equal(d.ratios.de, 1.5); assert.ok(Math.abs(d.ratios.roe - 12) < 1e-9); assert.ok(Math.abs(d.ratios.divYield - (2 / 392) * 100) < 1e-9);
  assert.ok(d.simFields.includes("roce") && d.simFields.includes("fii_dii_split")); assert.equal(d.holders.promoters, 46); assert.ok(Math.abs(d.holders.fii + d.holders.dii + d.holders.promoters + d.holders.public - 100) < 0.3);
  assert.equal(d.income.quarterly.length, 8); assert.equal(d.income.quarterly[0].label, "Q1 25"); assert.equal(d.income.annual.at(-1).label, "FY25"); assert.equal(d.news[0].title, "Tata Power wins order"); assert.deepEqual(d.peers, ["ADANIPOWER", "NTPC", "POWERGRID"]);
});
test("candles: drops bad bars, clamps range to yahoo limits, intervals validated", async () => {
  const yf = fakeYf(), api = mk(yf), d = await api.candles("TCS", "NSE", "1m", "1y");
  assert.equal(d.bars.length, 2); assert.equal(d.bars[0].t, Math.floor(day(0).getTime() / 1000)); assert.equal(d.clamped, true); assert.ok(yf.calls.includes("chart:1m:7"));
  const e = await api.candles("TCS", "BSE", "bogus", "weird"); assert.equal(e.interval, "5m"); assert.equal(e.range, "5d");
});
test("any yahoo failure falls back to labelled simulated data", async () => {
  const cc = makeCache({ useFirestore: false }); cc.clear(); const api = makeApi({ getYf: async () => { throw new Error("blocked"); }, cache: cc });
  const o = await api.overview(), s = await api.summary("INFY"), c = await api.candles("INFY", "NSE", "5m", "5d");
  for (const x of [o, s, c]) { assert.equal(x.source, "simulated"); assert.match(x.error, /blocked/); }
  assert.ok(c.bars.length > 50 && c.bars.every((b) => b.h >= b.l && b.v >= 0)); assert.equal(s.simFields[0], "all"); assert.ok(Math.abs(s.holders.public + 0) >= 0);
});
test("normalisers reject junk", () => { assert.equal(normQuote({}, "X"), null); assert.deepEqual(normBars([{ date: day(0), open: NaN, high: 1, low: 1, close: 1 }, null]), []); });

test("1d/5d mean last trading sessions: look back past weekends, keep only those IST days", async () => {
  const yf = fakeYf(); yf.chart = async (s, o) => { yf.calls.push("back:" + Math.round((o.period2 - o.period1) / 864e5)); const mk = (d, h) => ({ date: new Date(Date.UTC(2026, 11, d, h)), open: 1, high: 2, low: 1, close: 1.5, volume: 1 }); return { meta: {}, quotes: [mk(3, 4), mk(3, 5), mk(4, 4), mk(4, 5), mk(4, 6)] }; };
  makeCache().clear(); const d = await mk(yf).candles("TCS", "NSE", "5m", "1d"); assert.equal(d.bars.length, 3, "only the last session"); assert.ok(yf.calls.includes("back:5")); assert.equal(d.clamped, false);
});
