// Turns a Gmail message into a draft transaction. Bank alerts are trusted (preselected); other receipts need a check.
import { parseReceipt, findDate, guessCategory, guessMethod, normalizeDigits } from "../scan/parse";
import { DEFAULTS } from "../options";
import { isoDate } from "../utils";

const CUR = "(?:rs\\.?|inr|₹)";
const AMT = "([\\d,]+(?:\\.\\d{1,2})?)";
const VERB = "(debited|credited|spent|paid|withdrawn|sent|received|purchase)";
const A1 = new RegExp(`${CUR}\\s*${AMT}\\s*(?:has been|was|is|have been)?\\s*${VERB}`, "i");
const A2 = new RegExp(`${VERB}[^.\\n]{0,40}?${CUR}\\s*${AMT}`, "i");
const INCOME = /credited|received/i;

export function optionLists() {
  try { const r = JSON.parse(localStorage.getItem("finexpenser:options")); if (r && r.expense) return { ...DEFAULTS, ...r }; } catch { /* use defaults */ }
  return DEFAULTS;
}

function merchantOf(flat, from, subject) {
  const m = flat.match(/(?:to VPA|VPA|towards|at|to)\s+([A-Za-z0-9][A-Za-z0-9 .&@'_-]{2,30}?)(?=\s+(?:on|via|ref|upi|using|from|has)\b|[.,]|$)/i);
  if (m && !/^(your|the|a|an|account|a\/c|bank)\b/i.test(m[1])) return m[1].trim();
  const name = (from.match(/^\s*"?([^"<]+?)"?\s*</) || [])[1];
  return (name || subject || "").trim().slice(0, 40);
}

export function emailToTx(mail, lists = optionLists()) {
  const raw = normalizeDigits(`${mail.subject}\n${mail.text}`);
  const flat = raw.replace(/\s+/g, " ");
  const a = flat.match(A1), b = !a && flat.match(A2);
  const alert = !!(a || b);
  let amount = a ? a[1] : b ? b[2] : "";
  const verb = a ? a[2] : b ? b[1] : "";
  const parsed = parseReceipt(raw, { expense: lists.expense, methods: lists.methods });
  amount = parseFloat(String(amount).replace(/,/g, "")) || Number(parsed.amount) || 0;
  if (!(amount > 0)) return null;
  const type = alert ? (INCOME.test(verb) ? "income" : "expense") : parsed.type;
  const mailDate = isoDate(mail.date);
  let date = findDate(flat) || mailDate;
  if (date > isoDate(new Date()) || Math.abs(new Date(date) - mail.date) > 45 * 86400000) date = mailDate;
  const merchant = alert ? merchantOf(flat, mail.from, mail.subject) : parsed.merchant || merchantOf(flat, mail.from, mail.subject);
  const cats = type === "income" ? lists.income : lists.expense;
  const category = guessCategory(`${merchant} ${mail.subject} ${flat}`, cats) || (type === "income" ? "Other" : "Miscellaneous");
  const method = guessMethod(flat, lists.methods) || lists.methods[0] || "Bank";
  return {
    gmailId: mail.id, sure: alert, subject: mail.subject, merchant,
    tx: { type, amount, category: cats.includes(category) ? category : cats[0], method, date, note: `Gmail: ${merchant || mail.subject}`.slice(0, 80) },
  };
}
