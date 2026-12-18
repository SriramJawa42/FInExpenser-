# Finance Advisor (AI) and its guardrails

The advisor appears as the **Advisor** button on every page, as an **Advisor ideas** card on the Dashboard and Insights, and in the Activity log (`ai.ask`, `ai.blocked`).
It gives ideas to improve your finances and nothing else. It is read-only: it cannot change data, move money or place orders.

## Two engines
1. **On-device (always works, no setup).** Ideas are worked out from your own numbers on your phone. Nothing leaves the device.
2. **AI (optional).** A small server function (`api/advisor.js`) calls Claude. The API key lives only on the server.

If the server isn't set up or can't be reached, the advisor falls back to the on-device engine.

## Guardrail layers (strictest first)
| Layer | Where | What it does |
|---|---|---|
| 1. Rules | app and server (`shared/guardrail.js`) | Length limit; blocks prompt injection, harmful or illegal requests, action requests, code and creative writing; allows only questions with money vocabulary; hides card, PAN, ID, OTP, password and email text before anything is used |
| 2. Pause | app | 5 blocked requests in 10 minutes pauses the advisor for 5 minutes |
| 3. Access control | server | Access code, per-IP rate limit (5 a minute, 20 an hour), request size cap, CORS allow-list |
| 4. AI gatekeeper | server | A separate strict model call classifies the question; anything unclear is blocked (fails closed) |
| 5. Scoped answer | server | System prompt limits scope, forbids stock picks and guaranteed returns, treats user text and data as untrusted |
| 6. Output check | app and server | Rejects code, leaked instructions and out-of-scope replies; strips links and markdown |
| 7. Audit | app | Blocked attempts and questions are written to the Activity log (admins see everyone's) |

Privacy: the server receives only the question and, if you tick "Share my spending totals", totals by category. Never merchants, notes or individual transactions. Each question is answered on its own (no chat history is sent, so history can't be forged).

Run the tests any time: `npm test` (guardrail rules, both server functions with a simulated AI service, and the core logic).

## AI receipt reading (Scan)
Scan has two reading methods. **On this device** (default) reads English offline and other languages after a one-time language download. **AI reading** sends the photo to your server (`api/scan.js`), which asks Claude to read it, in any language or handwriting, and return structured fields.
- Only used when you switch it on in Scan. The image is sent to your SpendSense server and Anthropic, and nowhere else.
- The image is treated as untrusted: text inside it can't give instructions. The server accepts only a strict set of fields, checks every value (amount, date, category and method must match your lists) and rejects anything that isn't a receipt.
- Same access code and rate limits as the advisor (3 a minute, 15 an hour). Model: `SCAN_MODEL` (default `claude-sonnet-5-5`).
- If the server isn't reachable, the app falls back to on-device reading automatically.

## Setup for the AI engine
1. Create an API key at https://console.anthropic.com.
2. In Vercel: your project, Settings, Environment Variables. Add:
   - `ANTHROPIC_API_KEY` = your key
   - `ADVISOR_ACCESS_CODE` = a code you choose (strongly recommended, stops strangers using your key)
   - optional: `ADVISOR_MODEL`, `GUARD_MODEL` (default `claude-haiku-5-5`), `SCAN_MODEL`, `ALLOWED_ORIGINS`
3. Redeploy (`deploy-to-vercel.bat`).
4. In the app, as admin: Advisor button, gear icon, enter the access code, Test connection. On the website the server address stays empty.

**APK:** the app has no server of its own. In the gear settings enter your Vercel address (`https://your-project.vercel.app`) and the access code.

**Local testing:** copy `.env.example` to `.env.local`, fill in the key, run `npm run dev`. The dev server runs the same function.

## Limits to know
- Guardrails reduce risk a great deal but no filter is perfect. Keep the access code private and set a spending limit on your API account.
- Rate limits live in server memory and reset when the function restarts.
- English only for now.
- Answers are general ideas, not licensed financial, tax or investment advice.
