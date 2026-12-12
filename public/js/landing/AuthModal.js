// Auth modal. Firebase is loaded lazily from the same gstatic URLs/config the rest of the app uses.
import { firebaseConfig } from "../firebase-config.js";
const V = "10.14.1", G = `https://www.gstatic.com/firebasejs/${V}/`;
const NICE = { "auth/invalid-credential": "Wrong email or password.", "auth/email-already-in-use": "That email is already registered. Try logging in.", "auth/weak-password": "Password must be at least 6 characters.",
  "auth/invalid-email": "Enter a valid email.", "auth/too-many-requests": "Too many attempts. Try again later.", "auth/popup-closed-by-user": "Google sign-in was cancelled.",
  "auth/unauthorized-domain": "This website's domain is not authorised in Firebase yet (Authentication > Settings > Authorized domains).",
  "auth/configuration-not-found": "Sign-in is not switched on for this project yet (Firebase console > Authentication > Get started).",
  "auth/operation-not-allowed": "This sign-in method is not enabled in Firebase (Authentication > Sign-in method).", "auth/network-request-failed": "Network problem. Check your connection." };
export function AuthModal({ onUser } = {}) {
  const el = document.createElement("div"); el.className = "modal"; el.hidden = true; let mode = "login", fb = null;
  el.innerHTML = `<div class="scrim"></div><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="am-t"><button class="x" aria-label="Close">✕</button>
    <h2 id="am-t">Welcome to OrderLens</h2><div class="seg2" role="tablist"><button data-m="login" role="tab">Log in</button><button data-m="signup" role="tab">Sign up</button></div>
    <form novalidate><div id="nw"><label for="am-n">Name</label><input id="am-n" autocomplete="name" placeholder="Your name"></div>
      <label for="am-e">Email</label><input id="am-e" type="email" autocomplete="email" placeholder="you@example.com"><label for="am-p">Password</label><input id="am-p" type="password" minlength="6" placeholder="At least 6 characters">
      <button class="btn-p wide" id="go" type="submit">Log in</button></form><div class="or"><span>or</span></div><button class="btn-o wide" id="gg" type="button">Continue with Google</button>
    <p class="fp"><a href="#" id="fg">Forgot password?</a></p><div class="alert" id="al" role="alert" hidden></div></div>`;
  const $ = (s) => el.querySelector(s), say = (t, ok) => { const a = $("#al"); a.hidden = !t; a.textContent = t || ""; a.className = "alert" + (ok ? " ok" : ""); };
  const nice = (e) => NICE[e.code] || e.message || "Something went wrong.";
  const setMode = (m) => { mode = m; el.querySelectorAll(".seg2 button").forEach((b) => b.classList.toggle("on", b.dataset.m === m)); $("#nw").hidden = m !== "signup"; $("#go").textContent = m === "signup" ? "Create free account" : "Log in"; $("#am-p").autocomplete = m === "signup" ? "new-password" : "current-password"; say(""); };
  async function load() {
    if (fb) return fb;
    const [{ initializeApp, getApps }, A] = await Promise.all([import(G + "firebase-app.js"), import(G + "firebase-auth.js")]);
    const app = getApps()[0] || initializeApp(firebaseConfig); return (fb = { A, auth: A.getAuth(app) });
  }
  let last = null;
  el.open = (m = "login") => { last = document.activeElement; setMode(m); el.hidden = false; document.body.classList.add("lock"); setTimeout(() => $(m === "signup" ? "#am-n" : "#am-e").focus(), 30); load().catch(() => {}); };
  el.close = () => { el.hidden = true; document.body.classList.remove("lock"); last && last.focus && last.focus(); };
  $(".x").onclick = el.close; $(".scrim").onclick = el.close;
  el.addEventListener("keydown", (e) => { if (e.key === "Escape") el.close(); if (e.key === "Tab") { const f = [...el.querySelectorAll("button,input,a")].filter((x) => !x.closest("[hidden]") && !x.disabled); const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } } });
  el.querySelectorAll(".seg2 button").forEach((b) => (b.onclick = () => setMode(b.dataset.m)));
  const done = () => location.assign("app.html");
  $("form").onsubmit = async (ev) => {
    ev.preventDefault(); const email = $("#am-e").value.trim(), pw = $("#am-p").value; if (!email || pw.length < 6) return say("Enter your email and a password (6+ characters).");
    $("#go").disabled = true; say("");
    try { const { A, auth } = await load();
      if (mode === "signup") { const c = await A.createUserWithEmailAndPassword(auth, email, pw); const n = $("#am-n").value.trim(); if (n) await A.updateProfile(c.user, { displayName: n }); } else await A.signInWithEmailAndPassword(auth, email, pw);
      done(); } catch (e) { say(nice(e)); } finally { $("#go").disabled = false; }
  };
  $("#gg").onclick = async () => { try { const { A, auth } = await load(); await A.signInWithPopup(auth, new A.GoogleAuthProvider()); done(); } catch (e) { say(nice(e)); } };
  $("#fg").onclick = async (e) => { e.preventDefault(); const email = $("#am-e").value.trim(); if (!email) return say("Type your email above first."); try { const { A, auth } = await load(); await A.sendPasswordResetEmail(auth, email); say("Reset link sent. Check your inbox.", true); } catch (er) { say(nice(er)); } };
  el.watch = async () => { try { const { A, auth } = await load(); A.onAuthStateChanged(auth, (u) => onUser && onUser(u)); } catch {} }; // lets the navbar show "Open terminal" when already signed in
  return el;
}
