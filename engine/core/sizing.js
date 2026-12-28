/** size = (equity x risk%) / (stop distance x point value), rounded DOWN to a whole lot. Rejects when that is zero. */
export function positionSize({ equity, riskPct, stopDistance, pointValue, lotSize }) {
  const bad = (m) => ({ ok: false, qty: 0, lots: 0, reason: m });
  if (![equity, riskPct, stopDistance, pointValue, lotSize].every((v) => Number.isFinite(v) && v > 0)) return bad("invalid sizing input");
  const riskAmount = (equity * riskPct) / 100, raw = riskAmount / (stopDistance * pointValue), lots = Math.floor(raw / lotSize + 1e-9);
  const oneLotRisk = stopDistance * pointValue * lotSize;
  if (lots < 1) return { ok: false, qty: 0, lots: 0, riskAmount, oneLotRisk, reason: `Rejected: risk budget ₹${riskAmount.toFixed(0)} is below the ₹${oneLotRisk.toFixed(0)} risked by one lot` };
  return { ok: true, lots, qty: lots * lotSize, riskAmount, actualRisk: lots * oneLotRisk, oneLotRisk, reason: null };
}
