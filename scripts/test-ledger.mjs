import { toMinor, fromMinor, convertMinor, formatMinor } from "../src/ledger/money.js";
import { apportion, computeExpense, computeBalances, simplifySettlements, upiLink, budgetStatus, verifyExpense } from "../src/ledger/engine.js";
import { occurrencesUpTo } from "../src/ledger/recurring.js";
import { LocalTransport } from "../src/ledger/transports/local.js";
import { GroupSession, createGroup, joinGroup } from "../src/ledger/sync.js";

let fail = 0, n = 0;
const t = (name, ok) => { n++; if (!ok) { fail++; console.log("FAIL:", name); } };
const eq = (name, a, b) => t(name + ` (got ${JSON.stringify(a)})`, JSON.stringify(a) === JSON.stringify(b));
const throws = (name, fn, code) => { try { fn(); t(name, false); } catch (e) { t(`${name} [${e.code}]`, !code || e.code === code); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = { baseCurrency: "INR" };

// ---------- money ----------
eq("toMinor", toMinor("1,234.5", "INR"), 123450);
eq("toMinor rounds half up", toMinor("0.005", "INR"), 1);
eq("toMinor JPY", toMinor("500", "JPY"), 500);
eq("toMinor bad", toMinor("abc", "INR"), null);
eq("fromMinor", fromMinor(5, "INR"), "0.05");
eq("fromMinor neg", fromMinor(-123450, "INR"), "-1234.50");
eq("convert USD->INR exact", convertMinor(1000, "USD", "INR", "83.2145"), 83215);
eq("convert INR->JPY", convertMinor(10000, "INR", "JPY", "1.8"), 180);
eq("convert same", convertMinor(777, "INR", "INR", "1"), 777);
throws("bad rate", () => convertMinor(1, "USD", "INR", "x"), "BAD_RATE");
t("format", formatMinor(150000, "INR").includes("1,500"));

// ---------- apportion ----------
eq("100/3", apportion(100, [1, 1, 1]), [34, 33, 33]);
eq("rank tie-break", apportion(100, [1, 1, 1], [2, 0, 1]), [33, 34, 33]);
eq("weights", apportion(1000, [1, 2, 7]), [100, 200, 700]);
for (let k = 0; k < 500; k++) { const w = Array.from({ length: 1 + (k % 7) }, (_, i) => 1 + ((k * 31 + i * 17) % 13)); const tot = (k * 7919) % 100000; t("apportion sums " + k, apportion(tot, w).reduce((a, b) => a + b, 0) === tot); }
throws("apportion zero weights", () => apportion(5, [0, 0]), "ZERO_WEIGHTS");

// ---------- expense: multi payer + each split type ----------
const eqExp = computeExpense({ id: "e1", title: "Dinner", amountMinor: 150000, payers: [{ memberId: "a", amountMinor: 100000 }, { memberId: "b", amountMinor: 50000 }], splitType: "equal", split: { members: ["a", "b", "c"] } }, B);
eq("multi payer equal shares", eqExp.shares.map((s) => s.amountMinor), [50000, 50000, 50000]);
eq("payersBase", eqExp.payersBase.map((s) => s.amountMinor), [100000, 50000]);
let bal = computeBalances(["a", "b", "c"], [eqExp]);
eq("S/A/B rows", bal.rows.map((r) => [r.spend, r.split, r.net]), [[100000, 50000, 50000], [50000, 50000, 0], [0, 50000, -50000]]);
t("zero-sum ok", bal.check.ok);
const odd = computeExpense({ id: "e2", title: "Cab", amountMinor: 10000, payers: [{ memberId: "c", amountMinor: 10000 }], splitType: "equal", split: { members: ["a", "b", "c"] } }, B);
eq("leftover paisa goes to primary payer", odd.shares.map((s) => [s.memberId, s.amountMinor]), [["a", 3333], ["b", 3333], ["c", 3334]]);
const pct = computeExpense({ id: "e3", title: "Rent", amountMinor: 100001, payers: [{ memberId: "a", amountMinor: 100001 }], splitType: "percentage", split: { entries: [{ memberId: "a", bp: 5000 }, { memberId: "b", bp: 3000 }, { memberId: "c", bp: 2000 }] } }, B);
eq("percentage sums", pct.shares.reduce((s, x) => s + x.amountMinor, 0), 100001);
throws("percentage must be 100", () => computeExpense({ id: "x", title: "x", amountMinor: 100, payers: [{ memberId: "a", amountMinor: 100 }], splitType: "percentage", split: { entries: [{ memberId: "a", bp: 9000 }] } }, B), "SPLIT_SUM");
const shr = computeExpense({ id: "e4", title: "Room", amountMinor: 90000, payers: [{ memberId: "a", amountMinor: 90000 }], splitType: "shares", split: { entries: [{ memberId: "a", shares: 2 }, { memberId: "b", shares: 1 }] } }, B);
eq("shares 2:1", shr.shares.map((s) => s.amountMinor), [60000, 30000]);
const ex = computeExpense({ id: "e5", title: "Mix", amountMinor: 1000, payers: [{ memberId: "a", amountMinor: 1000 }], splitType: "exact", split: { entries: [{ memberId: "a", amountMinor: 250 }, { memberId: "b", amountMinor: 750 }] } }, B);
eq("exact", ex.shares.map((s) => s.amountMinor), [250, 750]);
throws("exact mismatch", () => computeExpense({ id: "x", title: "x", amountMinor: 1000, payers: [{ memberId: "a", amountMinor: 1000 }], splitType: "exact", split: { entries: [{ memberId: "a", amountMinor: 250 }] } }, B), "SPLIT_SUM");
throws("payers mismatch", () => computeExpense({ id: "x", title: "x", amountMinor: 1000, payers: [{ memberId: "a", amountMinor: 900 }], splitType: "equal", split: { members: ["a"] } }, B), "PAYER_SUM");

// itemized with tax and tip distributed in proportion to what each person ordered
const it = computeExpense({ id: "e6", title: "Restaurant", amountMinor: 0, payers: [{ memberId: "a", amountMinor: 123200 }], splitType: "itemized", split: { items: [{ name: "Pizza", amountMinor: 60000, memberIds: ["a", "b"] }, { name: "Steak", amountMinor: 40000, memberIds: ["c"] }], taxMinor: 12000, tipMinor: 11200 } }, B).shares;
// subtotals: a 30000, b 30000, c 40000 (total 100000); extra 23200 split 6960/6960/9280
eq("itemized tax+tip proportional", it.map((s) => [s.memberId, s.amountMinor]), [["a", 36960], ["b", 36960], ["c", 49280]]);
eq("itemized total", it.reduce((s, x) => s + x.amountMinor, 0), 123200);
throws("unassigned item", () => computeExpense({ id: "x", title: "x", amountMinor: 0, payers: [{ memberId: "a", amountMinor: 100 }], splitType: "itemized", split: { items: [{ name: "q", amountMinor: 100, memberIds: [] }] } }, B), "UNASSIGNED_ITEM");

// multi-currency: rate locked on the expense, base shares add up exactly
const fx = computeExpense({ id: "e7", title: "Hotel", currency: "USD", amountMinor: 10000, fxRate: "83.2145", payers: [{ memberId: "a", amountMinor: 6000 }, { memberId: "b", amountMinor: 4000 }], splitType: "equal", split: { members: ["a", "b", "c"] } }, B);
eq("fx base amount", fx.baseAmountMinor, 832145);
eq("fx shares sum", fx.shares.reduce((s, x) => s + x.amountMinor, 0), 832145);
eq("fx payers sum", fx.payersBase.reduce((s, x) => s + x.amountMinor, 0), 832145);
eq("fx rate is kept", fx.fxRate, "83.2145");
t("verifyExpense ok", verifyExpense(fx).length === 0);
t("verifyExpense catches tampering", verifyExpense({ ...fx, baseAmountMinor: fx.baseAmountMinor + 1 }).length > 0);
throws("fx needs rate", () => computeExpense({ id: "x", title: "x", currency: "USD", amountMinor: 100, payers: [{ memberId: "a", amountMinor: 100 }], splitType: "equal", split: { members: ["a"] } }, B));

// ---------- balances with settlements, deletes ----------
const all = [eqExp, odd, fx, { ...pct, isDeleted: true }];
bal = computeBalances(["a", "b", "c"], all, [{ fromMemberId: "c", toMemberId: "a", amountMinor: 10000 }]);
t("zero-sum with mixed data", bal.check.ok);
eq("deleted expense is ignored", bal.check.totalSpend, 150000 + 10000 + 832145);
t("settlement moves remaining only", bal.rows.every((r) => r.net === r.spend - r.split) && bal.rows.reduce((s, r) => s + r.remaining, 0) === 0);

// ---------- simplified settlements ----------
const clears = (m, tx) => { const r = { ...m }; tx.forEach((x) => { r[x.from] += x.amountMinor; r[x.to] -= x.amountMinor; }); return Object.values(r).every((v) => v === 0); };
let m1 = { a: 500, b: -200, c: -300, d: 100, e: -100 };
let tx = simplifySettlements(m1);
t("clears balances", clears(m1, tx)); eq("minimum count: two independent groups", tx.length, 3);
let m2 = { a: 100, b: -100, c: 200, d: -200 }; tx = simplifySettlements(m2);
eq("pairs settle directly", tx.length, 2); t("pairs clear", clears(m2, tx));
eq("nothing owed", simplifySettlements({ a: 0, b: 0 }), []);
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let k = 0; k < 200; k++) {
  const sz = 2 + Math.floor(rnd() * 9), v = Array.from({ length: sz }, () => Math.round((rnd() - 0.5) * 20000)); v[0] -= v.reduce((s, x) => s + x, 0);
  const m = Object.fromEntries(v.map((x, i) => ["m" + i, x])), tx2 = simplifySettlements(m), nz = v.filter((x) => x).length;
  t("random clears " + k, clears(m, tx2)); t("random never worse than n-1 " + k, tx2.length <= Math.max(0, nz - 1));
}
t("deterministic", JSON.stringify(simplifySettlements(m1)) === JSON.stringify(simplifySettlements({ ...m1 })));

// ---------- UPI link, budgets, recurrence ----------
eq("upi link", upiLink({ vpa: "asha@okaxis", name: "Asha K", amountMinor: 123450, note: "Goa trip" }), "upi://pay?pa=asha%40okaxis&pn=Asha%20K&am=1234.50&cu=INR&tn=Goa%20trip");
eq("upi small amount", upiLink({ vpa: "a@b", amountMinor: 5 }).includes("am=0.05"), true);
eq("upi not for USD", upiLink({ vpa: "a@b", amountMinor: 500, currency: "USD" }), null);
eq("budget 80%", budgetStatus(8000, 10000).level, "warn"); eq("budget over", budgetStatus(10000, 10000).level, "over"); eq("budget ok", budgetStatus(100, 10000).level, "ok"); eq("no budget", budgetStatus(1, 0), null);
const rule = { id: "r1", active: true, freq: "monthly", interval: 1, startAt: "2026-01-31T00:00:00.000Z" };
eq("monthly clamps to month end", occurrencesUpTo(rule, "2026-04-30T12:00:00Z").map((o) => o.at.slice(0, 10)), ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
eq("deterministic recurring ids", occurrencesUpTo(rule, "2026-02-01T00:00:00Z")[0].expenseId, "rec_r1_20260131");
eq("weekly", occurrencesUpTo({ id: "w", active: true, freq: "weekly", interval: 1, startAt: "2026-12-01T00:00:00Z" }, "2026-12-15T00:00:00Z").length, 3);
eq("ended rule stops at endAt", occurrencesUpTo({ ...rule, endAt: "2026-02-15T00:00:00Z" }, "2026-12-01T00:00:00Z").length, 1);
eq("stopped rule", occurrencesUpTo({ ...rule, active: false }, "2026-12-01T00:00:00Z"), []);

// ---------- two devices through the sync layer ----------
const mkKV = () => { const m = new Map(); return { get: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), set: (k, v) => m.set(k, JSON.stringify(v)) }; };
let clock = 1_800_000_000_000; const now = () => (clock += 10);
const serverKV = mkKV();
const tA = new LocalTransport({ kv: serverKV, now, channel: "t1" }), tB = new LocalTransport({ kv: serverKV, now, channel: "t1" });
const { groupId, inviteCode } = await createGroup(tA, { name: "Goa", baseCurrency: "INR", creator: { id: "alice", name: "Alice", deviceId: "devA" }, guests: ["Carol"], now });
await joinGroup(tB, { groupId, inviteCode, deviceId: "devB", newMember: { id: "bob", name: "Bob" }, now });
let bad; try { await joinGroup(tB, { groupId, inviteCode: "nope", deviceId: "x", newMember: { id: "z", name: "Z" } }); } catch (e) { bad = e; } t("bad invite refused", !!bad);

const notes = [], notesA = [];
const A = new GroupSession({ groupId, transport: tA, kv: mkKV(), me: { memberId: "alice", name: "Alice" }, deviceId: "devA", now, onNotify: (x) => notesA.push(x), retryMs: 20 });
const Bs = new GroupSession({ groupId, transport: tB, kv: mkKV(), me: { memberId: "bob", name: "Bob" }, deviceId: "devB", now, onNotify: (x) => notes.push(x), retryMs: 20 });
await A.start(); await Bs.start();
t("both see three members", Object.keys(A.view().members).length === 3 && Object.keys(Bs.view().members).length === 3);
const carol = Object.values(A.view().members).find((x) => x.name === "Carol");
t("guest placeholder", carol.isGuest === true);

const mk = (id, title, amt, extra = {}) => computeExpense({ id, title, amountMinor: amt, payers: [{ memberId: "alice", amountMinor: amt }], splitType: "equal", split: { members: ["alice", "bob", carol.id] }, spentAt: new Date(now()).toISOString(), category: "Food", ...extra }, B);
A.dispatch("expense.upsert", { expense: mk("x1", "Dinner", 120000) });
t("optimistic: visible before the server answers", !!A.view().expenses.x1);
await sleep(60);
t("friend's device receives it live", !!Bs.view().expenses.x1);
t("friend is notified of a bill that affects them", notes.length === 1 && /Dinner/.test(notes[0].body));
t("payer is not notified of own bill", notesA.length === 0);

// edit from the friend's device, audit text
Bs.dispatch("expense.upsert", { expense: mk("x1", "Dinner", 150000) }); await sleep(60);
t("edit reaches the other device", A.view().expenses.x1.amountMinor === 150000);
t("audit says who changed what", A.view().audit.some((a) => a.summary === "Bob updated 'Dinner' from ₹1,200.00 to ₹1,500.00"));

// soft delete and restore
A.dispatch("expense.delete", { id: "x1" }); await sleep(60);
t("soft delete flag", Bs.view().expenses.x1.isDeleted === true && !!Bs.view().expenses.x1.title);
t("deleted expense leaves balances", computeBalances(Object.keys(Bs.view().members), Object.values(Bs.view().expenses)).check.totalSpend === 0);
Bs.dispatch("expense.restore", { id: "x1" }); await sleep(60);
t("restore", A.view().expenses.x1.isDeleted === false);
Bs.dispatch("expense.upsert", { expense: mk("x1", "ghost", 100) }); A.dispatch("expense.delete", { id: "x1" }); await sleep(60);
t("audit log keeps every step", A.view().audit.filter((a) => a.targetId === "x1").length >= 5);

// offline queue, optimistic UI, then reconnect
A.dispatch("expense.restore", { id: "x1" }); await sleep(40);
tB.setOffline(true); await sleep(30);
Bs.dispatch("expense.upsert", { expense: mk("x2", "Cab Fare", 40000) });
await sleep(60);
t("offline: shows instantly, waits in queue", !!Bs.view().expenses.x2 && Bs.pendingCount() === 1 && Bs.online === false);
t("offline: other device has not seen it", !A.view().expenses.x2);
const persisted = Bs.kv.get(Bs.key); t("offline queue is saved to storage (survives restart)", persisted.outbox.length === 1);
tB.setOffline(false); await sleep(200);
t("reconnect: queue drains", Bs.pendingCount() === 0 && !!A.view().expenses.x2);

// last write wins by server time, conflict recorded
const conflictBase = A.confirmed.expenses.x2.serverTs;
tA.setOffline(true); await sleep(20);
A.dispatch("expense.upsert", { expense: mk("x2", "Cab Fare", 50000) });         // Alice edits offline (based on old version)
Bs.dispatch("expense.upsert", { expense: mk("x2", "Cab Fare", 45000) }); await sleep(60); // Bob edits online first
tA.setOffline(false); await sleep(250);
t("LWW: the later server write wins on both devices", A.view().expenses.x2.amountMinor === 50000 && Bs.view().expenses.x2.amountMinor === 50000);
t("overwritten edit is recorded in the audit log", A.view().audit.some((a) => a.conflict && a.conflict.overwroteName === "Bob"));

// idempotent replay
const before = Object.keys(A.view().audit).length;
await tA.push(groupId, A.confirmed.seenOps && { opId: Object.keys(A.confirmed.seenOps)[0], type: "expense.delete", groupId, actor: { memberId: "alice" }, clientTs: now(), payload: { id: "x1" } });
t("replayed op is a no-op", Object.keys(A.view().audit).length === before);

// settlement + notification
notes.length = 0;
A.dispatch("settlement.add", { settlement: { id: "s1", fromMemberId: "bob", toMemberId: "alice", amountMinor: 20000, note: "UPI", settledAt: new Date(now()).toISOString() } }); await sleep(60);
t("settlement notifies the person involved", notes.some((x) => x.kind === "settle"));
const view = Bs.view();
const live = computeBalances(Object.keys(view.members), Object.values(view.expenses), Object.values(view.settlements));
t("balances still zero-sum", live.check.ok);
A.dispatch("nudge", { toMemberId: "bob", amountMinor: 10000 }); await sleep(60);
t("nudge reaches the debtor", notes.some((x) => x.kind === "nudge"));

// presence
Bs.setEditing("x2", "Cab Fare"); await sleep(60);
eq("presence shows who is editing what", A.getPresence().map((p) => [p.name, p.editingTitle]), [["Bob", "Cab Fare"]]);
Bs.setEditing(null); await sleep(60);
eq("presence clears", A.getPresence(), []);

// lock and archive
A.dispatch("group.update", { patch: { locked: true } }); await sleep(60);
Bs.dispatch("expense.upsert", { expense: mk("x3", "Late bill", 100) }); await sleep(60);
t("locked group rejects edits from other devices", !Bs.view().expenses.x3 && Bs.rejected.length === 1 && Bs.rejected[0].reason === "group_locked");
const bobAdmin = Bs.dispatch("group.update", { patch: { locked: false } }); await sleep(60);
t("only an admin can unlock", Bs.rejected.length === 2 && Bs.view().group.locked === true);
A.dispatch("group.update", { patch: { locked: false } }); await sleep(60);
t("unlock", Bs.view().group.locked === false);

// guest claims their profile on another device
const tC = new LocalTransport({ kv: serverKV, now, channel: "t1" });
await joinGroup(tC, { groupId, inviteCode, deviceId: "devC", claimMemberId: carol.id, newMember: { name: "Carol" }, now });
await sleep(60);
t("claim turns the guest into a member without touching history", A.view().members[carol.id].isGuest === false && A.view().expenses.x1.shares.some((s) => s.memberId === carol.id));
let again; try { await joinGroup(tC, { groupId, inviteCode, deviceId: "devD", claimMemberId: carol.id, newMember: { name: "Carol" } }); } catch (e) { again = e; } t("claimed profile cannot be taken twice", !!again);

// ---------- CSV + analytics ----------
const { buildLedgerCsv, buildMemberCsv, parseCsv, importLedgerCsv, LEDGER_HEADER } = await import("../src/ledger/csv.js");
const { rangeBounds, liveInRange, timeSeries, categoryTotals, budgetRows, crossedThresholds } = await import("../src/ledger/analytics.js");
eq("csv parser: quotes, commas, newline", parseCsv('a,"b,c","d ""q""\ne"\r\n1,2,3\r\n'), [["a", "b,c", 'd "q"\ne'], ["1", "2", "3"]]);
const cv = A.view();
const csv = buildLedgerCsv({ ...cv, expenses: { ...cv.expenses, w: { ...cv.expenses.x1, id: "w", title: '=HYPERLINK("evil"), "x"', notes: "line1\nline2", isDeleted: true } } });
t("csv has BOM-free text, CRLF, exact header", csv.startsWith(LEDGER_HEADER.join(",") + "\r\n"));
t("formula injection is neutralised", csv.includes("'=HYPERLINK") && !/(^|,)"?=HYPERLINK/m.test(csv));
const parsed = parseCsv(csv);
t("every row has 12 fields", parsed.every((r) => r.length === 12));
t("deleted rows keep a tombstone", parsed.some((r) => r[0] === "w" && r[10] === "deleted"));
t("multi-payer text", parsed.find((r) => r[0] === "x1")[4] === `Alice:${(cv.expenses.x1.amountMinor / 100).toFixed(2)}`);
// re-import: into the same group everything is skipped; into a fresh member list nothing duplicates
const reimp = importLedgerCsv(csv, { baseCurrency: "INR", members: cv.members, existingIds: Object.keys(cv.expenses) });
eq("re-import adds no duplicates", [reimp.expenses.length, reimp.skipped.length > 0], [1, true]); // only the tombstone row "w" is new
const fresh = importLedgerCsv(csv, { baseCurrency: "INR", members: cv.members, existingIds: [] });
t("fresh import rebuilds same balances", (() => { const a = computeBalances(Object.keys(cv.members), Object.values(cv.expenses).filter((e) => !e.isDeleted)); const b = computeBalances(Object.keys(cv.members), fresh.expenses.filter((x) => !x.deleted).map((x) => x.expense)); return JSON.stringify(a.rows.map((r) => [r.spend, r.split])) === JSON.stringify(b.rows.map((r) => [r.spend, r.split])) || a.rows.map((r) => r.net).join() === b.rows.map((r) => r.net).join(); })());
t("import of a wrong file is refused", importLedgerCsv("a,b\n1,2", { baseCurrency: "INR", members: cv.members, existingIds: [] }).errors.length === 1);
const fxCsv = buildLedgerCsv({ group: { baseCurrency: "INR" }, members: { a: { name: "A" }, b: { name: "B" } }, expenses: { f: { ...fx, payers: [{ memberId: "a", amountMinor: 10000 }], payersBase: [{ memberId: "a", amountMinor: 832145 }], shares: fx.shares.slice(0, 2), spentAt: "2026-12-01T10:00:00.000Z", id: "f" } } });
t("foreign currency row shows both amounts", parseCsv(fxCsv)[1].slice(5, 8).join("|") === "100.00|USD|8321.45");
eq("member csv", parseCsv(buildMemberCsv([{ memberId: "a", spend: 100000, split: 50000, net: 50000 }], { a: { name: "Asha, K" } }, "INR")), [["Member Name", "Individual Spend", "Split Amount", "Net Balance"], ["Asha, K", "1000.00", "500.00", "500.00"]]);
const exs = [{ spentAt: "2026-12-01T06:00:00Z", baseAmountMinor: 1000, category: "Food", payersBase: [{ memberId: "a", amountMinor: 1000 }], shares: [{ memberId: "a", amountMinor: 500 }, { memberId: "b", amountMinor: 500 }] }, { spentAt: "2026-12-01T08:00:00Z", baseAmountMinor: 500, category: "Casino", payersBase: [{ memberId: "b", amountMinor: 500 }], shares: [{ memberId: "a", amountMinor: 500 }] }, { spentAt: "2026-12-03T06:00:00Z", baseAmountMinor: 300, category: "Stay", payersBase: [{ memberId: "a", amountMinor: 300 }], shares: [{ memberId: "b", amountMinor: 300 }] }];
const ts = timeSeries(exs, ["a", "b"], { metric: "share" });
eq("series buckets by day", [ts.labels.length, ts.total, ts.perMember.a], [2, [1500, 300], [1000, 0]]);
eq("categories fold unknown into Other", categoryTotals(exs), [["Food", 1000], ["Other", 500], ["Stay", 300]]);
eq("7 day filter", liveInRange(exs, rangeBounds("7d", Date.parse("2026-12-05T00:00:00Z"))).length, 3);
eq("7 day filter excludes old", liveInRange(exs, rangeBounds("7d", Date.parse("2026-12-20T00:00:00Z"))).length, 0);
eq("custom range", liveInRange(exs, rangeBounds("custom", 0, { from: "2026-12-03", to: "2026-12-03" })).length, 1);
const br = budgetRows({ group: { budgetMinor: 5000 }, members: { a: { name: "A", budgetMinor: 1250 }, b: { name: "B" } }, expenses: Object.fromEntries(exs.map((e, i) => ["e" + i, e])) });
eq("budget rows: personal 80% warn + group", br.map((r) => [r.id, r.pct, r.level]), [["a", 80, "warn"], ["group", 36, "ok"]]);
eq("alert thresholds fire once", [crossedThresholds(70, 85), crossedThresholds(85, 90), crossedThresholds(90, 120)], [[80], [], [100]]);

console.log(`${n} checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
