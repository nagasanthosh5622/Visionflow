#!/usr/bin/env python3
"""OrderLens live-data relay.

Runs the market-lab broker feeds (Zerodha Kite / Angel One, see relay/market-lab) on YOUR computer and
re-broadcasts each tick as JSON over a local WebSocket that the Market Lab page connects to:

    python relay/server.py --broker kite          # after: python -m lab.kite_login   (inside relay/market-lab)
    python relay/server.py --broker angel
    python relay/server.py --demo                 # synthetic ticks, to test the pipe without a broker

Then in Market Lab -> Feed tab, connect to  ws://127.0.0.1:8765

Market data only. This never places orders.
Security: binds to 127.0.0.1 and only accepts browser pages from the allowed origins (--origin to add more),
so a random website you visit cannot read your broker feed. No third-party packages for the server itself.
"""
import argparse
import base64
import hashlib
import json
import os
import random
import socket
import socketserver
import struct
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LAB = os.path.join(HERE, "market-lab")
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
ALLOWED = {"http://localhost:5000", "http://127.0.0.1:5000", "http://localhost:5173", "http://localhost:8080",
           "https://orderlens-8ab6e.web.app", "https://orderlens-8ab6e.firebaseapp.com"}


def frame(payload: bytes, op=0x1):
    n = len(payload)
    head = bytes([0x80 | op]) + (bytes([n]) if n < 126 else b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n))
    return head + payload


class Hub:
    """Set of connected browser sockets. Slow or dead clients are dropped rather than blocking the feed."""

    def __init__(self):
        self.clients, self.lock, self.sent = set(), threading.Lock(), 0

    def add(self, s):
        with self.lock:
            self.clients.add(s)

    def drop(self, s):
        with self.lock:
            self.clients.discard(s)

    def broadcast(self, text: str):
        data = frame(text.encode())
        with self.lock:
            cl = list(self.clients)
        for s in cl:
            try:
                s.sendall(data)
                self.sent += 1
            except OSError:
                self.drop(s)

    def count(self):
        with self.lock:
            return len(self.clients)


HUB = Hub()


def tick_json(sym, k):
    """market-lab tick dict -> the JSON the browser expects (documented in public/js/ml/feed.js)."""
    out = {"sym": sym, "t": float(k.get("t") or time.time()), "ltp": float(k["ltp"])}
    if k.get("vol") is not None:
        out["vol"] = float(k["vol"])
    elif k.get("ltq") is not None:
        out["ltq"] = float(k["ltq"])
    for side in ("bids", "asks"):
        if k.get(side):
            out[side] = [[float(p), float(q), int(n or 0)] for p, q, n in k[side]]
    return json.dumps(out, separators=(",", ":"))


def read_exact(s, n):
    buf = b""
    while len(buf) < n:
        c = s.recv(n - len(buf))
        if not c:
            raise ConnectionError
        buf += c
    return buf


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        s = self.request
        s.settimeout(30)
        try:
            raw = b""
            while b"\r\n\r\n" not in raw and len(raw) < 8192:
                c = s.recv(2048)
                if not c:
                    return
                raw += c
            lines = raw.decode("latin1").split("\r\n")
            h = {l.split(":", 1)[0].strip().lower(): l.split(":", 1)[1].strip() for l in lines[1:] if ":" in l}
            origin = h.get("origin", "")
            if h.get("upgrade", "").lower() != "websocket" or "sec-websocket-key" not in h:
                s.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 27\r\n\r\nOrderLens relay is running\n")
                return
            if origin and origin not in ALLOWED:
                s.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
                print(f"relay: refused origin {origin} (use --origin to allow it)")
                return
            acc = base64.b64encode(hashlib.sha1((h["sec-websocket-key"] + GUID).encode()).digest()).decode()
            s.sendall(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {acc}\r\n\r\n".encode())
            s.settimeout(None)
            HUB.add(s)
            print(f"relay: client connected ({HUB.count()})")
            while True:                       # we only need to read close/ping frames from the browser
                b1, b2 = read_exact(s, 2)
                op, n = b1 & 0x0F, b2 & 0x7F
                if n == 126:
                    n = struct.unpack(">H", read_exact(s, 2))[0]
                elif n == 127:
                    n = struct.unpack(">Q", read_exact(s, 8))[0]
                mask = read_exact(s, 4) if b2 & 0x80 else b""
                body = read_exact(s, n) if n else b""
                if mask:
                    body = bytes(x ^ mask[i % 4] for i, x in enumerate(body))
                if op == 0x8:
                    s.sendall(frame(b"", 0x8))
                    return
                if op == 0x9:
                    s.sendall(frame(body, 0xA))
        except (OSError, ConnectionError):
            pass
        finally:
            HUB.drop(s)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def heartbeat():
    while True:
        time.sleep(5)
        HUB.broadcast('{"type":"ping"}')       # keeps the browser's watchdog happy while the market is quiet


def hook_broker(broker):
    """Both market-lab feeds call lab.orderflow.HUB.on_tick(sym, tick). Wrap it so every tick also goes to the browser."""
    sys.path.insert(0, LAB)
    os.chdir(LAB)
    from lab import orderflow as OF
    orig = OF.HUB.on_tick

    def tap(sym, tick):
        orig(sym, tick)
        if tick.get("ltp"):
            try:
                HUB.broadcast(tick_json(sym, tick))
            except Exception:
                pass

    OF.HUB.on_tick = tap
    log = lambda m: print("feed:", m)
    if broker == "kite":
        from lab import kite as KT
        threading.Thread(target=KT.run, kwargs={"log": log}, daemon=True).start()
    else:
        from lab import angel as AN
        threading.Thread(target=AN.run, args=(AN.flow_symbols,), kwargs={"log": log}, daemon=True).start()


def demo():
    """Synthetic random-walk ticks with a 5-level book, only to test the pipe end to end."""
    r, px = random.Random(7), {"NIFTY-FUT": 24500.0, "RELIANCE": 1290.0}
    vol = {s: 0 for s in px}
    while True:
        for s in px:
            px[s] = round(max(1, px[s] + r.choice([-0.05, 0, 0.05]) * r.randint(1, 4)), 2)
            q = r.randint(1, 80)
            vol[s] += q
            b = [(round(px[s] - 0.05 * (i + 1), 2), r.randint(50, 800), r.randint(1, 9)) for i in range(5)]
            a = [(round(px[s] + 0.05 * (i + 1), 2), r.randint(50, 800), r.randint(1, 9)) for i in range(5)]
            HUB.broadcast(tick_json(s, {"t": time.time(), "ltp": px[s], "vol": vol[s], "bids": b, "asks": a}))
        time.sleep(0.1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--broker", choices=["kite", "angel"])
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--origin", action="append", default=[], help="extra allowed page origin, e.g. https://yourdomain.com")
    a = ap.parse_args()
    if not a.broker and not a.demo:
        ap.error("choose --broker kite|angel or --demo")
    ALLOWED.update(a.origin)
    srv = Server(("127.0.0.1", a.port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    threading.Thread(target=heartbeat, daemon=True).start()
    print(f"relay: listening on ws://127.0.0.1:{a.port}  (allowed pages: {', '.join(sorted(ALLOWED))})")
    if a.demo:
        demo()
    else:
        hook_broker(a.broker)
        while True:
            time.sleep(3600)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
