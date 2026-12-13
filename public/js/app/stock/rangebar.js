import { num } from "../ui.js";
// Gradient low-high bar with a pin at `px`. center = optional label above (e.g. % change).
export function rangeBar({ lo, hi, px, lowLabel, highLabel, center, centerClass = "" }) {
  const ok = Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && Number.isFinite(px), f = ok ? Math.min(1, Math.max(0, (px - lo) / (hi - lo))) : 0.5;
  return `<div class="rb"><div class="rb-t"><span>${lowLabel ?? ""}</span><b class="num ${centerClass}">${center ?? ""}</b><span>${highLabel ?? ""}</span></div><div class="rb-bar"><i class="pin" style="left:${(f * 100).toFixed(1)}%"></i></div><div class="rb-v num"><span>${num(lo)}</span><span>${num(hi)}</span></div></div>`;
}
