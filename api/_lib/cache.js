// Two-level cache: per-instance memory + optional Firestore (one doc per key) when FIREBASE_SERVICE_ACCOUNT_JSON is set.
// Without that env var it is memory only; the routes also send s-maxage headers so Vercel's CDN caches responses too.
const mem = new Map();
let fsPromise = null;
async function firestore() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return null;
  if (!fsPromise) fsPromise = (async () => {
    const { initializeApp, getApps, cert } = await import("firebase-admin/app"); const { getFirestore } = await import("firebase-admin/firestore");
    const app = getApps()[0] || initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) });
    return getFirestore(app);
  })().catch(() => null);
  return fsPromise;
}
const docId = (k) => "c_" + k.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 140);
export function makeCache({ now = () => Date.now(), useFirestore = true } = {}) {
  return {
    async get(key, ttlMs, load) {
      const t = now(), m = mem.get(key); if (m && t - m.t < ttlMs) return m.v;
      let db = null; if (useFirestore) { try { db = await firestore(); } catch { db = null; } }
      if (db) { try { const s = await db.collection("mktcache").doc(docId(key)).get(); if (s.exists) { const d = s.data(); if (t - d.t < ttlMs) { const v = JSON.parse(d.json); mem.set(key, { t: d.t, v }); return v; } } } catch {} }
      const v = await load(); mem.set(key, { t, v });
      if (db) { try { await db.collection("mktcache").doc(docId(key)).set({ t, json: JSON.stringify(v).slice(0, 900000) }); } catch {} }
      return v;
    },
    clear() { mem.clear(); },
  };
}
