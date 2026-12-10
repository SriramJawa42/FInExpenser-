# FinExpenser

Expense tracker with login, roles, insights, calculators and admin-managed dropdown options.
React 18, Vite 5, Tailwind CSS 3, lucide-react, tesseract.js (in-browser OCR). No backend: everything is stored in the browser (localStorage).

## Run
    npm install
    npm run dev      # http://localhost:5173
    npm run build

First run: sign in as `admin` / `Admin@123`. You must change the password immediately.
On Windows PowerShell, if scripts are blocked: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

## Phone
See PHONE.md: HTTPS dev server for your phone (`npm run dev:phone`), deploying online, and installing as an app (PWA with offline support).

## Frozen modules (v4)
The logic of every v3 module is frozen. `frozen-modules.json` holds a checksum for each of 25 files; run `npm run verify-frozen` to confirm none changed.
v4 changed only the shell and styling: `src/index.css`, `src/components/Layout.jsx`, `src/components/Modal.jsx`, `src/App.jsx` (route and error boundary), plus the new Scan module.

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
