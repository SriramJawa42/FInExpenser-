// CSV export and import. RFC 4180: CRLF line ends, fields with comma, quote or line break are quoted and quotes
// doubled. A UTF-8 byte-order mark is added by the download helper so Excel shows ₹ correctly.
// Every expense row carries its Expense ID, so importing the same file twice never creates duplicates.
import { fromMinor, toMinor } from "./money.js";
import { computeExpense } from "./engine.js";

export const LEDGER_HEADER = ["Expense ID", "Date", "Expense Title", "Category", "Paid By (with amounts)", "Total Amount", "Currency", "Base Currency Amount", "Split Type", "Member Shares", "Status", "Notes"];
export const MEMBER_HEADER = ["Member Name", "Individual Spend", "Split Amount", "Net Balance"];

const q = (v) => { const s = String(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows) => rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
// Spreadsheet formula injection: text starting with = + - @ would run as a formula in Excel. Prefix with an apostrophe.
const safe = (s) => (/^[=+\-@\t\r]/.test(String(s ?? "")) ? `'${s}` : String(s ?? ""));
const unsafe = (s) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);
const nm = (members, id) => (members[id]?.name || id).replace(/[;]/g, ",").replace(/:/g, " ");

export function buildLedgerCsv(view) {
  const cur = view.group.baseCurrency;
  const rows = Object.values(view.expenses).sort((a, b) => (a.spentAt < b.spentAt ? -1 : a.spentAt > b.spentAt ? 1 : a.id < b.id ? -1 : 1));
  const body = rows.map((e) => [
    e.id, e.spentAt, safe(e.title), e.category || "Other",
    e.payers.map((p) => `${nm(view.members, p.memberId)}:${fromMinor(p.amountMinor, e.currency)}`).join("; "),
    fromMinor(e.amountMinor, e.currency), e.currency, fromMinor(e.baseAmountMinor, cur), e.splitType,
    e.shares.map((s) => `${nm(view.members, s.memberId)}:${fromMinor(s.shareInCurrency ?? s.amountMinor, e.currency)}`).join("; "),
    e.isDeleted ? "deleted" : "active", safe(e.notes || ""),
  ]);
  return toCsv([LEDGER_HEADER, ...body]);
}

export function buildMemberCsv(balanceRows, members, currency) {
  return toCsv([MEMBER_HEADER, ...balanceRows.map((r) => [safe(members[r.memberId]?.name || r.memberId), fromMinor(r.spend, currency), fromMinor(r.split, currency), fromMinor(r.net, currency)])]);
}

// RFC 4180 parser: handles quoted fields, doubled quotes, embedded commas and line breaks, CRLF or LF, a BOM.
export function parseCsv(text) {
  const src = String(text).replace(/^\uFEFF/, "");
  const rows = []; let row = [], f = "", inQ = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQ) { if (c === '"') { if (src[i + 1] === '"') { f += '"'; i++; } else inQ = false; } else f += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(f); f = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const pairs = (s) => String(s || "").split(";").map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.lastIndexOf(":"); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; });

// Turn an exported ledger back into expenses. Rows whose Expense ID already exists are skipped, so the same
// file can be imported again safely. Shares come back as exact amounts. Names must match members of the group.
export function importLedgerCsv(text, { baseCurrency, members, existingIds }) {
  const rows = parseCsv(text);
  const out = { expenses: [], skipped: [], errors: [] };
  if (!rows.length || LEDGER_HEADER.some((h, i) => rows[0][i]?.trim() !== h)) { out.errors.push("This is not a SpendSense expense ledger CSV (header row differs)."); return out; }
  const byName = new Map(Object.values(members).map((m) => [m.name.replace(/[;]/g, ",").replace(/:/g, " ").toLowerCase(), m.id]));
  const seen = new Set(existingIds);
  rows.slice(1).forEach((r, k) => {
    const line = k + 2, [id, date, title, category, paidBy, total, cur, base, , shares, status, notes] = r;
    if (!id) return out.errors.push(`Line ${line}: no Expense ID`);
    if (seen.has(id)) return out.skipped.push({ line, id, reason: "already in the group" });
    try {
      const resolve = (name) => { const m = byName.get(name.toLowerCase()); if (!m) throw new Error(`unknown member "${name}"`); return m; };
      const amountMinor = toMinor(total, cur), baseMinor = toMinor(base, baseCurrency);
      if (amountMinor == null || baseMinor == null) throw new Error("amount is not a number");
      const payers = pairs(paidBy).map(([n, a]) => ({ memberId: resolve(n), amountMinor: toMinor(a, cur) }));
      const entries = pairs(shares).map(([n, a]) => ({ memberId: resolve(n), amountMinor: toMinor(a, cur) }));
      const fx = cur === baseCurrency ? "1" : (() => { const num = BigInt(baseMinor) * 100000000n, den = BigInt(amountMinor); return `${num / den / 100000000n}.${String((num / den) % 100000000n).padStart(8, "0")}`; })();
      const e = computeExpense({ id, title: unsafe(title), category: category || "Other", notes: unsafe(notes || ""), spentAt: date, currency: cur, amountMinor, baseAmountMinor: baseMinor, fxRate: fx, payers, splitType: "exact", split: { entries } }, { baseCurrency });
      seen.add(id);
      out.expenses.push({ expense: e, deleted: status === "deleted" });
    } catch (err) { out.errors.push(`Line ${line}: ${err.message}`); }
  });
  return out;
}
