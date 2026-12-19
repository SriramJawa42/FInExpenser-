// Pure calculation engine for the group ledger. No I/O, no clocks, no randomness: the same input gives the
// same output on every device. All amounts are integer minor units.
import { convertMinor, MoneyError } from "./money.js";

export class EngineError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}
export const SPLIT_TYPES = ["equal", "exact", "percentage", "shares", "itemized"];
export const CATEGORIES = ["Food", "Travel", "Stay", "Utilities", "Other"];

// Largest-remainder apportionment: split `total` into integers proportional to `weights`, summing exactly to
// `total`. Leftover units go to the largest fractional remainders; ties go to the lowest `rank` (default: index).
export function apportion(total, weights, rank) {
  if (!Number.isInteger(total) || total < 0) throw new EngineError("BAD_TOTAL", "Amount must be a non-negative integer");
  const n = weights.length;
  if (n === 0) { if (total === 0) return []; throw new EngineError("NO_PARTIES", "Nobody to split between"); }
  const w = weights.map((x) => { if (!Number.isInteger(x) || x < 0) throw new EngineError("BAD_WEIGHT", "Weights must be non-negative integers"); return BigInt(x); });
  const sum = w.reduce((a, b) => a + b, 0n);
  if (sum === 0n) { if (total === 0) return weights.map(() => 0); throw new EngineError("ZERO_WEIGHTS", "Nothing to split by"); }
  const T = BigInt(total);
  const base = w.map((x) => (T * x) / sum), rem = w.map((x) => (T * x) % sum);
  let left = Number(T - base.reduce((a, b) => a + b, 0n));
  const order = [...weights.keys()].sort((i, j) => (rem[i] === rem[j] ? (rank ? rank[i] - rank[j] : i - j) : rem[i] > rem[j] ? -1 : 1));
  const out = base.map(Number);
  for (let k = 0; k < left; k++) out[order[k]] += 1;
  return out;
}

// Tie-break order for leftover paise: the primary (first) payer first, then everyone else by member id.
function rankFor(ids, primary) {
  const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return ids.map((id) => (id === primary ? -1 : sorted.indexOf(id)));
}
const uniq = (a) => [...new Set(a)];
const sumOf = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);

// Shares in the EXPENSE currency (sum === expense total) for each split type.
export function computeShares(e) {
  const s = e.split || {};
  const primary = e.payers?.[0]?.memberId;
  const total = e.amountMinor;
  const byRank = (ids, weights, tot = total) => {
    const out = apportion(tot, weights, rankFor(ids, primary));
    return ids.map((id, i) => [id, out[i]]);
  };
  const fold = (pairs) => { const m = new Map(); pairs.forEach(([id, v]) => m.set(id, (m.get(id) || 0) + v)); return [...m].map(([memberId, amountMinor]) => ({ memberId, amountMinor })); };
  switch (e.splitType) {
    case "equal": {
      const ids = uniq(s.members || []);
      if (!ids.length) throw new EngineError("NO_PARTIES", "Pick at least one person to split with");
      return fold(byRank(ids, ids.map(() => 1)));
    }
    case "exact": {
      const en = s.entries || [];
      if (!en.length) throw new EngineError("NO_PARTIES", "Pick at least one person to split with");
      if (sumOf(en, (x) => x.amountMinor) !== total) throw new EngineError("SPLIT_SUM", "Exact amounts must add up to the total");
      return fold(en.map((x) => [x.memberId, x.amountMinor]));
    }
    case "percentage": {
      const en = s.entries || [];
      if (!en.length) throw new EngineError("NO_PARTIES", "Pick at least one person to split with");
      if (sumOf(en, (x) => x.bp) !== 10000) throw new EngineError("SPLIT_SUM", "Percentages must add up to 100%");
      return fold(byRank(en.map((x) => x.memberId), en.map((x) => x.bp)));
    }
    case "shares": {
      const en = s.entries || [];
      if (!en.length) throw new EngineError("NO_PARTIES", "Pick at least one person to split with");
      if (en.some((x) => !Number.isInteger(x.shares) || x.shares <= 0)) throw new EngineError("BAD_WEIGHT", "Shares must be whole numbers above zero");
      return fold(byRank(en.map((x) => x.memberId), en.map((x) => x.shares)));
    }
    case "itemized": {
      const items = s.items || [], tax = s.taxMinor || 0, tip = s.tipMinor || 0;
      if (!items.length) throw new EngineError("NO_ITEMS", "Add at least one item");
      const sub = new Map();
      items.forEach((it) => {
        const ids = uniq(it.memberIds || []);
        if (!ids.length) throw new EngineError("UNASSIGNED_ITEM", `Assign "${it.name || "item"}" to at least one person`);
        const part = apportion(it.amountMinor, ids.map(() => 1), rankFor(ids, primary));
        ids.forEach((id, i) => sub.set(id, (sub.get(id) || 0) + part[i]));
      });
      const ids = [...sub.keys()], subs = ids.map((id) => sub.get(id));
      const extra = apportion(tax + tip, subs.some((v) => v > 0) ? subs : subs.map(() => 1), rankFor(ids, primary));
      return ids.map((memberId, i) => ({ memberId, amountMinor: subs[i] + extra[i] }));
    }
    default: throw new EngineError("BAD_SPLIT", `Unknown split type "${e.splitType}"`);
  }
}

