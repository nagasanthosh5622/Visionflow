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
