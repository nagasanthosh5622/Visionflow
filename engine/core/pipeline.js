// Full decision pipeline: core rules (phase 1) -> daily trend -> blackout -> score threshold. Each blocked decision says why.
import { series, judge, signalKey } from "./signal.js";
import { closedOnly } from "./tf.js";
import { dailyTrendSeries, dailyCheck, volatility, blackoutCheck } from "./filters.js";
import { scoreSignal } from "./score.js";
export function run(rawCandles, rawDaily, s, market, { marketId = "MKT", equity = s.equity, all = false } = {}) {
  const candles = closedOnly(rawCandles); if (candles.length < s.emaSlow + 2) return all ? [] : null;
  const ind = series(candles, s), vols = volatility(candles, s, ind.atr), ds = dailyTrendSeries(rawDaily || [], s), out = [];
  for (let i = all ? 1 : candles.length - 1; i < candles.length; i++) {
    const d = judge(candles, ind, i, s, market, equity); if (!d) continue; d.market = marketId; d.index = i; d.key = signalKey(marketId, s.timeframeMin, d.barCloseT, d.side); d.volatility = vols[i];
    const gap = Math.abs(candles[i].o - candles[i - 1].c), block = (code, msg) => { d.fired = false; d.blocked = { code, msg }; delete d.signal; };
    if (d.fired) {
      const daily = dailyCheck(ds, d.side, d.barCloseT, s.dailyMode), bo = blackoutCheck(s.blackouts, d.barCloseT, s.timeframeMin);
      d.filters = { daily, blackout: bo };
      if (!daily.ok) block("DAILY", daily.msg); else if (!bo.ok) block("BLACKOUT", bo.msg);
      else { const sg = d.signal, sc = scoreSignal({ side: d.side, candle: candles[i], emaS: ind.emaS[i], emaSlope5: i >= 5 ? ind.emaS[i] - ind.emaS[i - 5] : 0, atr: ind.atr[i], gapAtr: gap / ind.atr[i - 1], gapAtrLimit: s.gapAtr, convictionAtr: s.convictionAtr, daily, vol: vols[i], size: sg.size, budget: (equity * s.riskPct) / 100 });
        d.score = sc.score; d.scoreItems = sc.items; d.scoreNote = sc.note; if (sc.score < s.minScore) block("SCORE", `Score ${sc.score} is below the minimum ${s.minScore}`); else { sg.key = d.key; sg.market = marketId; sg.score = sc.score; sg.scoreItems = sc.items; sg.volatility = vols[i].label; sg.filters = d.filters; sg.reasons = [...sg.reasons, daily.msg, `Volatility: ${vols[i].label}`]; } }
    }
    out.push(d);
  }
  return all ? out : out[0] || null;
}
