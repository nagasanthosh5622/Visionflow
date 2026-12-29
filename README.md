# OrderLens

An AI trading-analysis web app for Indian markets. It combines a stock scanner, order-flow charts (delta and CVD), a Gemini-powered AI analyst and a risk planner in one place.

> **Status: MVP / starter.** Auth, database, AI and risk maths are real. **Market data is simulated** until a live data feed is connected (see the roadmap).
>
> OrderLens is an analysis tool, not a SEBI-registered investment adviser. Nothing in it is investment advice.

## Features

| Area | What it does | Status |
|---|---|---|
| Landing page | Product overview, sign-up call to action | Done |
| Login / Signup | Email + password, Google sign-in, password reset | Done |
| Scanner | Filters: volume spike, delivery %, delta, CVD trend, distance from 52-week high | Done (demo data) |
| Chart and order flow | Candles, per-candle delta, cumulative volume delta (CVD) | Done (demo data) |
| AI Analyst | Gemini explains a chart setup in plain language | Done (needs Gemini key) |
| Risk Planner | Position size, reward-to-risk, save plans | Done |
| Saved plans | Per-user plans stored in Firestore | Done |
| Live data, broker execution, payments | See the roadmap | Not started |

## Tech stack

- **Frontend:** plain HTML, CSS and JavaScript (ES modules), with no build step.
- **Auth:** Firebase Authentication.
- **Database:** Cloud Firestore, protected by `firestore.rules`.
- **Backend:** Firebase Cloud Functions (Node 20) in `asia-south1`.
- **AI:** Google Gemini API, called from the Cloud Function so the key never reaches the browser.
- **Hosting:** Firebase Hosting.

## Project structure

```
orderlens/
├── public/                  # Static site served by Firebase Hosting
│   ├── index.html           # Landing page
│   ├── login.html           # Login and signup
│   ├── app.html             # Dashboard (scanner, chart, AI, risk, plans)
│   ├── css/style.css
│   └── js/
│       ├── firebase-config.js   # Firebase web config (safe to be public)
│       ├── app.js               # Dashboard logic
│       └── demo-data.js         # SIMULATED prices, volume and delta
├── functions/
│   ├── index.js             # analyzeChart: callable function that calls Gemini
│   └── package.json
├── firebase.json            # Hosting, functions and Firestore config
├── .firebaserc              # Default project: orderlens-8ab6e
├── firestore.rules          # Users can only access their own plans
└── firestore.indexes.json
```

## How it works

```
Browser ──► Firebase Auth (login)
   │
   ├──► Firestore (save and read the user's plans)
   │
   └──► Cloud Function analyzeChart ──► Gemini API
        (requires login, validates input, holds the API key as a secret)
```

## Setup

### Prerequisites
- Node.js 20 or newer
- A Firebase project on the **Blaze** plan (Cloud Functions require it)
- A Gemini API key from https://aistudio.google.com/apikey

### 1. Firebase console
1. **Authentication → Get started:** enable **Email/Password** and **Google**.
2. **Firestore Database → Create database:** region `asia-south1`, production mode.
3. **Project settings → Your apps → Web app:** copy the config into `public/js/firebase-config.js`. This is already done for `orderlens-8ab6e`.
4. **Authentication → Settings → Authorized domains:** make sure your hosting domain is listed.

### 2. Deploy
```bash
npm i -g firebase-tools
firebase login
cd functions && npm install && cd ..
firebase functions:secrets:set GEMINI_API_KEY    # paste the key when asked
firebase deploy
```
The site goes live at `https://<project-id>.web.app`.

### 3. Run locally
```bash
npx serve public
```
The static pages and login work locally. The AI Analyst needs the deployed function.

## Security notes
- The Firebase web config is public by design. Access is controlled by Auth and `firestore.rules`.
- **Never commit the Gemini API key.** It lives only in Firebase secrets.
- Restrict the web API key to your domains in Google Cloud Console → APIs and Services → Credentials.
- The Cloud Function rejects unauthenticated calls and validates its inputs.

## Landing page

`public/index.html` is a no-build page made of small ES-module components in `public/js/landing/`: `Navbar`, `HeroSection`, `MainChart`, `MarketBentoGrid`, `AuthModal` (plus `data.js` for the mock market and `charts.js` for SVG helpers). Styling and the dark/light tokens are in `public/css/landing.css`. All prices and order-flow figures on it are **simulated** and labelled as such; swap `data.js` for a real API later. The auth modal uses the same Firebase Auth setup as `login.html` and shows readable messages for setup problems (Authentication not enabled, domain not authorised). `node tests/e2e-landing.mjs <outdir>` renders it at 1440 and 390 px in headless Chromium with Firebase stubbed.

