// Tiny SVG chart helpers (no dependencies).
let uid = 0;
export const nextId = (p = "g") => `${p}${++uid}`;
export function pts(values, w, h, pad = 4, lo = Math.min(...values), hi = Math.max(...values)) {
  const span = hi - lo || 1, n = values.length;
  return values.map((v, i) => [(i / (n - 1)) * w, pad + (1 - (v - lo) / span) * (h - pad * 2)]);
}
export const line = (p) => p.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join("");
export const area = (p, h) => line(p) + `L${p[p.length - 1][0].toFixed(1)} ${h}L0 ${h}Z`;
export function sparkline(values, { w = 120, h = 36, up = values[values.length - 1] >= values[0], fill = true } = {}) {
  const id = nextId("s"), p = pts(values, w, h), c = up ? "var(--up)" : "var(--down)";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>${fill ? `<path d="${area(p, h)}" fill="url(#${id})"/>` : ""}<path d="${line(p)}" fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
