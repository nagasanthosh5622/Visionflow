// Market Lab persistence: chart layouts, indicator presets, screener filters and drawings.
// Stored per user in Firestore at users/{uid}/ml_{kind}/{id}. If Firestore refuses (rules not deployed yet, offline), it
// falls back to this browser's localStorage so nothing is lost, and says so via `mode`.
export class Store {
  constructor({ db, uid, fs }) { this.db = db; this.uid = uid; this.fs = fs; this.mode = db ? "cloud" : "local"; this.listeners = new Set(); }
  note(mode, err) { if (mode !== this.mode) { this.mode = mode; this.err = err && (err.code || err.message); this.listeners.forEach((f) => f(mode)); } }
  onMode(f) { this.listeners.add(f); }
  lk(kind) { return `ml:${this.uid}:${kind}`; }
  lread(kind) { try { return JSON.parse(localStorage.getItem(this.lk(kind)) || "[]"); } catch { return []; } }
  lwrite(kind, arr) { try { localStorage.setItem(this.lk(kind), JSON.stringify(arr)); } catch {} }
  col(kind) { return this.fs.collection(this.db, "users", this.uid, "ml_" + kind); }
  async list(kind) {
    if (this.db) {
      try {
        const snap = await this.fs.getDocs(this.col(kind)); this.note("cloud");
        return snap.docs.map((d) => { const x = d.data(); return { id: d.id, name: x.name, updatedAt: x.updatedAt, data: JSON.parse(x.data) }; }).sort((a, b) => b.updatedAt - a.updatedAt);
      } catch (e) { this.note("local", e); }
    }
    return this.lread(kind).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async save(kind, name, data, id = null) {
    id = id || (name || "item").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 60) + "-" + Date.now().toString(36);
    const rec = { id, name: String(name).slice(0, 80), updatedAt: Date.now(), data };
    const json = JSON.stringify(data); if (json.length > 50000) throw new Error("Too large to save");
    if (this.db) {
      try { await this.fs.setDoc(this.fs.doc(this.db, "users", this.uid, "ml_" + kind, id), { name: rec.name, kind, data: json, updatedAt: rec.updatedAt }); this.note("cloud"); return rec; }
      catch (e) { this.note("local", e); }
    }
    const arr = this.lread(kind).filter((x) => x.id !== id); arr.push(rec); this.lwrite(kind, arr); return rec;
  }
  async remove(kind, id) {
    if (this.db) { try { await this.fs.deleteDoc(this.fs.doc(this.db, "users", this.uid, "ml_" + kind, id)); this.note("cloud"); } catch (e) { this.note("local", e); } }
    this.lwrite(kind, this.lread(kind).filter((x) => x.id !== id));
  }
}
