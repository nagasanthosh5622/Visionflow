// Structured JSON logging with redaction. One JSON object per line: {ts, level, msg, ...fields}.
const SECRET = /secret|signature|authorization|token|password|private_key|api[-_]?key/i, LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const clean = (v, d = 0) => (d > 4 ? "[deep]" : Array.isArray(v) ? v.slice(0, 50).map((x) => clean(x, d + 1)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) ? "[redacted]" : clean(x, d + 1)])) : typeof v === "string" && v.length > 500 ? v.slice(0, 500) + "…" : v);
export function makeLogger({ level = "info", sink = (l) => process.stdout.write(l + "\n"), base = {}, now = () => new Date() } = {}) {
  const min = LEVELS[level] ?? 20, emit = (lv, msg, f) => { if (LEVELS[lv] < min) return; sink(JSON.stringify({ ts: now().toISOString(), level: lv, msg, ...base, ...clean(f || {}) })); };
  return { debug: (m, f) => emit("debug", m, f), info: (m, f) => emit("info", m, f), warn: (m, f) => emit("warn", m, f), error: (m, f) => emit("error", m, f), child: (extra) => makeLogger({ level, sink, base: { ...base, ...extra }, now }) };
}
export const nullLogger = makeLogger({ sink: () => {} });
