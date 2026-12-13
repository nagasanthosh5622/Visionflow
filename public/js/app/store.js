// Watchlist (Firestore users/{uid}/watchlist/{SYMBOL}, localStorage fallback) and recent searches (localStorage only).
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
export class Lists {
  constructor({ db, uid, fs }) { this.db = db; this.uid = uid; this.fs = fs; this.mode = db ? "cloud" : "local"; this.err = ""; this.cache = null; this.subs = new Set(); }
  onChange(f) { this.subs.add(f); return () => this.subs.delete(f); }
  _emit() { this.subs.forEach((f) => f(this.cache)); }
  get key() { return `ol:${this.uid}:watchlist`; }
  async list() {
    if (this.cache) return this.cache;
    if (this.db) { try { const { collection, getDocs } = this.fs, s = await getDocs(collection(this.db, "users", this.uid, "watchlist")); this.cache = s.docs.map((d) => d.data()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)); this.mode = "cloud"; return this.cache; } catch (e) { this.mode = "local"; this.err = e.code || e.message; } }
    this.cache = ls.get(this.key, []); return this.cache;
  }
  async has(sym) { return (await this.list()).some((x) => x.symbol === sym); }
  async add(item) {
    const it = { symbol: item.symbol, exchange: item.exchange || "NSE", name: String(item.name || item.symbol).slice(0, 80), addedAt: Date.now() }; await this.list();
    this.cache = [it, ...this.cache.filter((x) => x.symbol !== it.symbol)];
    if (this.mode === "cloud") { try { const { doc, setDoc } = this.fs; await setDoc(doc(this.db, "users", this.uid, "watchlist", it.symbol), it); } catch (e) { this.mode = "local"; this.err = e.code || e.message; } }
    if (this.mode === "local") ls.set(this.key, this.cache); this._emit(); return it;
  }
  async remove(sym) {
    await this.list(); this.cache = this.cache.filter((x) => x.symbol !== sym);
    if (this.mode === "cloud") { try { const { doc, deleteDoc } = this.fs; await deleteDoc(doc(this.db, "users", this.uid, "watchlist", sym)); } catch (e) { this.mode = "local"; this.err = e.code || e.message; } }
    if (this.mode === "local") ls.set(this.key, this.cache); this._emit();
  }
  async toggle(item) { return (await this.has(item.symbol)) ? (await this.remove(item.symbol), false) : (await this.add(item), true); }
}
export const recents = { list: () => ls.get("ol:recent", []), add(x) { const l = [x, ...recents.list().filter((r) => r.sym !== x.sym)].slice(0, 8); ls.set("ol:recent", l); }, clear() { ls.set("ol:recent", []); } };
