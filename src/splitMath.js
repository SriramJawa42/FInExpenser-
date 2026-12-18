// Shared maths for the Split page, the dashboard Split card and exports.
// Items are { kind: "expense" | "settle", ... }. Deleted items stay in the list (so they can be restored) but never count.
export const r2 = (n) => Math.round(n * 100) / 100;
const cents = (n) => Math.round(Number(n || 0) * 100);

export const SPLIT_MODES = [["equal", "Equally"], ["exact", "Amounts"], ["percent", "Percent"], ["shares", "Shares"]];
export const MODE_LABEL = { equal: "equal split", exact: "by amounts", percent: "by percent", shares: "by shares" };
export const CATS = ["Food", "Travel", "Stay", "Shopping", "Bills", "Fun", "Other"];

export const live = (g) => g.items.filter((i) => !i.deleted);
export const expenses = (g) => live(g).filter((i) => i.kind !== "settle");
export const settlements = (g) => live(g).filter((i) => i.kind === "settle");
export const deletedItems = (g) => g.items.filter((i) => i.deleted);
export const totalSpend = (g) => r2(expenses(g).reduce((s, i) => s + i.amount, 0));

// Splits `total` (in cents) by weights without losing a paisa: the leftover cents go to the largest remainders.
export function allocate(total, names, weights = {}) {
  let w = names.map((n) => Math.max(0, Number(weights[n]) || 0));
  let sum = w.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) { w = names.map(() => 1); sum = names.length; }
  if (!names.length) return {};
  const raw = w.map((x) => (total * x) / sum), base = raw.map(Math.floor);
  const rem = total - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; k < rem; k++) base[order[k % order.length][1]]++;
  return Object.fromEntries(names.map((n, i) => [n, base[i] / 100]));
}

// What each person owes for one expense. Always adds up to the bill exactly.
export function shareMap(i) {
  const names = i.split || [], mode = i.mode || "equal";
  const weights = mode === "equal" ? {} : i.alloc || {};
  return allocate(cents(i.amount), names, weights);
}

// Checks the numbers typed for an unequal split. Returns { ok, error, left }.
export function validateAlloc({ mode, amount, split, alloc }) {
  if (!(amount > 0)) return { ok: false, error: "Enter the amount first.", left: 0 };
  if (!split.length) return { ok: false, error: "Pick at least one person.", left: 0 };
  if (mode === "equal") return { ok: true, left: 0 };
  const sum = split.reduce((s, n) => s + (Number(alloc?.[n]) || 0), 0);
  if (mode === "exact") { const left = r2(amount - sum); return Math.abs(left) < 0.01 ? { ok: true, left: 0 } : { ok: false, left, error: left > 0 ? `${left.toFixed(2)} still to assign.` : `Amounts are ${(-left).toFixed(2)} over the bill.` }; }
  if (mode === "percent") { const left = r2(100 - sum); return Math.abs(left) < 0.01 ? { ok: true, left: 0 } : { ok: false, left, error: left > 0 ? `${left}% still to assign.` : `Percentages are ${-left}% over 100.` }; }
  if (split.some((n) => (Number(alloc?.[n]) || 0) < 0)) return { ok: false, error: "Shares cannot be negative.", left: 0 };
  return sum > 0 ? { ok: true, left: 0 } : { ok: false, error: "Give at least one person a share.", left: 0 };
}

// Net balance per member: positive = gets back, negative = owes. Settlements included, deleted entries ignored.
export function balances(g) {
  const c = Object.fromEntries(g.members.map((m) => [m, 0]));
  live(g).forEach((i) => {
    if (i.kind === "settle") { c[i.from] = (c[i.from] || 0) + cents(i.amount); c[i.to] = (c[i.to] || 0) - cents(i.amount); return; }
    c[i.paidBy] = (c[i.paidBy] || 0) + cents(i.amount);
    Object.entries(shareMap(i)).forEach(([n, v]) => { c[n] = (c[n] || 0) - cents(v); });
  });
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / 100]));
}

