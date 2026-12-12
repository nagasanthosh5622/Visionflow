// Headless check of the landing page with Firebase stubbed. Usage: node tests/e2e-landing.mjs <outdir>   (needs Playwright)
import pw from "playwright"; const { chromium } = pw;
import http from "http"; import fs from "fs"; import path from "path";
const root = new URL("../public", import.meta.url).pathname, out = process.argv[2] || ".";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; const f = path.join(root, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const stub = (u) => u.includes("firebase-app") ? `export const initializeApp=()=>({});export const getApps=()=>[];`
  : `export const getAuth=()=>({});export const onAuthStateChanged=(a,cb)=>setTimeout(()=>cb(null),0);export class GoogleAuthProvider{}
export const signInWithPopup=async()=>{const e=new Error("x");e.code="auth/unauthorized-domain";throw e};
export const createUserWithEmailAndPassword=async()=>{const e=new Error("x");e.code="auth/configuration-not-found";throw e};
export const signInWithEmailAndPassword=async()=>{const e=new Error("x");e.code="auth/invalid-credential";throw e};
export const updateProfile=async()=>{};export const sendPasswordResetEmail=async()=>{};`;
const b = await chromium.launch(); const res = {}; const errs = [];
for (const [name, vp, theme] of [["desktop", { width: 1440, height: 900 }, "dark"], ["mobile", { width: 390, height: 844 }, "dark"], ["light", { width: 1440, height: 900 }, "light"]]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 }); const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(name + " PAGEERR " + e.message)); pg.on("console", (m) => m.type() === "error" && !/fonts\.|ERR_FAILED|net::/.test(m.text()) && errs.push(name + " CONSOLE " + m.text()));
  await pg.route("https://fonts.*/**", (r) => r.fulfill({ body: "", contentType: "text/css" }));
  await pg.route("https://www.gstatic.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: stub(r.request().url()) }));
  await pg.addInitScript((t) => { try { localStorage.setItem("ol-theme", t); } catch {} }, theme);
  await pg.goto(base + "/"); await pg.waitForTimeout(2500);
  await pg.screenshot({ path: `${out}/land-${name}-top.png` });
  await pg.screenshot({ path: `${out}/land-${name}-full.png`, fullPage: true });
  res[name] = await pg.evaluate(() => ({ hScroll: document.documentElement.scrollWidth > innerWidth, cards: document.querySelectorAll(".bento .card").length, flashed: document.querySelectorAll(".fu,.fd").length, setups: document.querySelectorAll(".setup").length }));
  if (name === "desktop") {
    await pg.click('#syms button[data-s="BTCUSD"]'); await pg.click('#tfs button[data-t="1Y"]'); await pg.hover("#plot"); await pg.mouse.move(600, 640); await pg.waitForTimeout(300);
    res.chartName = await pg.textContent("#nm"); res.tip = await pg.textContent("#tip");
    await pg.fill("#q", "rel"); await pg.waitForTimeout(200); res.search = await pg.locator("#res li").count(); await pg.keyboard.press("Enter"); await pg.waitForTimeout(300); res.afterPick = await pg.textContent("#nm");
    await pg.click("#launch"); await pg.waitForTimeout(300); await pg.fill("#am-n", "Test"); await pg.fill("#am-e", "a@b.co"); await pg.fill("#am-p", "secret12"); await pg.click("#go"); await pg.waitForTimeout(400);
    res.alert = await pg.textContent("#al"); await pg.screenshot({ path: `${out}/land-modal.png` }); await pg.keyboard.press("Escape"); res.modalClosed = await pg.evaluate(() => document.querySelector(".modal").hidden);
  }
  await ctx.close();
}
res.errs = errs; console.log(JSON.stringify(res, null, 1)); await b.close(); srv.close();
