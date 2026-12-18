// "Coffee 120", "lunch 250 upi", "salary 50000", "uber 180 yesterday" -> transaction fields.
import { addDays, today } from "../utils";
import { findDate, guessCategory, guessMethod } from "./parse";

const INCOME_WORDS = /\b(salary|income|received|credited|refund|bonus|got paid|earned)\b/i;
const NUM = /(?:₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:rs|rupees|inr|k))?/gi;

export function parseQuick(input, { expense = [], income = [], methods = [], merchantMap = {} } = {}) {
  let t = String(input || "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  let date = today();
  if (/\bday before yesterday\b/i.test(t)) { date = addDays(today(), -2); t = t.replace(/\bday before yesterday\b/i, " "); }
  else if (/\byesterday\b/i.test(t)) { date = addDays(today(), -1); t = t.replace(/\byesterday\b/i, " "); }
  else if (/\btoday\b/i.test(t)) t = t.replace(/\btoday\b/i, " ");
  else { const d = findDate(t); if (d) { date = d; t = t.replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/, " "); } }

  let amount = "", m, last = null;
  for (m of t.matchAll(NUM)) last = m;
  if (last) { amount = parseFloat(last[1].replace(/,/g, "")); if (/k\b/i.test(last[0]) && /\d\s*k$/i.test(last[0])) amount *= 1000; t = t.replace(last[0], " "); }
  const type = INCOME_WORDS.test(input) ? "income" : "expense";
  const title = t.replace(/\b(on|via|using|by|paid|for|spent|rs|rupees|inr)\b/gi, " ").replace(/\b(upi|gpay|phonepe|paytm|cash|card|bank)\b/gi, " ").replace(/\s+/g, " ").trim();
  const key = title.toLowerCase().replace(/[^a-z]/g, "").slice(0, 24);
  const mem = merchantMap[key];
  const list = type === "income" ? income : expense;
  const category = (mem && list.includes(mem.category) ? mem.category : "") || guessCategory(`${title} ${input}`, list);
  const method = (mem && methods.includes(mem.method) ? mem.method : "") || guessMethod(input, methods);
  return { type, amount, category, method, date, note: title ? title[0].toUpperCase() + title.slice(1, 60) : "" };
}
