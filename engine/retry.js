// Delivery with retries: exponential backoff + jitter, SAME signal id on every attempt (the receiver dedupes).
// Retries transient failures (network errors, 408/425/429/5xx); never retries 4xx (bad signature, bad payload) because repeating cannot fix them.
export const transient = (status) => status === undefined || status === 408 || status === 425 || status === 429 || status >= 500;
export async function withRetry(fn, { attempts = 5, baseMs = 500, maxMs = 15000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rand = Math.random, onRetry = () => {} } = {}) {
  let last;
  for (let n = 1; n <= attempts; n++) {
    try { const r = await fn(n); if (!r || !transient(r.status)) return { ...r, attempts: n }; last = r; } catch (e) { last = { status: undefined, error: e.message }; }
    if (n < attempts) { const wait = Math.min(maxMs, baseMs * 2 ** (n - 1)) * (0.5 + rand() / 2); onRetry({ attempt: n, wait, last }); await sleep(wait); }
  }
  return { ok: false, gaveUp: true, attempts, last };
}
