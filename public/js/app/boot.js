// Shared start-up for app pages: Firebase (same config/auth as before), auth gate, theme, stores.
import { firebaseConfig, FUNCTIONS_REGION } from "../firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import * as FS from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { Lists } from "./store.js";

const root = document.documentElement;
export const theme = {
  init() { try { const t = localStorage.getItem("ol-theme"); if (t) root.dataset.theme = t; } catch {} if (!root.dataset.theme) root.dataset.theme = "dark"; },
  get() { return root.dataset.theme === "light" ? "light" : "dark"; },
  toggle() { const n = theme.get() === "light" ? "dark" : "light"; root.dataset.theme = n; try { localStorage.setItem("ol-theme", n); } catch {} document.dispatchEvent(new CustomEvent("themechange", { detail: n })); return n; },
};
theme.init();

// Resolves { user, db, fs, lists, functions, logout }. Redirects to login.html when signed out (same as the old dashboard).
export function boot({ guest = false } = {}) {
  return new Promise((resolve) => {
    let app, auth, db = null;
    try { app = initializeApp(firebaseConfig); auth = getAuth(app); db = FS.getFirestore(app); } catch (e) { console.error(e); if (guest) return resolve(ctx(null)); return location.replace("login.html"); }
    const ctx = (user) => ({ user, db, fs: FS, app, FUNCTIONS_REGION, lists: new Lists({ db: user ? db : null, uid: user ? user.uid : "guest", fs: FS }), logout: async () => { try { await signOut(auth); } catch {} location.replace("login.html"); } });
    let done = false; onAuthStateChanged(auth, (u) => { if (done) return; if (!u && !guest) return location.replace("login.html"); done = true; resolve(ctx(u)); });
  });
}
