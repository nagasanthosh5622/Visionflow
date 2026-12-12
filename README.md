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

## Roadmap
1. **Live market data:** a Cloud Run service that connects to the Zerodha Kite Connect WebSocket (or a licensed NSE vendor) and stores ticks, candles and delta.
2. **Real scanner:** nightly jobs over bhavcopy (delivery %) and fundamentals, with more filters.
3. **Footprint charts and volume profile:** need tick or depth data first.
4. **Broker execution:** Kite Connect order and GTT endpoints behind callable functions, with encrypted token storage.
5. **Subscriptions:** Razorpay plus a plan claim on each user.
6. **Compliance:** privacy policy, terms of service, SEBI review before any signals or advice.

## Data note
The numbers in `public/js/demo-data.js` are generated for demonstration. Do not use them for real trading decisions.
