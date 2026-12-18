// Turns raw OCR text from a receipt or payment screenshot into transaction fields.
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");

// Digits in other scripts (Devanagari, Tamil, Arabic-Indic, Thai ...) become 0-9 so amounts and dates can be read.
const DIGIT_BASES = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50];
export function normalizeDigits(text) {
  return String(text).normalize("NFKC").replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f\u0e50-\u0e59]/g, (ch) => {
    const c = ch.charCodeAt(0), base = DIGIT_BASES.find((b) => c >= b && c <= b + 9);
    return String(c - base);
  });
}
// "Total" in common languages (no \b: word boundaries do not work for non-Latin scripts).
const TOTAL_I18N = /(कुल|योग|மொத்தம்|మొత్తం|ಒಟ್ಟು|മൊത്തം|মোট|કુલ|ਕੁੱਲ|المجموع|الإجمالي|gesamt|summe|importe|montant|totale|итого|合计|合計|총액|รวม|tổng|jumlah|toplam)/i;
const ok = (y, m, d) => y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const MON = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";

export function findDate(text) {
  let m;
  if ((m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)) && ok(+m[1], +m[2], +m[3])) return iso(m[1], m[2], m[3]);
  if ((m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) {
    let d = +m[1], mo = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    if (ok(y, mo, d)) return iso(y, mo, d);
  }
  if ((m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*(${MON})[a-z]*[\\s,.-]*(\\d{4}|\\d{2})\\b`, "i")))) {
    let y = +m[3]; if (y < 100) y += 2000;
    const mo = MONTHS[m[2].toLowerCase()];
    if (ok(y, mo, +m[1])) return iso(y, mo, m[1]);
  }
  if ((m = text.match(new RegExp(`\\b(${MON})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i")))) {
    const mo = MONTHS[m[1].toLowerCase()];
    if (ok(+m[3], mo, +m[2])) return iso(m[3], mo, m[2]);
  }
  return "";
}

const TOTAL = /grand\s*total|net\s*(amount|payable|total)|total\s*(amount|payable|due|paid)?|amount\s*(due|paid|payable)|balance\s*due|to\s*pay|you\s*paid|\bpaid\b/i;
const STRONG = /grand\s*total|net\s*(amount|payable)|amount\s*(due|paid|payable)|you\s*paid/i;
const NOT_TOTAL = /sub\s*-?\s*total|total\s*(qty|items?|quantity|discount|savings?)/i;
const NUM = /(₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
const DATE_LIKE = /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}\b/g;

export function amountCandidates(text) {
  const cands = [];
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.replace(DATE_LIKE, " ");
    const isTotal = (TOTAL.test(line) || TOTAL_I18N.test(line)) && !NOT_TOTAL.test(line);
    for (const m of line.matchAll(NUM)) {
      const digits = m[2], v = parseFloat(digits.replace(/,/g, ""));
      if (!(v > 0) || v > 10000000 || /^\d{9,}$/.test(digits)) continue;
      const sym = !!m[1], dec = /\.\d{1,2}$/.test(digits);
      let score = 5 + (dec ? 25 : 0) + (sym ? 40 : 0) + (isTotal ? (STRONG.test(line) ? 90 : 70) : 0);
      if (!dec && !sym && !isTotal) score = 1;
      cands.push({ v, score });
    }
  });
  const best = new Map();
  cands.forEach((c) => { if (!best.has(c.v) || best.get(c.v) < c.score) best.set(c.v, c.score); });
  return [...best.entries()].map(([v, score]) => ({ v, score })).sort((a, b) => b.score - a.score || b.v - a.v).slice(0, 6);
}
export function findAmount(text) { const c = amountCandidates(text); return c[0] ? c[0].v : ""; }

