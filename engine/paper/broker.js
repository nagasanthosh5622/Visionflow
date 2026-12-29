// Paper broker: pure functions over a JSON account state. PAPER ONLY: nothing here talks to a real broker.
// Fills: entry at the NEXT candle's open plus adverse slippage; stop and target distances are kept from that fill, so the planned 1R risk
// and 2R reward survive overnight gaps. Stop exits get adverse slippage, targets fill at the limit. If a candle touches both stop and
// target the STOP is assumed to hit first (conservative). A gap through the stop fills at the open.
import { istDayKey } from "../risk/guard.js";
export const PAPER_ONLY = true;
export const newAccount = (equity, nowT = 0) => ({ v: 1, startEquity: equity, realised: 0, day: { key: istDayKey(nowT), startEquity: equity }, positions: {}, pending: {}, marks: {}, lastCandleT: {}, createdAt: nowT });
const dirOf = (side) => (side === "long" ? 1 : -1), mv = (m) => m;
export const unrealised = (a, markets) => Object.values(a.positions).reduce((s, p) => s + dirOf(p.side) * ((a.marks[p.market] ?? p.entry) - p.entry) * p.qty * (markets?.[p.market]?.pointValue ?? p.pointValue ?? 1), 0);
export const equityOf = (a, markets) => a.startEquity + a.realised + unrealised(a, markets);
export function rollDay(a, nowT, markets) { const k = istDayKey(nowT); if (k !== a.day.key) a.day = { key: k, startEquity: equityOf(a, markets) }; return a; }
const fee = (s, notional) => s.fees.perOrder + (notional * s.fees.taxPct) / 100;
export const openCount = (a) => Object.keys(a.positions).length + Object.keys(a.pending).length;
export const hasPositionOrOrder = (a, m) => !!(a.positions[m] || a.pending[m]);
/** Queue an accepted signal; it will fill on the next candle for that market. */
export function queueOrder(a, { id, signal, market }) {
  a.pending[market] = { id, market, side: signal.side, qty: signal.qty, lots: signal.lots, stopDistance: signal.stopDistance, rr: signal.rr, atr: signal.atr, afterT: signal.barCloseT, key: signal.key, score: signal.score ?? null, reasons: signal.reasons, plannedEntry: signal.entry, queuedAt: signal.barCloseT };
  return a;
}
export const cancelPending = (a, market) => { const p = a.pending[market]; delete a.pending[market]; return p; };
export function flattenAll(a, { cancel = true } = {}) { const out = []; if (cancel) for (const m of Object.keys(a.pending)) out.push(cancelPending(a, m)); for (const p of Object.values(a.positions)) p.flatten = true; return out; }
/** Feed one CLOSED candle for a market. Returns events: [{type:"entry"|"exit", ...}]. Idempotent per candle time. */
export function applyCandle(a, market, c, s, mk) {
  const ev = [], pv = mk.pointValue; if (c.t <= (a.lastCandleT[market] ?? -Infinity)) return ev; a.lastCandleT[market] = c.t; rollDay(a, c.t, { [market]: mk });
  const slip = (atr) => s.slippageAtr * atr, exit = (p, px, reason) => { const d = dirOf(p.side), gross = d * (px - p.entry) * p.qty * pv, fees = p.entryFee + fee(s, px * p.qty * pv), net = gross - fees, risk = p.stopDistance * p.qty * pv;
    delete a.positions[market]; a.realised += net; const t = { type: "exit", id: p.id + ":x", signalId: p.id, market, side: p.side, qty: p.qty, entry: p.entry, exit: px, stop: p.stop, target: p.target, reason, openT: p.openT, closeT: c.closeT ?? c.t, gross, fees, net, R: risk ? net / risk : 0, score: p.score, key: p.key }; ev.push(t); return t; };
  let fresh = false, pend = a.pending[market];
  if (pend && c.t >= pend.afterT) { const d = dirOf(pend.side), px = c.o + d * slip(pend.atr); delete a.pending[market];
    a.positions[market] = { id: pend.id, market, side: pend.side, qty: pend.qty, lots: pend.lots, entry: px, stopDistance: pend.stopDistance, stop: px - d * pend.stopDistance, target: px + d * pend.rr * pend.stopDistance, atr: pend.atr, openT: c.t, entryFee: fee(s, px * pend.qty * pv), pointValue: pv, score: pend.score, key: pend.key, reasons: pend.reasons };
    ev.push({ type: "entry", id: pend.id + ":e", signalId: pend.id, market, side: pend.side, qty: pend.qty, price: px, stop: a.positions[market].stop, target: a.positions[market].target, t: c.t }); fresh = true; }
  const p = a.positions[market];
  if (p) { const d = dirOf(p.side), hitStop = d > 0 ? c.l <= p.stop : c.h >= p.stop, hitTgt = d > 0 ? c.h >= p.target : c.l <= p.target;
    if (p.flatten && !fresh) exit(p, c.o - d * slip(p.atr), "kill_switch");
    else if (!fresh && (d > 0 ? c.o <= p.stop : c.o >= p.stop)) exit(p, c.o - d * slip(p.atr), "stop_gap");
    else if (!fresh && (d > 0 ? c.o >= p.target : c.o <= p.target)) exit(p, c.o, "target_gap");
    else if (hitStop) exit(p, p.stop - d * slip(p.atr), "stop");
    else if (hitTgt) exit(p, p.target, "target");
    else if (p.flatten) exit(p, c.c - d * slip(p.atr), "kill_switch"); }
  a.marks[market] = c.c; return ev;
}
