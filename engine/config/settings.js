// Engine settings: defaults, env overrides and validation. Secrets are never stored here (see .env.example).
export const DEFAULTS = Object.freeze({
  timeframeMin: 240, emaFast: 10, emaSlow: 30, atrLen: 14,
  convictionAtr: 0.35, gapAtr: 2.25, stopAtr: 1.4, rr: 2,
  equity: 1000000, riskPct: 1,
  // phase 2
  dailyConfirm: true, volLen: 100, minScore: 60, blackouts: [],
  // phase 3
  maxDailyLossPct: 3, maxOpenPositions: 2, killSwitch: false,
  // costs for the paper broker and backtests
  fees: { perOrder: 20, taxPct: 0.0125 /* % of turnover, futures round-trip style estimate */ }, slippageAtr: 0.05,
  version: "1",
});
const rules = {
  timeframeMin: [(v) => Number.isInteger(v) && v >= 5 && v <= 1440, "integer minutes 5..1440"], emaFast: [(v) => Number.isInteger(v) && v >= 2, "integer >= 2"], emaSlow: [(v) => Number.isInteger(v) && v >= 3, "integer >= 3"], atrLen: [(v) => Number.isInteger(v) && v >= 2, "integer >= 2"],
  convictionAtr: [(v) => v >= 0 && v <= 5, "0..5"], gapAtr: [(v) => v > 0 && v <= 20, "0..20"], stopAtr: [(v) => v > 0 && v <= 10, "0..10"], rr: [(v) => v > 0 && v <= 10, "0..10"],
  equity: [(v) => v > 0, "> 0"], riskPct: [(v) => v > 0 && v <= 5, "0..5 (percent of equity)"],
};
/** Merge user settings over defaults and validate. Throws with every problem listed. */
export function makeSettings(user = {}) {
  const s = { ...DEFAULTS, ...user, fees: { ...DEFAULTS.fees, ...(user.fees || {}) } }, bad = [];
  for (const [k, [ok, msg]] of Object.entries(rules)) if (typeof s[k] !== "number" || !Number.isFinite(s[k]) || !ok(s[k])) bad.push(`${k}: ${msg}`);
  if (s.emaFast >= s.emaSlow) bad.push("emaFast must be smaller than emaSlow");
  if (bad.length) throw new Error("Invalid settings: " + bad.join("; "));
  return Object.freeze(s);
}
/** Read overrides from environment variables (ENGINE_RISK_PCT=0.5 ...). */
export function settingsFromEnv(env = {}) {
  const n = (k) => (env[k] !== undefined && env[k] !== "" ? Number(env[k]) : undefined), o = {};
  for (const [k, e] of [["equity", "ENGINE_EQUITY"], ["riskPct", "ENGINE_RISK_PCT"], ["stopAtr", "ENGINE_STOP_ATR"], ["rr", "ENGINE_RR"], ["maxDailyLossPct", "ENGINE_MAX_DAILY_LOSS_PCT"], ["maxOpenPositions", "ENGINE_MAX_OPEN"], ["minScore", "ENGINE_MIN_SCORE"]]) { const v = n(e); if (v !== undefined) o[k] = v; }
  if (env.ENGINE_KILL_SWITCH === "1" || env.ENGINE_KILL_SWITCH === "true") o.killSwitch = true;
  return makeSettings(o);
}
