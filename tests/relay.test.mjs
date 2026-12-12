// End to end: real relay process (demo ticks) -> real WebSocket -> ResilientFeed. Kill and restart the relay to prove reconnect.
import { test } from "node:test"; import assert from "node:assert/strict"; import { spawn } from "node:child_process"; import net from "node:net";
import { ResilientFeed, MockFeed } from "../public/js/ml/feed.js";
const PORT = 18765, up = () => spawn("python3", ["relay/server.py", "--demo", "--port", String(PORT)], { stdio: "ignore" });
const until = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
test("relay: live, fallback on kill, live again after restart, bad origin refused", async () => {
  let p = up(); await new Promise((r) => setTimeout(r, 800));
  const feed = new ResilientFeed({ url: `ws://127.0.0.1:${PORT}`, mock: new MockFeed({ speed: 5 }), fallbackAfter: 1 }); feed.start();
  assert.ok(await until(() => feed.mode === "live"), "goes live");
  assert.ok(await until(() => feed.engine("NIFTY-FUT")?.n > 20), "ticks flow into the engine");
  assert.ok(feed.dom("NIFTY-FUT") && feed.engine("NIFTY-FUT").depth.bids.length === 5, "depth arrives");
  // wrong origin
  const code = await new Promise((res) => { const s = net.connect(PORT, "127.0.0.1", () => s.write("GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: https://evil.example\r\n\r\n")); s.on("data", (d) => { res(d.toString().split(" ")[1]); s.destroy(); }); });
  assert.equal(code, "403");
  p.kill(); assert.ok(await until(() => feed.mode === "fallback"), "falls back to simulation when relay dies");
  p = up(); assert.ok(await until(() => feed.mode === "live", 30000), "reconnects and goes live again");
  feed.stop(); p.kill();
});
