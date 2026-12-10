export const CURRENCIES = [
  ["INR", "₹", "Indian Rupee"], ["USD", "$", "US Dollar"], ["EUR", "€", "Euro"], ["GBP", "£", "British Pound"],
  ["AED", "AED", "UAE Dirham"], ["SGD", "S$", "Singapore Dollar"], ["AUD", "A$", "Australian Dollar"],
  ["CAD", "C$", "Canadian Dollar"], ["JPY", "¥", "Japanese Yen"],
];
export const symbolOf = (code) => (CURRENCIES.find((c) => c[0] === code) || [])[1] || code;

export function makeFmt(code = "INR") {
  const nf = new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", { style: "currency", currency: code, maximumFractionDigits: code === "JPY" ? 0 : 2, minimumFractionDigits: 0 });
  return (n) => nf.format(Number(n) || 0);
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => isoDate(new Date());
export const parseISO = (s) => new Date(`${s}T00:00:00`);
export const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return isoDate(d); };
export const addMonths = (s, n) => { const d = parseISO(s); d.setDate(1); d.setMonth(d.getMonth() + n); return isoDate(d); };
export const startOfWeek = (s) => { const d = parseISO(s); return addDays(s, -((d.getDay() + 6) % 7)); }; // Monday
export const lastOfMonth = (ym) => { const [y, m] = ym.split("-").map(Number); return isoDate(new Date(y, m, 0)); };
export const monthLabel = (ym) => parseISO(`${ym}-01`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export const sumOf = (rows) => rows.reduce((s, x) => s + x.amount, 0);
export function bucket(rows, key) {
  const o = {};
  rows.forEach((x) => { o[x[key] || "Other"] = (o[x[key] || "Other"] || 0) + x.amount; });
  return Object.entries(o).sort((a, b) => b[1] - a[1]);
}

// Adds missing monthly entries for active recurring rules, up to today.
export function applyRecurring(data) {
  const now = new Date(), end = now.getFullYear() * 12 + now.getMonth(), t0 = today();
  const tx = [...data.tx];
  for (const r of data.rec) {
    if (r.active === false) continue;
    let [y, m] = r.start.split("-").map(Number); m -= 1;
    while (y * 12 + m <= end) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      const dim = new Date(y, m + 1, 0).getDate();
      const date = `${key}-${String(Math.min(r.day, dim)).padStart(2, "0")}`;
      if (date <= t0 && !tx.some((x) => x.rid === r.id && x.date.slice(0, 7) === key)) {
        tx.push({ id: uid(), rid: r.id, type: r.type, amount: r.amount, category: r.category, method: r.method, note: r.note, date });
      }
      if (++m > 11) { m = 0; y++; }
    }
  }
  return { ...data, tx };
}

const esc = (s) => { s = String(s ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCSV = (tx) =>
  "date,type,category,amount,method,note\n" +
  [...tx].sort((a, b) => a.date.localeCompare(b.date)).map((x) => [x.date, x.type, x.category, x.amount, x.method, x.note].map(esc).join(",")).join("\n");

function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.join("")) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.join("")) rows.push(row);
  return rows;
}
export function importCSV(text) {
  const items = []; let skipped = 0;
  parseCSV(text).forEach((r, i) => {
    if (i === 0 && r[0] === "date") return;
    const amount = parseFloat(r[3]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r[0] || "") || !(amount > 0) || !["income", "expense"].includes(r[1])) { skipped++; return; }
    items.push({ id: uid(), date: r[0], type: r[1], category: r[2] || "Miscellaneous", amount, method: r[4] || "Cash", note: r[5] || "" });
  });
  return { items, skipped };
}
