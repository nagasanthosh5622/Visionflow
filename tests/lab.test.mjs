import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import * as M from "../public/js/lab/smc.js";
const fx = JSON.parse(fs.readFileSync(new URL("./fixture-smc.json", import.meta.url)));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
test("smc: structure events match Python", () => {
  const a = M.analyse(fx.bars, 2); assert.equal(a.events.length, fx.events.length); assert.equal(a.bias, fx.bias);
  a.events.forEach((e, i) => { assert.equal(e.t, fx.events[i].t); assert.equal(e.type, fx.events[i].type); assert.equal(e.dir, fx.events[i].dir); near(e.level, fx.events[i].level); });
  near(a.atr.at(-1), fx.atr, 5e-3); assert.equal(a.zones.length, fx.zones.length);
  a.zones.forEach((z, i) => { near(z.mid, fx.zones[i].mid, 1e-2); assert.equal(z.touches, fx.zones[i].touches); });
});
test("smc: FVGs and order blocks match Python", () => {
  const g = M.fvgs(fx.bars); assert.equal(g.length, fx.fvgs.length); g.forEach((x, i) => { assert.equal(x.dir, fx.fvgs[i].dir); near(x.lo, fx.fvgs[i].lo); assert.equal(x.status, fx.fvgs[i].status); });
  const a = M.analyse(fx.bars, 2), o = M.orderBlocks(fx.bars, a.events); assert.equal(o.length, fx.obs.length);
  o.forEach((x, i) => { assert.equal(x.dir, fx.obs[i].dir); near(x.lo, fx.obs[i].lo); assert.equal(x.tested, fx.obs[i].tested); assert.equal(x.broken, fx.obs[i].broken); });
});
test("smc: read() liquidity, vwap and events match Python", () => {
  const r = M.read(fx.bars, 2); near(r.liquidity.pdh, fx.liq.pdh); near(r.liquidity.pdl, fx.liq.pdl); near(r.liquidity.orHi, fx.liq.or_hi); assert.deepEqual(r.liquidity.swept, fx.liq.swept);
  near(r.vwap, fx.vwap, 1e-2); assert.equal(r.buyersPct, fx.buyers); assert.deepEqual(r.events.map((e) => e.text), fx.events_txt);
});
import * as W from "../public/js/lab/swing.js";
const sw = JSON.parse(fs.readFileSync(new URL("./fixture-swing.json", import.meta.url)));
test("swing: cost matches", () => near(W.COST, sw.cost, 1e-9));
test("swing: per-strategy signal counts match Python", () => {
  const f = W.features(sw.stock, W.niftyTable(sw.nifty));
  for (const [name, { fn }] of Object.entries(W.STRATS)) { const [sg] = fn(f), cnt = sg.slice(260).filter(Boolean).length; assert.equal(cnt, sw.sigs[name].count, name); assert.equal(!!sg.at(-1), sw.sigs[name].last, name + " last"); }
});
test("swing: backtest trades match Python", () => {
  const rows = W.runSymbol("X", sw.stock, W.niftyTable(sw.nifty)); assert.equal(rows.length, sw.rows.length);
  rows.forEach((r, i) => { const p = sw.rows[i]; assert.equal(r.strat, p.strat); assert.equal(r.exit, p.exit); assert.equal(r.days, p.days); near(r.net, p.net, 1e-6); near(r.R, p.R, 1e-6); });
});
