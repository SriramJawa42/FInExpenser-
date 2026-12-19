// Pure helpers behind the Trends and Budget screens. Dates are bucketed in the viewer's local time zone
// (timestamps are stored in UTC).
import { computeBalances } from "./engine.js";
import { budgetStatus } from "./engine.js";

const DAY = 86400000;
export function rangeBounds(range, nowMs, custom = {}) {
  if (range === "7d") return { from: nowMs - 7 * DAY, to: nowMs };
  if (range === "30d") return { from: nowMs - 30 * DAY, to: nowMs };
  if (range === "custom") return { from: custom.from ? new Date(`${custom.from}T00:00:00`).getTime() : 0, to: custom.to ? new Date(`${custom.to}T23:59:59.999`).getTime() : nowMs };
  return { from: 0, to: Infinity };
}
export const liveInRange = (expenses, { from, to }) => expenses.filter((e) => { if (e.isDeleted) return false; const t = new Date(e.spentAt).getTime(); return t >= from && t <= to; });

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function bucketKey(ms, bucket) {
  const d = new Date(ms);
  if (bucket === "month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (bucket === "week") { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(m); }
  return dayKey(d);
}

// metric "paid": what each member put in. metric "share": each member's share of the bills.
export function timeSeries(expenses, memberIds, { metric = "share", bucket } = {}) {
  if (!expenses.length) return { bucket: bucket || "day", labels: [], total: [], perMember: {} };
  const times = expenses.map((e) => new Date(e.spentAt).getTime());
  const span = (Math.max(...times) - Math.min(...times)) / DAY;
  const b = bucket || (span <= 45 ? "day" : span <= 200 ? "week" : "month");
  const total = new Map(), per = Object.fromEntries(memberIds.map((id) => [id, new Map()]));
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  expenses.forEach((e, i) => {
    const k = bucketKey(times[i], b);
    add(total, k, e.baseAmountMinor);
    (metric === "paid" ? e.payersBase : e.shares).forEach((x) => { if (per[x.memberId]) add(per[x.memberId], k, x.amountMinor); });
  });
  const labels = [...total.keys()].sort();
  return { bucket: b, labels, total: labels.map((k) => total.get(k)), perMember: Object.fromEntries(memberIds.map((id) => [id, labels.map((k) => per[id].get(k) || 0)])) };
}

export const CATS = ["Food", "Travel", "Stay", "Utilities", "Other"];
export function categoryTotals(expenses) {
  const m = new Map(CATS.map((c) => [c, 0]));
  expenses.forEach((e) => { const c = CATS.includes(e.category) ? e.category : "Other"; m.set(c, m.get(c) + e.baseAmountMinor); });
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}
export const memberComparison = (memberIds, expenses) => computeBalances(memberIds, expenses).rows;

// Personal limit: a member's cumulative share against their own budget. Group limit: total spend against the group budget.
export function budgetRows(view) {
  const ids = Object.keys(view.members), exps = Object.values(view.expenses).filter((e) => !e.isDeleted);
  const { rows } = computeBalances(ids, exps);
  const out = rows.map((r) => ({ id: r.memberId, name: view.members[r.memberId]?.name, usedMinor: r.split, budgetMinor: view.members[r.memberId]?.budgetMinor || null, scope: "personal" }));
  out.push({ id: "group", name: "Whole group", usedMinor: exps.reduce((s, e) => s + e.baseAmountMinor, 0), budgetMinor: view.group.budgetMinor || null, scope: "group" });
  return out.filter((x) => x.budgetMinor > 0).map((x) => ({ ...x, ...budgetStatus(x.usedMinor, x.budgetMinor) }));
}
export const crossedThresholds = (prevPct, pct) => [80, 100].filter((t) => prevPct < t && pct >= t);
