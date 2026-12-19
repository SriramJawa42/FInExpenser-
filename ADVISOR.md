# SpendSense AI — v9.5

The chatbot is available on every app page. It supports mathematics, finance education, account and spending analysis, app navigation and confirmed changes. Personal records, calculation results and group data stay in the app's local tools. The server can answer broader questions when configured.

## Examples that work on-device

| Capability | Example |
|---|---|
| Natural expense entry | Coffee → 120 cash, or add coffee 120 |
| Income entry | Salary 50k |
| Arithmetic and previous numeric answer | sqrt(144) + 2^3, then ans * 2 |
| Scientific maths | sind(30), log(8,2), 5!, ncr(10,3), gcd(24,36) |
| Algebra | solve 2x+5=17; solve x^2-5x+6=0 |
| Statistics | mean(10,20,30), median(8,2,4), stdev(1,2,3), sample_stdev(1,2,3) |
| Conversions and geometry | convert 5 km to m; simplify ratio 24:36; area of circle radius 5 |
| Loans | EMI for 5 lakh at 9% for 3 years extra 1000 |
| Investing | SIP 5000 at 12% for 10 years step-up 10%; CAGR 100000 to 150000 for 5 years |
| Deposits, interest and goals | RD 5000 at 7% for 24 months; FD 1 lakh at 7% for 5 years; save 1 lakh in 10 months |
| Business and financial math | cost 800 selling 1000 profit; break-even fixed costs 10000 variable cost 20 price 50; npv(10,-100,60,60); irr(-100,110) |
| Taxes | 18% GST on 5000; annual salary 15 lakh income tax (uses the app's labelled FY 2025-26 estimate) |
| Conversion with supplied exchange rate | convert 100 USD to INR at 85 |
| Budget and cash flow | show my budget; monthly summary; how much budget is left |
| Record lookups and follow-up | How much did I spend on coffee today? → last month |
| Split group | show my group balances; who owes whom in Trip |
| Accounts/schedules/tasks | show my account balance; show my recurring bills; show my tasks |
| Safe changes | set monthly budget to 25000; set Food budget to 3000; add task pay rent tomorrow |
| App navigation and help | open loan calculator; how do I scan a receipt?; how do I invite friends to my group? |

The on-device calculator uses a bounded numeric parser without executing input as code. Trigonometry defaults to radians (sind/cosd/tand for degrees), log defaults to base 10, ln is natural log, population statistics use stdev/variance, sample_stdev is available, and NPV/IRR use equal cash-flow periods. IRR offline supports a single initial negative outflow followed by non-negative flows. The linear/quadratic solver supports ordinary polynomial expressions up to degree two. Complex symbolic problems, matrices, calculus explanations, deeper finance/accounting questions and unfamiliar language require the configured cloud AI. Online responses may make mistakes; confirm critical calculations. No live market data source is connected.

Existing tax estimates are reused exactly as labelled in the app. They do not determine current tax rules or suitability of financial products. Finance projections use hypothetical assumptions. The app does not promise returns.

## Confirmation and privacy

Expense and income requests open the existing Add form; review and save yourself. Budget, category budget, savings-target and task drafts show Confirm / Cancel inside the AI chat. All writes operate on the current signed-in user's local store. For editing/deleting records, moving money, account security, creating or updating shared groups and other workflows, the chatbot guides users to the relevant screen. It never sends payments or orders and cannot modify the shared group server directly. Existing Split Group synchronization is unchanged.

Record lookups, math and supported commands run first on the phone, with no need for an API key. If the cloud AI is used, the server receives the typed question, previous successful cloud question (to improve follow-ups), and optional summary totals when explicitly enabled. Local responses, individual transactions, group records, tasks and notes are not automatically transmitted. Do not type sensitive information into cloud questions. Common card numbers, IDs, passwords, UPI IDs and emails are redacted before cloud submission. Chat history is held in memory and clears when the chat is reset or the session ends.

Guardrails now allow applicable mathematics, finance and app topics. Short ambiguous phrases receive clarification or server classification. The server checks input, runs a scope classifier and checks generated output. Harmful, unrelated, instruction-extraction and unsafe action requests remain blocked. The app temporarily pauses cloud AI for repeated harmful or injection requests. Local useful tools remain available. Keep the access code private, and monitor API charges.

## Optional cloud AI setup

1. Create an API key in the Claude Platform console.
2. In your Vercel project add ANTHROPIC_API_KEY and optionally ADVISOR_ACCESS_CODE (recommended). Keep the key server-side. ADVISOR_MODEL defaults to claude-sonnet-5-5 for richer answers and GUARD_MODEL defaults to claude-haiku-5-5 for classification. Both are configurable; existing environment overrides are respected. A more capable model can increase usage cost. SCAN_MODEL and receipt reading are unchanged.
3. Redeploy this source, including the api directory.
4. In the Android app open SpendSense AI → gear icon (admin account), provide your HTTPS Vercel URL and access code, then Test connection. When the URL is empty, the Android app can use the existing shared Split server URL. The hosted website uses its own domain.
5. Rebuild the APK with the existing signing key and application ID, and install over the current version.

Model reference: https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions

The server retains its per-IP rate limits (5 requests/minute and 20/hour), size caps and access code checks. It needs a real connected API key for cloud answers. Tests use a simulated model provider and do not call a real API.

## Verify

Run npm test (including enhanced AI, prior core, shared group, receipt scan, server and guardrail tests), npm run build, and npm run verify-frozen.
