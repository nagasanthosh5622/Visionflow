// Market definitions. EDIT THESE: NSE revises lot sizes from time to time, so confirm them against the current NSE contract list.
// pointValue = rupees per index point per unit (1 for index futures quoted in points; lotSize units make one lot).
export const MARKETS = {
  NIFTY: { name: "Nifty 50 futures", yahoo: "^NSEI", pointValue: 1, lotSize: 75, session: { open: "09:15", close: "15:30" }, tickSize: 0.05, hasVolume: false },
  BANKNIFTY: { name: "Bank Nifty futures", yahoo: "^NSEBANK", pointValue: 1, lotSize: 30, session: { open: "09:15", close: "15:30" }, tickSize: 0.05, hasVolume: false },
};
export const DEFAULT_MARKETS = ["NIFTY", "BANKNIFTY"];