export function findLineItems(text) {
  const out = [];
  const skip = /tax|gst|cgst|sgst|igst|discount|change|cash|card|upi|round|total|balance|paid|tendered|qty|rate/i;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.replace(DATE_LIKE, " ").match(/^\s*(?:\d+\s*[x×]\s*)?([A-Za-z][A-Za-z0-9 .&'\/()-]{2,35}?)\s+(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})*\.\d{2}|\d+\.\d{2})\s*$/i);
    if (m && !skip.test(m[1])) out.push({ name: m[1].trim(), amount: parseFloat(m[2].replace(/,/g, "")) });
  }
  return out.slice(0, 25);
}

export function findMerchant(text) {
  const payee = text.match(/(?:paid\s+to|payment\s+to|sent\s+to|to)\s*[:\-]?\s*([A-Za-z][A-Za-z .&'-]{2,30})/i);
  if (payee && /paid\s+to|payment\s+to|sent\s+to/i.test(payee[0])) return payee[1].trim();
  const skip = /^(tax\s*invoice|invoice|receipt|bill|cash\s*memo|gstin|gst|tel|ph|phone|date|time|welcome|thank|order)/i;
  for (const l of text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 8)) {
    const letters = (l.match(/\p{L}/gu) || []).length;
    if (letters >= 3 && letters / l.length > 0.5 && !skip.test(l)) return l.replace(/[^\p{L}\p{N}\s&.'-]/gu, "").trim().slice(0, 40);
  }
  return "";
}

const CATEGORY_WORDS = {
  Food: /restaurant|cafe|coffee|pizza|burger|swiggy|zomato|biryani|bakery|dine|kitchen|food/i,
  Grocery: /supermarket|grocer(?:y|ies)|dmart|bigbasket|blinkit|zepto|kirana|vegetable|fresh|mart\b/i,
  Fuel: /petrol|diesel|fuel|\bhp\b|bharat\s*petroleum|indian\s*oil|shell|bunk/i,
  Medical: /pharmacy|chemist|medical|hospital|clinic|apollo|medplus|diagnostic/i,
  Utilities: /electricity|water\s*bill|broadband|recharge|airtel|jio|\bvi\b|gas\s*bill|bescom|tneb/i,
  Travel: /uber|\bola\b|rapido|irctc|flight|railway|metro|makemytrip|redbus|cab|taxi|toll/i,
  Shopping: /mall|fashion|amazon|flipkart|myntra|retail|apparel|store|electronics/i,
  Entertainment: /cinema|movie|pvr|inox|bookmyshow|netflix|gaming/i,
  Subscription: /subscription|prime|hotstar|spotify|youtube\s*premium/i,
  Education: /school|college|tuition|course|udemy|exam|books?\b/i,
  Insurance: /insurance|premium|\blic\b/i,
  Rent: /\brent\b|landlord/i,
  Investment: /mutual\s*fund|\bsip\b|zerodha|groww|stocks?/i,
  Salary: /salary|payroll|wages|stipend/i,
  Freelance: /freelanc\w*|client payment/i,
  Gift: /\bgift\w*/i,
  Interest: /interest credit|dividend/i,
};
export function guessCategory(text, list) {
  for (const [name, re] of Object.entries(CATEGORY_WORDS)) if (list.includes(name) && re.test(text)) return name;
  return "";
}
export function guessMethod(text, list) {
  const pick = (name, re) => (list.includes(name) && re.test(text) ? name : "");
  return pick("UPI", /\bupi\b|gpay|google\s*pay|phonepe|paytm|bhim|@(ok|ybl|paytm|axl|ibl|upi)\b/i)
    || pick("Card", /\bcard\b|visa|master\s*card|rupay|\bpos\b|debit|credit|x{2,}\s*\d{4}|\*{2,}\s*\d{4}/i)
    || pick("Cash", /\bcash\b/i)
    || pick("Bank", /neft|imps|rtgs|bank\s*transfer/i);
}

export function parseReceipt(rawText, { expense = [], methods = [] } = {}) {
  const text = normalizeDigits(rawText);
  const income = /received\s+from|credited|salary/i.test(text) && !/paid\s+to|debited/i.test(text);
  return {
    type: income ? "income" : "expense",
    amount: findAmount(text),
    amounts: amountCandidates(text).map((c) => c.v),
    items: findLineItems(text),
    date: findDate(text),
    merchant: findMerchant(text),
    category: guessCategory(text, expense),
    method: guessMethod(text, methods),
  };
}
