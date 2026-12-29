// Storage interface used by the engine. All state lives behind these five calls so the same logic runs on memory (tests, dev) and Firestore.
//   createIfAbsent(col, id, doc) -> boolean   atomic: exactly one concurrent caller gets true  (this is what stops duplicate orders)
//   get(col, id) / set(col, id, doc) / update(col, id, patch) / list(col, {limit})
//   transact(col, id, fn)        fn(current|null) -> {next, out}; runs atomically; returns out
export class MemoryStore {
  constructor() { this.d = new Map(); this.q = Promise.resolve(); this.failing = false; }
  k(c, i) { return c + "/" + i; }
  clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  chk() { if (this.failing) throw new Error("store unavailable"); }
  async createIfAbsent(c, i, doc) { this.chk(); if (this.d.has(this.k(c, i))) return false; this.d.set(this.k(c, i), this.clone(doc)); return true; }
  async get(c, i) { this.chk(); return this.clone(this.d.get(this.k(c, i))) ?? null; }
  async set(c, i, doc) { this.chk(); this.d.set(this.k(c, i), this.clone(doc)); }
  async update(c, i, p) { this.chk(); const cur = this.d.get(this.k(c, i)); if (!cur) throw new Error("not found: " + this.k(c, i)); this.d.set(this.k(c, i), { ...cur, ...this.clone(p) }); }
  async list(c, { limit = 100 } = {}) { this.chk(); return [...this.d.entries()].filter(([k]) => k.startsWith(c + "/")).slice(-limit).map(([k, v]) => ({ id: k.slice(c.length + 1), ...this.clone(v) })); }
  transact(c, i, fn) { const run = async () => { this.chk(); const { next, out } = await fn(this.clone(this.d.get(this.k(c, i))) ?? null); if (next !== undefined) this.d.set(this.k(c, i), this.clone(next)); return out; }; const p = this.q.then(run, run); this.q = p.catch(() => {}); return p; }
}
/** Firestore (firebase-admin) implementation. Data lives under users/{ownerUid}/engine_<collection>/{id}; security rules make these read-only for the browser. */
export class FirestoreStore {
  constructor(db, ownerUid) { if (!ownerUid) throw new Error("ENGINE_OWNER_UID is required"); this.db = db; this.root = `users/${ownerUid}`; }
  js(x) { return JSON.parse(JSON.stringify(x)); } // Firestore rejects undefined; NaN/Infinity become null
  ref(c, i) { return this.db.doc(`${this.root}/engine_${c}/${i}`); }
  async createIfAbsent(c, i, doc) { try { await this.ref(c, i).create(this.js(doc)); return true; } catch (e) { if (e.code === 6 || /already exists/i.test(e.message || "")) return false; throw e; } }
  async get(c, i) { const s = await this.ref(c, i).get(); return s.exists ? s.data() : null; }
  async set(c, i, doc) { await this.ref(c, i).set(this.js(doc)); }
  async update(c, i, p) { await this.ref(c, i).update(this.js(p)); }
  async list(c, { limit = 100 } = {}) { const s = await this.db.collection(`${this.root}/engine_${c}`).orderBy("createdAt", "desc").limit(limit).get(); return s.docs.map((d) => ({ id: d.id, ...d.data() })); }
  transact(c, i, fn) { return this.db.runTransaction(async (tx) => { const r = this.ref(c, i), s = await tx.get(r), { next, out } = await fn(s.exists ? s.data() : null); if (next !== undefined) tx.set(r, this.js(next)); return out; }); }
}