## Market Lab (`/market-lab`)

A dark, multi-pane trading terminal: candlestick / hollow / Heikin-Ashi / OHLC / line / area charts; SMA, EMA, WMA, VWAP, anchored VWAP (click a candle), Bollinger, Keltner, Supertrend, standard and Fibonacci pivots; RSI (editable zones), MACD, Stochastic, CCI, ADX, ATR, OBV, CMF, RVOL, delivery %; volume with 20-bar MA and 2x/3x shocker flags; footprint (Bid x Ask, Delta, Total) with diagonal and stacked imbalances (ratio configurable, default 3:1), finished/unfinished auctions, absorption and exhaustion; bar delta, session-reset CVD and delta-divergence markers; session and fixed-range volume profile (POC, VAH/VAL at 70%, HVN, LVN); DOM ladder with size changes and iceberg cues; big-trade bubbles; and a multi-condition scanner.

Plain ES modules under `public/js/ml/`, no build step. Pane dividers are draggable; scroll zooms, drag pans, double-click jumps to the latest bar.

**Data: simulated by default.** With no live feed the page runs a seeded tick-replay market (order book, hidden icebergs, block prints) that emits the same tick shape a broker would. The status chip says `SIM` unless a live feed is connected. Daily history and delivery % are also simulated until a real end-of-day source (e.g. NSE bhavcopy) is wired in.

**Live feed.** Enter a WebSocket URL in the Feed tab. It must send JSON ticks `{"sym","t","ltp","vol","bids":[[price,qty,orders],...],"asks":[...]}` (see the header of `public/js/ml/feed.js`). The client has a heartbeat watchdog, exponential back-off with jitter, and falls back to the simulation while the socket is down. Your market-lab fork is included as a git submodule at `relay/market-lab` (clone with `git clone --recurse-submodules`, or run `git submodule update --init`). `relay/server.py` runs its Zerodha Kite / Angel One feeds on your own computer and re-broadcasts the ticks on `ws://127.0.0.1:8765`:

```
pip install -r relay/market-lab/requirements.txt
cd relay/market-lab && python -m lab.kite_login      # Zerodha: once each trading day (Angel One: set it up in the market-lab page)
cd ../.. && python relay/server.py --broker kite     # or --broker angel, or --demo to test without a broker
```
Then paste `ws://127.0.0.1:8765` into Market Lab > Feed > Connect. The relay binds to localhost only and refuses pages from origins that are not on its allow-list (`--origin https://yourdomain.com` adds one). The broker code was written against the documented packet layouts and tested with built packets, not a live account, so expect to debug on your first live session. Your API keys stay on your computer; they are never sent to Firebase.

**Persistence.** Layouts, indicator presets, saved scanner filters and anchored VWAP / range-profile drawings are stored at `users/{uid}/ml_{layouts,presets,screens,drawings}/{id}`. Deploy the new rules (`firebase deploy --only firestore:rules`) or saving silently falls back to this browser's localStorage (the Layouts drawer says which).

**Checks.** `node --test tests/*.test.mjs` cross-checks the JS indicators and order-flow engine against the Python reference implementation and exercises feed reconnect/fallback. `node tests/e2e-market-lab.mjs <outdir>` drives the page in headless Chromium with Firebase stubbed (needs Playwright). Market Lab is educational market data only; it does not place orders or give recommendations.

## App shell and stock workspace (`/app`, `/stock/SYMBOL`)

- `/app` is the redesigned dashboard (dark default, light toggle, bottom nav on mobile, sidebar on desktop, global search, index ticker). The previous dashboard is kept at `/classic`.
- `/stock/TATAPOWER` has Summary, Market, Charts, Fundamentals and Order Flow tabs. Charts use lightweight-charts v5 (`chart.addSeries(CandlestickSeries, ...)`, panes) loaded from jsDelivr.
- `Follow` writes `users/{uid}/watchlist/{SYMBOL}` (rule added to `firestore.rules`; deploy with `firebase deploy --only firestore:rules`).
- Serverless routes (Vercel, `api/`): `GET /api/overview`, `GET /api/stock/:symbol/summary`, `GET /api/stock/:symbol/candles?interval=5m&range=5d`, backed by `yahoo-finance2`. Optional env var `FIREBASE_SERVICE_ACCOUNT_JSON` (set in Vercel, never commit) enables the Firestore cache (`mktcache`); without it a per-instance memory cache is used.
- Labelled as simulated or estimated: Level-2 market depth, peer/sector ratios, FII/DII split, ROCE, circuit limits, and bar-level delta/CVD/volume profile (derived from candles). Real order flow lives in Market Lab.
- Not verified in the build sandbox (no network): real Yahoo responses, real lightweight-charts rendering, live Firebase sessions, and the deployed Vercel behaviour. Tests cover the API with a fake Yahoo, indicators against Python, and the UI with stubbed Firebase and a recording chart stub (`tests/e2e-app.mjs`).

