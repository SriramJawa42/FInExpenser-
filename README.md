# SpendSense

Expense tracker with login, roles, insights, calculators and admin-managed dropdown options.
React 18, Vite 5, Tailwind CSS 3, lucide-react, tesseract.js (in-browser OCR). No backend: everything is stored in the browser (localStorage).

## Run
    npm install
    npm run dev      # http://localhost:5173
    npm run build

First run: sign in as `admin` / `Admin@123`. You must change the password immediately.
On Windows PowerShell, if scripts are blocked: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

## Finance Advisor
AI and on-device finance ideas with layered guardrails (finance improvement only, everything else blocked). See ADVISOR.md for setup and the guardrail design. Tests: `npm test`.

## Android app (APK)
See ANDROID.md: build an APK in the cloud with GitHub Actions (`publish-to-github.bat`, then Actions, Build Android APK), or with PWABuilder / Android Studio.

## Phone
See PHONE.md: HTTPS dev server for your phone (`npm run dev:phone`), deploying online, and installing as an app (PWA with offline support).

## Frozen modules (v4)
The logic of every v3 module is frozen. `frozen-modules.json` holds a checksum for each of 25 files; run `npm run verify-frozen` to confirm none changed.
v4 changed only the shell and styling: `src/index.css`, `src/components/Layout.jsx`, `src/components/Modal.jsx`, `src/App.jsx` (route and error boundary), plus the new Scan module.

## v8: Group Ledger
Live multi-device group expenses with offline queue, audit log, trends, budgets, CSV and PDF. See LEDGER.md. Edits to frozen files: only the route in `src/App.jsx` and one nav entry in `src/components/Layout.jsx`.

## v7: SpendSense
Renamed from FinExpenser (internal storage keys are unchanged, so existing data and accounts keep working).
- New pages: **Records** (ledger by day, swipe to delete), **Budgets** (per-category limits, savings goal), **Accounts** (balances, transfers), **Scheduled** (daily, weekly, monthly, yearly), **Help** (guide and FAQ).
- Dashboard: all-accounts balance, quick add by typing or voice ("Coffee 120"), category tiles, budget watch, upcoming schedules.
- Insights: expense-flow chart with weekday totals, account filter.
- Advisor: four instant insight buttons (daily average, month-end prediction, overspending level, saving target).
- Scan: 25 languages, AI reading (optional, server-side), paste a bank or UPI message, digits in other scripts understood.
- Settings: appearance and accent colours, app lock (PIN), hide amounts, daily reminder (Android), auto backup and restore.

## v5 changes
- Dashboard redesigned: budget gauge, pace and safe-to-spend per day, 7-day chart, top categories, welcome card for new users, undo after delete.
- Scan: bundled offline engine, two-pass reading (automatic enhanced black-and-white retry), rotate and re-scan, other-amount suggestions, detected line items, duplicate warning, merchant memory, Save all, undo.
- Add transaction: frequent-category chips, Today/Yesterday, note suggestions, "Add another"; mobile bar has a centre + button.
- Sliders on calculators, month-on-month change in Insights, quick reminder dates in To-Do, Share summary in Split, show/hide password.
- The frozen baseline was reset for v5: `npm run verify-frozen` checks the files that did not change.

## Scan module (src/pages/Scan.jsx, src/scan/)
Upload, drag and drop, paste (Ctrl+V) or take a photo of a receipt or payment screenshot. Text is read in the browser with Tesseract.js and parsed into amount, date, merchant, category and payment method (category and method are only picked from the admin-managed lists). Review and edit, then save as a transaction.
- Download per scan: image, data (CSV), extracted text.
- Saved receipts library (IndexedDB): view, download image or CSV, delete, download all data as CSV, back up with images (JSON), restore from backup.
- The OCR engine and language data download from a CDN on first use, so the first scan needs internet. Accuracy depends on photo quality; always review the fields.
- The main JSON backup in Settings does not include receipt images; use the Scan module's own backup.

## Pages
- Dashboard: quick actions, monthly budget, today's spending, daily/weekly/monthly/custom list with search, add/edit/delete.
- Insights: month, year and custom range, calendar with daily totals, category donut, category summary, statement export (CSV, PDF via print).
- Settings: General (name, budget, currency, demo data, JSON backup/restore, CSV import, password), Recurring, Categories, Activity, Users (admin).
- Scan: image to transaction, with upload and download.
- Quick tools: To-Do & Reminders, Split Bills & Groups, Income Tax & GST, SIP & Mutual Funds, Loan & EMI, Savings FD & RD, Financial Hub.

## Roles and permissions (src/auth/permissions.js)
- admin: everything a user can do, plus `options:manage` (add, rename, merge and remove categories, income categories and payment methods, in Settings > Categories or directly under the dropdowns in Add transaction), `users:manage`, all-user insights and the full activity log.
- user: own transactions, insights, tools and activity. Dropdown options are read-only.

Removing an option that is still used is blocked; merge it into another option instead (this updates every user's records).

## AAA
- Authentication: PBKDF2-SHA256 hashed passwords, lockout after 5 failed attempts, 30 minute idle timeout, forced change for new or reset passwords.
- Authorization: role checks on every admin action.
- Accounting: sign-ins, option changes, transaction changes, user changes and downloads go to the activity log.

## Important
Front-end only. Anyone with access to the browser can read or edit stored data, so this demonstrates access control but does not enforce it securely. For real security, move users, data, options and the audit log to a server that enforces roles.
Tax figures are estimates for a resident individual; verify at incometax.gov.in.
