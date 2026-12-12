import pw from "playwright"; const { chromium } = pw; // run with NODE_PATH or a local playwright install
import http from "http"; import fs from "fs"; import path from "path";
const root = "/home/claude/visionflow/public";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/market-lab") p = "/market-lab.html"; const f = path.join(root, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }).listen(0);
const port = srv.address().port;
const mem = {};
const stubApp = `export const initializeApp=()=>({});`;
const stubAuth = `export const getAuth=()=>({});export const onAuthStateChanged=(a,cb)=>setTimeout(()=>cb({uid:"u1"}),0);`;
const stubFS = `const M=window.__mem=window.__mem||{};
export const getFirestore=()=>({});export const collection=(db,...p)=>({path:p.join("/")});export const doc=(db,...p)=>({path:p.join("/")});
export const getDocs=async(c)=>({docs:Object.keys(M).filter(k=>k.startsWith(c.path+"/")).map(k=>({id:k.split("/").pop(),data:()=>M[k]}))});
export const setDoc=async(d,v)=>{M[d.path]=v};export const deleteDoc=async(d)=>{delete M[d.path]};`;
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1500, height: 900 } });
const errs = []; pg.on("pageerror", (e) => errs.push("PAGEERR " + e.message)); pg.on("console", (m) => m.type() === "error" && errs.push("CONSOLE " + m.text()));
await pg.route("https://www.gstatic.com/**", (r) => { const u = r.request().url(); const body = u.includes("firebase-app") ? stubApp : u.includes("firebase-auth") ? stubAuth : stubFS; r.fulfill({ contentType: "text/javascript", body }); });
await pg.goto(`http://localhost:${port}/market-lab`); await pg.waitForTimeout(4000);
const out = {};
out.stats1 = await pg.evaluate(() => window.__ml && window.__ml.chart.stats());
out.chip = await pg.textContent("#feedchip");
await pg.screenshot({ path: process.argv[2] + "/s1.png" });
for (const m of ["delta", "total", "bidask"]) { await pg.selectOption("#fpmode", m); await pg.waitForTimeout(500); await pg.screenshot({ path: process.argv[2] + `/fp-${m}.png` }); }
// avwap click
await pg.click("#t-avwap"); await pg.mouse.click(700, 300); await pg.waitForTimeout(400);
out.anchors = await pg.evaluate(() => window.__ml.S.anchors.length);
await pg.click("#t-frvp"); await pg.mouse.move(500, 400); await pg.mouse.down(); await pg.mouse.move(800, 400, { steps: 5 }); await pg.mouse.up(); await pg.waitForTimeout(900);
out.frvps = await pg.evaluate(() => window.__ml.S.frvps.length);
out.mem = await pg.evaluate(() => Object.keys(window.__mem || {}));
await pg.click("#b-scan"); await pg.waitForTimeout(500); await pg.check('[data-c="above200"]'); await pg.waitForTimeout(500);
out.scanRows = await pg.locator("#scan-t tr").count(); await pg.screenshot({ path: process.argv[2] + "/scan.png" });
await pg.click("#d-scan [data-close]");
await pg.fill("#scr-name", "t1").catch(() => {});
await pg.click("#b-ind"); await pg.fill("#pre-name", "p1"); await pg.click("#pre-save"); await pg.waitForTimeout(300);
out.mem2 = await pg.evaluate(() => Object.keys(window.__mem || {}));
await pg.click("#d-ind [data-close]"); await pg.click('#stabs [data-t="dom"]'); await pg.waitForTimeout(600);
out.dom = (await pg.textContent("#tab-dom")).slice(0, 120);
await pg.screenshot({ path: process.argv[2] + "/dom.png" });
for (const t of ["tape", "sig", "stats"]) { await pg.click(`#stabs [data-t="${t}"]`); await pg.waitForTimeout(300); out[t] = (await pg.textContent("#tab-" + t)).slice(0, 80); }
await pg.selectOption("#ctype", "ha"); await pg.click('#tf [data-v="D"]'); await pg.waitForTimeout(800); await pg.screenshot({ path: process.argv[2] + "/daily.png" });
out.stats2 = await pg.evaluate(() => window.__ml.chart.stats());
out.errs = errs; console.log(JSON.stringify(out, null, 1)); await b.close(); srv.close();
