// Self-contained indicators with TradingView (Pine) seeding: EMA and Wilder RMA start from the SMA of the first n values,
// so values match a chart. NaN until enough bars exist.
export function ema(x, n) { const out = new Array(x.length).fill(NaN), k = 2 / (n + 1); let prev = NaN;
  for (let i = 0; i < x.length; i++) { if (i === n - 1) { let s = 0; for (let j = 0; j < n; j++) s += x[j]; prev = s / n; out[i] = prev; } else if (i >= n) { prev = x[i] * k + prev * (1 - k); out[i] = prev; } } return out; }
export function rma(x, n) { const out = new Array(x.length).fill(NaN); let prev = NaN;
  for (let i = 0; i < x.length; i++) { if (i === n - 1) { let s = 0; for (let j = 0; j < n; j++) s += x[j]; prev = s / n; out[i] = prev; } else if (i >= n) { prev = (prev * (n - 1) + x[i]) / n; out[i] = prev; } } return out; }
export const trueRange = (b) => b.map((x, i) => (i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c))));
export const atr = (b, n = 14) => rma(trueRange(b), n);
export const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