// Validate an expense and fill in everything derived from it: total (itemized), base-currency amount with the
// locked rate, base-currency payers and base-currency shares (SplitDetail). Throws EngineError / MoneyError.
export function computeExpense(input, { baseCurrency }) {
  const e = { ...input, payers: (input.payers || []).filter((p) => p.amountMinor > 0) };
  if (e.splitType === "itemized") {
    const it = e.split?.items || [];
    e.amountMinor = sumOf(it, (x) => x.amountMinor) + (e.split?.taxMinor || 0) + (e.split?.tipMinor || 0);
  }
  if (!Number.isInteger(e.amountMinor) || e.amountMinor <= 0) throw new EngineError("BAD_AMOUNT", "Enter an amount above zero");
  if (!e.payers.length) throw new EngineError("NO_PAYER", "Say who paid");
  if (new Set(e.payers.map((p) => p.memberId)).size !== e.payers.length) throw new EngineError("DUP_PAYER", "A payer is listed twice");
  if (sumOf(e.payers, (p) => p.amountMinor) !== e.amountMinor) throw new EngineError("PAYER_SUM", "Amounts paid must add up to the total");
  const cur = e.currency || baseCurrency;
  let base, fx;
  if (cur === baseCurrency) { base = e.amountMinor; fx = "1"; }
  else if (Number.isInteger(input.baseAmountMinor) && input.fxRate) { base = input.baseAmountMinor; fx = String(input.fxRate); }
  else { if (!input.fxRate) throw new MoneyError("BAD_RATE", "Enter the exchange rate"); fx = String(input.fxRate); base = convertMinor(e.amountMinor, cur, baseCurrency, fx); }
  const sharesC = computeShares(e);
  const primary = e.payers[0].memberId;
  const pIds = e.payers.map((p) => p.memberId), sIds = sharesC.map((x) => x.memberId);
  const pBase = apportion(base, e.payers.map((p) => p.amountMinor), rankFor(pIds, primary));
  const sBase = apportion(base, sharesC.map((x) => x.amountMinor), rankFor(sIds, primary));
  return {
    ...e, currency: cur, fxRate: fx, baseAmountMinor: base,
    payersBase: e.payers.map((p, i) => ({ memberId: p.memberId, amountMinor: pBase[i] })),
    shares: sharesC.map((x, i) => ({ memberId: x.memberId, amountMinor: sBase[i], shareInCurrency: x.amountMinor })),
  };
}

// Cheap consistency check used by the reducer/server on every incoming expense.
export function verifyExpense(e) {
  const errs = [];
  if (!Number.isInteger(e.baseAmountMinor) || e.baseAmountMinor <= 0) errs.push("base amount");
  if (sumOf(e.payersBase || [], (p) => p.amountMinor) !== e.baseAmountMinor) errs.push("payers do not add up");
  if (sumOf(e.shares || [], (p) => p.amountMinor) !== e.baseAmountMinor) errs.push("shares do not add up");
  if (sumOf(e.payers || [], (p) => p.amountMinor) !== e.amountMinor) errs.push("payers (original currency) do not add up");
  return errs;
}

const live = (rows) => rows.filter((r) => !r.isDeleted);

