// Orchestrates one signal -> risk checks -> paper order, and candle -> position management. Idempotent and fail-closed.
import { signalId } from "./security/sign.js";
import { checkRisk } from "./risk/guard.js";
import { newAccount, queueOrder, applyCandle, rollDay, equityOf, openCount, hasPositionOrOrder, flattenAll, PAPER_ONLY } from "./paper/broker.js";
import { nullLogger } from "./log.js";
export class Executor {
  constructor({ store, settings, markets, logger = nullLogger, envKill = false }) { if (!PAPER_ONLY) throw new Error("paper trading only"); Object.assign(this, { store, s: settings, markets, log: logger, envKill }); }
  /** true = halted, false = running, anything else = unreadable (fails closed in checkRisk) */
  async killState() { if (this.envKill) return true; try { const c = await this.store.get("control", "main"); return c?.killSwitch === true; } catch (e) { this.log.error("kill switch unreadable", { err: e.message }); return "unreadable"; } }
  async handleSignal(signal, { now = Math.floor(Date.now() / 1000), mode = "paper" } = {}) {
    if (mode !== "paper") return { status: "rejected", code: "PAPER_ONLY", msg: "Only paper trading is supported" };
    const id = signalId(signal.key), log = this.log.child({ signalId: id, market: signal.market });
    if (!this.markets[signal.market]) return { status: "rejected", code: "UNKNOWN_MARKET", msg: `Unknown market ${signal.market}` };
    const created = await this.store.createIfAbsent("signals", id, { id, key: signal.key, market: signal.market, status: "received", signal, createdAt: now });
    if (!created) { log.info("duplicate signal ignored"); return { status: "duplicate", id }; }
    const kill = await this.killState();
    const out = await this.store.transact("account", "main", async (cur) => {
      const a = cur || newAccount(this.s.equity, now), mk = this.markets; rollDay(a, now, mk);
      const verdict = checkRisk({ settings: this.s, killSwitch: kill, market: signal.market, account: { equity: equityOf(a, mk), dayStartEquity: a.day.startEquity, openCount: openCount(a), hasPositionOrOrder: (m) => hasPositionOrOrder(a, m) } });
      if (!verdict.ok) return { next: a, out: { status: "rejected", id, code: verdict.code, msg: verdict.msg } };
      queueOrder(a, { id, signal, market: signal.market }); return { next: a, out: { status: "accepted", id } };
    });
    await this.store.update("signals", id, { status: out.status, code: out.code ?? null, msg: out.msg ?? null, decidedAt: now });
    await this.store.set("journal", id + ":s", { id: id + ":s", type: "signal", at: now, createdAt: now, status: out.status, code: out.code ?? null, msg: out.msg ?? null, market: signal.market, side: signal.side, key: signal.key, score: signal.score ?? null, entry: signal.entry, stop: signal.stop, target: signal.target, qty: signal.qty, reasons: signal.reasons, scoreItems: signal.scoreItems ?? null, volatility: signal.volatility ?? null });
    log.info("signal " + out.status, { code: out.code }); return out;
  }
  /** Manage positions with a closed candle. Safe to call twice with the same candle. */
  async onCandle(market, candle, now = candle.closeT ?? candle.t) {
    const mk = this.markets[market]; if (!mk) throw new Error("unknown market " + market);
    const events = await this.store.transact("account", "main", async (cur) => { const a = cur || newAccount(this.s.equity, now); const ev = applyCandle(a, market, candle, this.s, mk); return { next: a, out: ev }; });
    for (const e of events) { if (e.type === "exit") await this.store.createIfAbsent("journal", e.id, { ...e, at: e.closeT, createdAt: e.closeT }); else await this.store.createIfAbsent("journal", e.id, { ...e, at: e.t, createdAt: e.t }); this.log.info("paper " + e.type, { market, id: e.id, net: e.net, R: e.R, reason: e.reason }); }
    return events;
  }
  /** Turn the kill switch on or off. `flatten` also cancels pending orders and exits open positions at the next candle. */
  async setKill(on, { flatten = false, by = "system", now = Math.floor(Date.now() / 1000) } = {}) {
    await this.store.set("control", "main", { killSwitch: !!on, flatten: !!(on && flatten), by, at: now }); if (on && flatten) await this.store.transact("account", "main", async (cur) => { if (!cur) return { out: 0 }; const x = flattenAll(cur); return { next: cur, out: x.length }; });
    this.log.warn("kill switch " + (on ? "ON" : "OFF"), { by, flatten }); return { killSwitch: !!on };
  }
  async account() { const a = await this.store.get("account", "main"); return a ? { ...a, equity: equityOf(a, this.markets) } : null; }
}
