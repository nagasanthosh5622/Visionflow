// Pre-trade risk checks. FAIL CLOSED: any missing or non-finite input rejects the trade.
export const istDayKey = (t) => Math.floor((t + 19800) / 86400);
/** account: { equity, dayStartEquity, openCount, hasPositionOrOrder(market) } */
export function checkRisk({ settings: s, killSwitch, account, market }) {
  const rej = (code, msg) => ({ ok: false, code, msg });
  if (killSwitch === true || s.killSwitch === true) return rej("KILL_SWITCH", "Kill switch is on: no new entries");
  if (killSwitch !== false && killSwitch !== undefined) return rej("STATE_UNAVAILABLE", "Kill switch state could not be read, so trading is halted");
  if (!account || ![account.equity, account.dayStartEquity, account.openCount].every(Number.isFinite) || account.dayStartEquity <= 0) return rej("STATE_UNAVAILABLE", "Account state is unavailable or invalid, so trading is halted");
  const dayPnl = account.equity - account.dayStartEquity, limit = (account.dayStartEquity * s.maxDailyLossPct) / 100;
  if (dayPnl <= -limit) return rej("DAILY_LOSS", `Daily loss limit reached: ${dayPnl.toFixed(0)} against a limit of -${limit.toFixed(0)} (${s.maxDailyLossPct}% of start-of-day equity)`);
  if (account.hasPositionOrOrder(market)) return rej("ALREADY_OPEN", `There is already an open position or pending order in ${market}`);
  if (account.openCount >= s.maxOpenPositions) return rej("MAX_OPEN", `Maximum open positions reached (${account.openCount} of ${s.maxOpenPositions}, pending orders included)`);
  return { ok: true, dayPnl, limit };
}