## Lab (`/lab`): features ported from market-lab

Open from Market Lab ("Lab →"), the Home quick tools (Intraday Screeners) or Account. Five tabs:

- **Smart Money:** break of structure / change of character, order blocks, fair value gaps, liquidity (previous day high/low, opening range, sweeps), VWAP, support/resistance zones, plus strongest and weakest stocks by sector. Port of `sm/smc.py` and `sm/structure.py`.
- **Sector Map:** equal-weighted sector return vs Nifty for today, this week and this month, computed from daily closes.
- **Swing Lab:** the 23 swing strategies with 7 exit rules and delivery costs, backtested in the browser on up to 5 years of daily bars, plus a radar of setups on the latest bar. Port of `lab/swing.py`.
- **Replay:** steps through a recent session candle by candle, recomputing the smart-money read from only the candles up to that time.
- **Research:** a rules-based scorecard, strengths/weaknesses and quarterly results from the stock summary API. The macro-driver analysis from market-lab's research module is not ported.

`tests/lab.test.mjs` checks the JS against Python fixtures generated from your market-lab code (`tests/fixture-smc.json`, `tests/fixture-swing.json`): structure events, order blocks, FVGs, liquidity, all 23 strategy signal counts and every backtest trade match.

Limits: real data is Yahoo delayed daily/5-minute candles (5-minute history is about 59 days, replay uses the last 5 sessions). Your market-lab uses NSE filings, minute data and your own broker feed; those are not replicated until the live API is connected. Swing Lab on 12 stocks is a small sample compared with a full-universe run. Anything shown as Simulated is demo data.

## Signal and Risk Engine (`/engine`)

Rule-based signals with risk controls. **Paper trading only**: there is no broker code, and a test enforces it. Educational, not advice.

- **Signals**: EMA 10/30 flips on closed 4H candles (no repainting), close in the candle's strong half and beyond EMA30 by 0.35 ATR, blocked on gaps over 2.25 ATR. Stop 1.4 ATR, target 2R, size from 1% risk, floored to lots.
- **Filters**: daily trend, volatility label, 0-100 score with reasons, manual news blackouts.
- **Safety**: daily loss limit, max open positions, kill switch, HMAC-signed webhooks, idempotent signal IDs, retries, fail-closed risk guard.
- **Proof**: backtest with fees and slippage, in/out-of-sample split, walk-forward; journal and dashboard; optional AI explanation (`explainSignal`) that never decides or trades.

Layout: `engine/` (pure JS core), `api/engine/` (webhook, health, kill, backtest, status), `worker/` (Docker loop), `public/engine.html`.

Setup: copy `.env.example` to `.env`; set `ENGINE_HMAC_SECRET` (16+ chars), `ENGINE_OWNER_UID`, `FIREBASE_SERVICE_ACCOUNT_JSON` in Vercel and the worker. Deploy rules (`firebase deploy --only firestore:rules`) and the function (`GEMINI_API_KEY` secret). Run the worker: `docker compose up -d`. Never commit secrets.

Limitations: confirm lot sizes in `engine/config/markets.js`; blackout dates are manual; TradingView cannot HMAC-sign webhooks; Yahoo 1H history is about 2 years so backtests have few trades; score weights are heuristics; Docker, CI, Firestore and Gemini paths were not run in the build sandbox.

## Roadmap
1. **Live market data:** a Cloud Run service that connects to the Zerodha Kite Connect WebSocket (or a licensed NSE vendor) and stores ticks, candles and delta.
2. **Real scanner:** nightly jobs over bhavcopy (delivery %) and fundamentals, with more filters.
3. **Footprint charts and volume profile:** need tick or depth data first.
4. **Broker execution:** Kite Connect order and GTT endpoints behind callable functions, with encrypted token storage.
5. **Subscriptions:** Razorpay plus a plan claim on each user.
6. **Compliance:** privacy policy, terms of service, SEBI review before any signals or advice.

## Data note
The numbers in `public/js/demo-data.js` are generated for demonstration. Do not use them for real trading decisions.