// Per member: S (paid), A (share), B = S - A (strict), then settlements, then what is still owed.
export function computeBalances(memberIds, expenses, settlements = []) {
  const row = new Map(memberIds.map((id) => [id, { memberId: id, spend: 0, split: 0, net: 0, settledOut: 0, settledIn: 0, remaining: 0 }]));
  const get = (id) => { if (!row.has(id)) row.set(id, { memberId: id, spend: 0, split: 0, net: 0, settledOut: 0, settledIn: 0, remaining: 0 }); return row.get(id); };
  live(expenses).forEach((e) => {
    e.payersBase.forEach((p) => { get(p.memberId).spend += p.amountMinor; });
    e.shares.forEach((p) => { get(p.memberId).split += p.amountMinor; });
  });
  live(settlements).forEach((s) => { get(s.fromMemberId).settledOut += s.amountMinor; get(s.toMemberId).settledIn += s.amountMinor; });
  const rows = [...row.values()].map((r) => ({ ...r, net: r.spend - r.split, remaining: r.spend - r.split + r.settledOut - r.settledIn }));
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const check = { totalSpend: sum("spend"), totalSplit: sum("split"), ok: sum("spend") === sum("split") && sum("net") === 0 && sum("remaining") === 0 };
  return { rows, check };
}

// Minimum-transaction settlement. Members who owe and are owed are grouped into the largest number of
// independent zero-sum groups (exact bitmask search, up to 18 people); a group of k people needs k-1 payments.
// Larger groups fall back to a greedy match. Output is deterministic.
export function simplifySettlements(remaining) {
  const entries = Object.entries(remaining).filter(([, v]) => v !== 0).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  if (!entries.length) return [];
  const greedy = (list) => {
    const cr = list.filter(([, v]) => v > 0).map(([id, v]) => [id, v]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const db = list.filter(([, v]) => v < 0).map(([id, v]) => [id, -v]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const out = []; let i = 0, j = 0;
    while (i < db.length && j < cr.length) {
      const a = Math.min(db[i][1], cr[j][1]);
      out.push({ from: db[i][0], to: cr[j][0], amountMinor: a });
      db[i][1] -= a; cr[j][1] -= a;
      if (db[i][1] === 0) i++;
      if (cr[j][1] === 0) j++;
    }
    return out;
  };
  const n = entries.length;
  if (n > 18) return greedy(entries);
  const N = 1 << n, sum64 = new Array(N).fill(0);
  for (let m = 1; m < N; m++) { const low = m & -m, i = 31 - Math.clz32(low); sum64[m] = sum64[m ^ low] + entries[i][1]; }
  const dp = new Int16Array(N), from = new Int8Array(N);
  for (let m = 1; m < N; m++) {
    let best = -1, bi = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) { const v = dp[m ^ (1 << i)]; if (v > best) { best = v; bi = i; } }
    dp[m] = best + (sum64[m] === 0 ? 1 : 0); from[m] = bi;
  }
  // Walk back from the full set; every zero-sum prefix ends one independent group.
  const order = []; let m = N - 1;
  while (m) { order.push(from[m]); m ^= 1 << from[m]; }
  order.reverse();
  const groups = []; let cur = [], acc = 0;
  order.forEach((i) => { cur.push(entries[i]); acc += entries[i][1]; if (acc === 0) { groups.push(cur); cur = []; } });
  return groups.flatMap((g) => greedy(g));
}

// upi://pay deep link with the exact amount. Only for INR; needs the payee's UPI id.
export function upiLink({ vpa, name, amountMinor, note, currency = "INR" }) {
  if (currency !== "INR" || !vpa || !(amountMinor > 0)) return null;
  const am = `${Math.floor(amountMinor / 100)}.${String(amountMinor % 100).padStart(2, "0")}`;
  const q = [["pa", vpa], ["pn", name || ""], ["am", am], ["cu", "INR"], ["tn", note || "Settle up"]].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `upi://pay?${q}`;
}

export function budgetStatus(splitMinor, budgetMinor) {
  if (!(budgetMinor > 0)) return null;
  const pct = Math.floor((splitMinor * 100) / budgetMinor);
  return { pct, level: pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok", leftMinor: budgetMinor - splitMinor };
}
