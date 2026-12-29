const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const MODEL = "gemini-2.5-flash"; // change to any Gemini model available to your key

const SYSTEM = `You are a market-education assistant for Indian equity traders (NSE/BSE).
Explain price action, volume and order flow (delta, CVD) in plain language.
Give observations, key levels, bullish/bearish scenarios and risks. Never give guaranteed outcomes,
never say "buy" or "sell" as a directive, and end with: "Educational only, not investment advice."
Keep it under 250 words.`;

exports.analyzeChart = onCall(
  { region: "asia-south1", secrets: [GEMINI_API_KEY], timeoutSeconds: 60, maxInstances: 5 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Please log in.");
    const { symbol, candles, question } = req.data || {};
    if (typeof symbol !== "string" || !/^[A-Z0-9&-]{1,20}$/.test(symbol)) throw new HttpsError("invalid-argument", "Bad symbol.");
    if (typeof candles !== "string" || candles.length > 4000) throw new HttpsError("invalid-argument", "Bad candle data.");
    const q = typeof question === "string" ? question.slice(0, 300) : "";

    const prompt = `Symbol: ${symbol}\nRecent daily candles (O,H,L,C,Volume,Delta):\n${candles}\n\nUser question: ${q || "Give a general read of this setup."}`;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY.value() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
      }),
    });
    if (!r.ok) throw new HttpsError("internal", "Gemini request failed (" + r.status + ").");
    const j = await r.json();
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "No response.";
    return { text };
  }
);

// Explains WHY the rule-based engine produced a signal. It receives only a plain description of the signal; it has no access to
// orders, accounts or the engine, and its output is text for a human to read. It never decides or places anything.
const EXPLAIN_SYSTEM = `You explain the output of a rule-based paper-trading signal engine to a trader who is learning.
You are given the rules that passed or failed and a score breakdown. Explain in plain language why the engine produced this result,
what each score component means, and what could make the setup fail (risks). Do not predict price, do not say buy or sell as an
instruction, do not suggest sizes or orders, and do not claim the signal will work. Under 200 words. End with: "Educational only, paper trading, not investment advice."`;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
exports.explainSignal = onCall(
  { region: "asia-south1", secrets: [GEMINI_API_KEY], timeoutSeconds: 60, maxInstances: 3 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Please log in.");
    const s = req.data?.signal;
    if (!s || typeof s !== "object" || !["NIFTY", "BANKNIFTY"].includes(s.market) && !/^[A-Z0-9&-]{1,20}$/.test(String(s.market))) throw new HttpsError("invalid-argument", "Bad signal.");
    const reasons = Array.isArray(s.reasons) ? s.reasons.slice(0, 12).map((x) => String(x).slice(0, 200)) : [];
    const items = Array.isArray(s.scoreItems) ? s.scoreItems.slice(0, 8).map((i) => `${String(i.key).slice(0, 20)}: ${num(i.pts)}/${num(i.max)} - ${String(i.why).slice(0, 220)}`) : [];
    const facts = [`Market: ${String(s.market).slice(0, 20)}`, `Side: ${s.side === "short" ? "short" : "long"}`, `Status: ${String(s.status || "").slice(0, 20)}`, s.code ? `Blocked by: ${String(s.code).slice(0, 20)} - ${String(s.msg || "").slice(0, 200)}` : "", `Score: ${num(s.score)}`, `Volatility: ${String(s.volatility || "").slice(0, 20)}`, `Entry ${num(s.entry)}, stop ${num(s.stop)}, target ${num(s.target)}`].filter(Boolean);
    const prompt = `${facts.join("\n")}\nRules:\n${reasons.join("\n") || "(none)"}\nScore breakdown:\n${items.join("\n") || "(none)"}`;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY.value() }, body: JSON.stringify({ systemInstruction: { parts: [{ text: EXPLAIN_SYSTEM }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 500 } }) });
    if (!r.ok) throw new HttpsError("internal", "Gemini request failed (" + r.status + ").");
    const j = await r.json(); return { text: j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "No response." };
  }
);
