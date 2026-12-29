// One evaluation pass for all configured markets. Called by the worker on a timer and by /api/engine/evaluate.
// Idempotent: re-running it for the same closed candle changes nothing (candle dedupe + signal id dedupe).
import { buildTF, buildDaily, closedOnly } from "./core/tf.js";
import { run } from "./core/pipeline.js";
import { signedHeaders } from "./security/sign.js";
import { buildPayload } from "./webhook.js";
import { withRetry } from "./retry.js";
/**
 * fetchBars(market, kind) -> lower-timeframe bars [{t,o,h,l,c,v}]  (kind "intraday" = 60m, "daily" = 1d)
 * deliver: optional (payloadString, headers) => Promise<{status}>; when absent the signal goes straight to the in-process executor.
 */
export async function tick({ executor, settings, markets, marketIds, fetchBars, now = Math.floor(Date.now() / 1000), log, secret, deliver, retry = {} }) {
  const report = [];
  for (const id of marketIds) {
    const mk = markets[id], r = { market: id, newCandles: 0, signal: null, error: null };
    try {
      const [intraday, dailyBars] = await Promise.all([fetchBars(id, "intraday"), fetchBars(id, "daily")]);
      const tf = buildTF(intraday, { ...mk.session, tfMin: settings.timeframeMin }, now), closed = closedOnly(tf), daily = buildDaily(intraday.length ? intraday : dailyBars, mk.session, now);
      const dayCandles = dailyBars.length ? dailyBars.map((b) => ({ t: b.t, closeT: b.closeT ?? b.t + 86400, o: b.o, h: b.h, l: b.l, c: b.c, complete: (b.closeT ?? b.t + 86400) <= now })) : daily;
      if (!closed.length) { report.push(r); continue; }
      const acct = await executor.store.get("account", "main"), last = acct?.lastCandleT?.[id] ?? -Infinity, fresh = closed.filter((c) => c.t > last).slice(-6);
      for (const c of fresh) { await executor.onCandle(id, c, c.closeT); r.newCandles++; }
      const status = (await executor.store.get("status", "eval_" + id)) || {}, lastClosed = closed.at(-1);
      if (status.barCloseT !== lastClosed.closeT) {
        const d = run(closed, dayCandles, settings, mk, { marketId: id }), at = lastClosed.closeT;
        if (d?.fired && d.signal.barCloseT === at) {
          r.signal = d.key; const payload = buildPayload(d.signal);
          if (deliver) { const raw = JSON.stringify(payload), res = await withRetry(() => deliver(raw, signedHeaders(secret, raw, now)), retry); r.delivery = { ok: !res.gaveUp && res.status < 300, attempts: res.attempts }; if (res.gaveUp || res.status >= 300) throw new Error("webhook delivery failed after " + res.attempts + " attempts"); }
          else r.result = (await executor.handleSignal(d.signal, { now })).status;
        } else if (d && !d.fired) { r.blocked = d.blocked; await executor.store.set("journal", `${d.key}:b`, { id: `${d.key}:b`, type: "blocked", at, createdAt: at, market: id, side: d.side, key: d.key, code: d.blocked.code, msg: d.blocked.msg, volatility: d.volatility?.label ?? null }); }
        await executor.store.set("status", "eval_" + id, { barCloseT: at, evaluatedAt: now });
      }
    } catch (e) { r.error = e.message; log?.error("tick failed", { market: id, err: e.message }); }
    report.push(r);
  }
  await executor.store.set("status", "worker", { lastTick: now, ok: report.every((x) => !x.error), createdAt: now }).catch(() => {});
  return report;
}
