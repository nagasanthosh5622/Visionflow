// Loads yahoo-finance2 whether it exports a ready instance (v2) or a class to instantiate (v3).
let inst = null;
export async function getYahoo() {
  if (inst) return inst;
  const mod = await import("yahoo-finance2"); const d = mod.default ?? mod;
  inst = typeof d === "function" ? new d({ suppressNotices: ["yahooSurvey", "ripHistorical"] }) : d;
  try { inst.suppressNotices?.(["yahooSurvey", "ripHistorical"]); } catch {}
  return inst;
}