// Fewest payments that settle everyone (biggest debtor pays biggest creditor first).
export function suggest(net) {
  const cr = [], db = [];
  Object.entries(net).forEach(([n, v]) => { const r = r2(v); if (r > 0.009) cr.push([n, r]); else if (r < -0.009) db.push([n, -r]); });
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const a = Math.min(db[i][1], cr[j][1]);
    out.push({ from: db[i][0], to: cr[j][0], amount: r2(a) });
    db[i][1] -= a; cr[j][1] -= a;
    if (db[i][1] < 0.01) i++;
    if (cr[j][1] < 0.01) j++;
  }
  return out;
}

// Per member: spent = their share of every expense, paid = cash they put in, pct = spent / group total.
export function memberStats(g) {
  const total = totalSpend(g), net = balances(g);
  return g.members.map((m) => {
    let spent = 0, paid = 0, count = 0;
    expenses(g).forEach((i) => {
      const s = shareMap(i)[m];
      if (s != null && i.split.includes(m)) { spent += s; count++; }
      if (i.paidBy === m) paid += i.amount;
    });
    return { name: m, spent: r2(spent), paid: r2(paid), count, net: r2(net[m] || 0), pct: total > 0 ? (spent / total) * 100 : 0 };
  });
}

export function categoryTotals(g) {
  const out = {};
  expenses(g).forEach((i) => { const k = i.cat || "Other"; out[k] = (out[k] || 0) + i.amount; });
  const total = totalSpend(g);
  return Object.entries(out).map(([name, amount]) => ({ name, amount: r2(amount), pct: total > 0 ? (amount / total) * 100 : 0 })).sort((a, b) => b.amount - a.amount);
}

// Live entries that involve one member (they paid, were in the split, or are part of a settlement), with their own share.
export function itemsFor(g, m) {
  return live(g).filter((i) => (i.kind === "settle" ? i.from === m || i.to === m : i.paidBy === m || i.split.includes(m)))
    .map((i) => (i.kind === "settle" ? i : { ...i, myShare: i.split.includes(m) ? shareMap(i)[m] || 0 : 0, iPaid: i.paidBy === m }));
}

// Which group member is the signed-in person? The one this phone picked, "You", or the first name of their display name.
export function me(g, user) {
  if (g.me && g.members.includes(g.me)) return g.me;
  const first = String(user?.name || "").split(" ")[0].toLowerCase();
  return g.members.find((m) => m.toLowerCase() === "you") || g.members.find((m) => m.toLowerCase() === first) || null;
}

// ---------- UPI and CSV ----------
export const validVpa = (v) => /^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(String(v || "").trim());
export const upiLink = ({ vpa, name, amount, note, cur = "INR" }) =>
  `upi://pay?pa=${encodeURIComponent(vpa.trim())}&pn=${encodeURIComponent(name || "")}&am=${Number(amount).toFixed(2)}&cu=${cur}&tn=${encodeURIComponent(note || "SpendSense settle up")}`;

const q = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const row = (a) => a.map(q).join(",");
export function expensesCsv(g) {
  const head = ["Date", "Description", "Category", "Paid by", "Amount", "Split type", ...g.members.map((m) => `${m} share`), "Edited by"];
  const lines = [row(head)];
  [...live(g)].sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.ts || 0) - (b.ts || 0)).forEach((i) => {
    if (i.kind === "settle") { lines.push(row([i.date, `Settlement: ${i.from} paid ${i.to}`, "Settlement", i.from, i.amount, "settlement", ...g.members.map(() => ""), i.by || ""])); return; }
    const sm = shareMap(i);
    lines.push(row([i.date, i.desc, i.cat || "Other", i.paidBy, i.amount, MODE_LABEL[i.mode || "equal"], ...g.members.map((m) => (sm[m] != null ? sm[m] : "")), i.by || ""]));
  });
  return lines.join("\r\n");
}
export function summaryCsv(g) {
  const net = balances(g), lines = [row(["Member", "Spent (share)", "Paid", "Balance", "Status"])];
  memberStats(g).forEach((s) => lines.push(row([s.name, s.spent, s.paid, net[s.name] ?? 0, net[s.name] > 0.009 ? "gets back" : net[s.name] < -0.009 ? "owes" : "settled"])));
  lines.push(row(["Total", totalSpend(g), "", "", ""]));
  const plan = suggest(net);
  if (plan.length) { lines.push(""); lines.push(row(["Settle up", "From", "To", "Amount"])); plan.forEach((p) => lines.push(row(["", p.from, p.to, p.amount]))); }
  return lines.join("\r\n");
}
