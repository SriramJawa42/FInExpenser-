# Group Ledger (v8)

Live, multi-device shared expenses. Open it from **More > Group Ledger** (`#ledger`). The older Split page is untouched.

## What it does
- **Live sync per group**: add, edit, delete from any member's device; everyone sees it at once. Offline changes queue on the phone (and survive a restart), show instantly, and are sent on reconnect.
- **Conflicts**: last write wins by *server* timestamp. When your offline edit replaces someone else's newer edit, the Activity log says so and their version stays in the history.
- **Presence**: "Bob is editing 'Cab Fare'…".
- **Soft delete + undo**, **immutable activity log**, **group lock/archive** (admin), **guest placeholders** claimed through an invite link, **recurring expenses**, **notifications** (in-app, browser/Android; DB queue for real push).
- **Money** is integer minor units everywhere. Multiple payers; equal / exact / percentage / shares / itemized (tax and tip shared in proportion); foreign currency with the rate locked on the expense. Leftover paise go to the primary (first) payer, then by member id.
- **Balances**: Individual spend S, split A, net B = S − A per member, with a live zero-sum check. Payments are separate `Settlement` records. "Settle up" shows the minimum number of payments (exact for up to 18 people), a UPI deep link with the exact amount, and Nudge.
- **Trends**: spend over time (total + per member), category donut, spend-vs-split per member, 7d/30d/all/custom, personal and group budgets with 80% / 100% alerts.
- **Export**: ledger CSV and member CSV (UTF-8 with BOM, RFC 4180, formula-injection guard, `Expense ID` for safe re-import), CSV import, PDF summary (print dialog > Save as PDF).

## Two backends
| | Local (default) | Supabase |
|---|---|---|
| Setup | none | create project, run `supabase/schema.sql`, enable **Anonymous sign-ins**, paste URL + anon key under *Sync across devices* (or set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`) |
| Reaches other phones | **No** (tabs of one browser only) | Yes |

Friends all use the same URL and key, then join with the invite link or code.

## Layout
- `src/ledger/money.js`, `engine.js`: pure maths. `reducer.js`: what every operation does (shared by phone, local server, tests). `sync.js`: session, queue, presence. `transports/`: local and Supabase. `csv.js`, `analytics.js`, `recurring.js`, `notify.js`. `ui/`: React screens.
- `supabase/schema.sql`: tables (Group, Member, Expense, SplitDetail as `split_details` + `ledger_split_details` view, Settlement, recurring rules, audit log), row level security, one write function `ledger_apply_op`, append-only audit trigger, notification queue, realtime publication.

## Tests
`npm run test:ledger` (1,021 checks: engine, rounding, FX, settlements, two-device sync, offline, conflicts, lock, claim, presence, CSV, charts maths, transport against mocks).
`LEDGER_TEST_DB="host=… dbname=…" npm run test:sql` runs the same operations through the JS reducer and the SQL function and compares (needs a scratch Postgres with `supabase/test-stubs.sql` then `supabase/schema.sql` loaded).

## Known limits
- The Supabase realtime client was tested against a mock, not a live project. The SQL was tested on Postgres 16 with Supabase's pieces stubbed. Try it on a real project before relying on it.
- Audit text is composed by the phone; the server fixes actor, time and order and makes the log append-only.
- Groups cannot move between Local and Supabase. Creating a group needs a connection; everything after that works offline.
- A guest can claim their profile; merging two *existing* members is not supported.
- Exchange rates come from frankfurter.app (ECB currencies); otherwise type the rate.
- Push when the app is closed needs a worker that reads `ledger_notification_queue` and sends via FCM/Web Push; the queue and trigger are in the schema.
