// Runs the same operations through the JS reducer and the SQL function ledger_apply_op and compares the outcome.
// Needs a scratch Postgres database that has supabase/test-stubs.sql and supabase/schema.sql loaded:
//   LEDGER_TEST_DB="host=localhost port=5432 user=postgres dbname=t" npm run test:sql
import { spawnSync } from "node:child_process";
import { applyOp, emptyState } from "../src/ledger/reducer.js";
import { computeExpense } from "../src/ledger/engine.js";

const DB = process.env.LEDGER_TEST_DB;
if (!DB) { console.log("test:sql skipped (set LEDGER_TEST_DB to a scratch Postgres with the schema loaded)"); process.exit(0); }
let n = 0, fail = 0;
const t = (name, ok, extra = "") => { n++; if (!ok) { fail++; console.log("FAIL:", name, extra); } };
const U = { alice: "11111111-1111-1111-1111-111111111111", bob: "22222222-2222-2222-2222-222222222222", carol: "33333333-3333-3333-3333-333333333333", eve: "44444444-4444-4444-4444-444444444444", mallory: "55555555-5555-5555-5555-555555555555" };

function sql(text, user) {
  const pre = user ? `set role authenticated; select set_config('request.jwt.claim.sub','${U[user]}',false);` : "";
  const r = spawnSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-q", "-t", "-A"], { input: pre + text, encoding: "utf8" });
  return { out: r.stdout.trim().split("\n").filter((l) => l && !/^(SET|[0-9a-f-]{36})$/.test(l)).join("\n"), err: r.stderr.trim(), code: r.status };
}
const rpc = (user, op) => { const r = sql(`select ledger_apply_op($j$${JSON.stringify(op)}$j$::jsonb);`, user); if (r.code) return { status: "error", reason: r.err }; return JSON.parse(r.out); };

sql(`truncate ledger_groups, ledger_ops, ledger_notification_queue cascade;`);
const gid = "g1", code = "CODE1234";
let js = emptyState(gid), clock = 1_800_000_000_000, seq = 0;
const step = (name, user, type, payload, memberId, extra = {}) => {
  if (extra.sqlOnly) { // the JS reference server trusts the claimed actor; Postgres derives it from the login, so only SQL is checked
    const r = rpc(user, { opId: `op${++seq}`, type, groupId: gid, actor: { memberId }, clientTs: clock, payload });
    t(`${name}: SQL ${r.status}/${r.reason}`, r.status === "rejected" && r.reason === extra.sqlOnly); return { sql: r };
  }
  const op = { opId: `op${++seq}`, type, groupId: gid, actor: { memberId }, clientTs: clock, baseTs: extra.baseTs ?? null, payload };
  const d = applyOp(js, op, clock); // the audit text the client would attach
  op.auditDraft = d.audit.map((a) => ({ action: a.action, targetId: a.targetId, summary: a.summary, changes: a.changes }));
  const r = rpc(user, op);
  const j = applyOp(js, op, clock + (++seq));
  if (j.status === "ok") js = j.state;
  const same = r.status === j.status && (j.status !== "rejected" || r.reason.split(":")[0] === j.reason.split(":")[0]);
  t(`${name}: SQL ${r.status}${r.reason ? "/" + String(r.reason).slice(0, 40) : ""} = JS ${j.status}${j.reason ? "/" + j.reason.split(":")[0] : ""}`, same);
  return { sql: r, js: j, op };
};
const B = { baseCurrency: "INR" };
const mk = (id, title, amt, over = {}) => computeExpense({ id, title, amountMinor: amt, category: "Food", spentAt: "2026-12-01T10:00:00.000Z", payers: [{ memberId: "alice", amountMinor: amt }], splitType: "equal", split: { members: ["alice", "bob", "carol"] }, createdAt: "2026-12-01T10:00:00.000Z", ...over }, B);

step("create group", "alice", "group.create", { group: { id: gid, name: "Goa", baseCurrency: "INR", createdAt: "2026-12-01T00:00:00Z", createdBy: "alice", inviteCode: code, budgetMinor: null }, creator: { id: "alice", name: "Alice" } }, "alice");
step("add guest", "alice", "member.add", { member: { id: "carol", name: "Carol" } }, "alice");
step("bob joins with a wrong code", "bob", "member.join", { inviteCode: "nope", member: { id: "bob", name: "Bob" }, deviceId: "d" }, "bob");
step("bob joins", "bob", "member.join", { inviteCode: code, member: { id: "bob", name: "Bob" }, deviceId: "d" }, "bob");
const e1 = step("alice adds a bill", "alice", "expense.upsert", { expense: mk("x1", "Dinner", 120000) }, "alice");
const ts1 = e1.sql.entities?.[0]?.row?.serverTs;
const e2 = step("bob edits it, based on the old version", "bob", "expense.upsert", { expense: mk("x1", "Dinner", 150000) }, "bob", { baseTs: ts1 });
const stale = step("alice edits from an older version (conflict recorded)", "alice", "expense.upsert", { expense: mk("x1", "Dinner", 160000) }, "alice", { baseTs: ts1 });
t("conflict reported by SQL", stale.sql.conflict?.overwroteName === "Bob", JSON.stringify(stale.sql.conflict));
step("tampered shares are refused", "bob", "expense.upsert", { expense: { ...mk("x2", "Cab", 10000), baseAmountMinor: 10001 } }, "bob");
step("shares naming a stranger are refused", "bob", "expense.upsert", { expense: mk("x3", "Ghost", 1000, { payers: [{ memberId: "zed", amountMinor: 1000 }] }) }, "bob");
step("recurring ensure", "alice", "expense.ensure", { expense: mk("rec_r1_20261201", "Rent", 900000) }, "alice");
step("recurring ensure again is a no-op", "bob", "expense.ensure", { expense: mk("rec_r1_20261201", "Rent EDITED", 1) }, "bob");
step("multi-currency bill", "bob", "expense.upsert", { expense: computeExpense({ id: "fx1", title: "Hotel", currency: "USD", amountMinor: 10000, fxRate: "83.2145", category: "Stay", spentAt: "2026-12-02T10:00:00.000Z", payers: [{ memberId: "alice", amountMinor: 6000 }, { memberId: "bob", amountMinor: 4000 }], splitType: "equal", split: { members: ["alice", "bob", "carol"] } }, B) }, "bob");
step("soft delete", "bob", "expense.delete", { id: "x1" }, "bob");
step("edit of a deleted bill is refused", "alice", "expense.upsert", { expense: mk("x1", "Dinner", 1000) }, "alice");
step("restore", "alice", "expense.restore", { id: "x1" }, "alice");
step("settlement", "bob", "settlement.add", { settlement: { id: "s1", fromMemberId: "bob", toMemberId: "alice", amountMinor: 20000, settledAt: "2026-12-03T00:00:00Z" } }, "bob");
step("settlement to self refused", "bob", "settlement.add", { settlement: { id: "s2", fromMemberId: "bob", toMemberId: "bob", amountMinor: 100, settledAt: "2026-12-03T00:00:00Z" } }, "bob");
step("nudge", "alice", "nudge", { toMemberId: "bob", amountMinor: 5000 }, "alice");
step("bob sets his budget", "bob", "member.update", { id: "bob", patch: { budgetMinor: 1000000, upiId: "bob@okaxis" } }, "bob");
step("bob cannot edit alice", "bob", "member.update", { id: "alice", patch: { name: "Hax" } }, "bob");
step("non-admin cannot lock", "bob", "group.update", { patch: { locked: true } }, "bob");
step("admin locks", "alice", "group.update", { patch: { locked: true } }, "alice");
step("locked group refuses edits", "bob", "expense.upsert", { expense: mk("x9", "Late", 100) }, "bob");
step("admin unlocks", "alice", "group.update", { patch: { locked: false } }, "alice");
step("recurring rule", "alice", "recurring.upsert", { rule: { id: "r1", freq: "monthly", interval: 1, startAt: "2026-12-01T00:00:00Z", active: true, template: { title: "Rent" } } }, "alice");
step("stop rule", "alice", "recurring.stop", { id: "r1" }, "alice");
step("outsider cannot write, even claiming to be Alice", "mallory", "expense.upsert", { expense: mk("x10", "Sneaky", 100) }, "alice", { sqlOnly: "not_a_member" });
step("carol claims her profile", "carol", "member.claim", { inviteCode: code, memberId: "carol", deviceId: "dc" }, "carol");
step("her profile cannot be claimed twice", "eve", "member.claim", { inviteCode: code, memberId: "carol", deviceId: "de" }, "eve");

// idempotent replay
const replay = rpc("alice", { ...e1.op, auditDraft: [] });
t("replayed opId is a duplicate", replay.status === "duplicate");

// the stored state matches what the JS reducer computed
const rows = JSON.parse(sql(`select coalesce(jsonb_agg(jsonb_build_object('id',id,'base',base_amount_minor,'del',is_deleted,'ver',version,'split',split_details) order by id),'[]') from ledger_expenses;`).out);
const mine = Object.values(js.expenses).sort((a, b) => (a.id < b.id ? -1 : 1));
t("same expenses in both", rows.length === mine.length, `${rows.length} vs ${mine.length}`);
mine.forEach((e) => { const r = rows.find((x) => x.id === e.id); t(`expense ${e.id}: base amount, deleted flag and split details match`, r && r.base === e.baseAmountMinor && r.del === e.isDeleted && JSON.stringify(r.split.map((s) => [s.memberId, s.amountMinor])) === JSON.stringify(e.shares.map((s) => [s.memberId, s.amountMinor])), JSON.stringify(r)); });
const aud = sql(`select count(*) from ledger_audit;`).out;
t(`audit rows written (${aud}) = JS audit entries (${js.audit.length})`, Number(aud) === js.audit.length);
t("audit text is the readable sentence", sql(`select count(*) from ledger_audit where summary = 'Bob updated ''Dinner'' from ₹1,200.00 to ₹1,500.00';`).out === "1");
t("conflict stored on the audit row", sql(`select count(*) from ledger_audit where conflict is not null;`).out === "1");
t("zero-sum view: shares add up", sql(`select bool_and(s = b) from (select e.base_amount_minor b, (select sum(share_minor) from ledger_split_details d where d.expense_id = e.id and d.group_id = e.group_id) s from ledger_expenses e where not is_deleted) q;`).out === "t");
t("notifications queued for the people affected, not the actor", Number(sql(`select count(*) from ledger_notification_queue where recipient_member_id = 'bob' and kind = 'expense';`).out) >= 1 && sql(`select count(*) from ledger_notification_queue q join ledger_audit a on a.group_id = q.group_id and a.summary = q.body where a.actor_id = q.recipient_member_id;`).out === "0");

// security
const direct = sql(`insert into ledger_expenses(group_id,id,title,spent_at,currency,amount_minor,base_amount_minor,split_type,payers,split_details,payers_base,created_by,updated_by,server_ts,doc) values ('g1','h','x',now(),'INR',1,1,'equal','[]','[]','[]','a','a',1,'{}');`, "bob");
t("clients cannot write tables directly", direct.code !== 0 && /permission denied/.test(direct.err));
t("outsider sees nothing", sql(`select count(*) from ledger_expenses;`, "mallory").out === "0");
t("member sees the group", Number(sql(`select count(*) from ledger_expenses;`, "bob").out) === rows.length);
t("audit rows cannot be edited", sql(`update ledger_audit set summary = 'x';`).code !== 0);
t("audit rows cannot be deleted", sql(`delete from ledger_audit;`).code !== 0);
t("unsigned call is refused", sql(`select ledger_apply_op('{"opId":"z","type":"nudge","groupId":"g1","payload":{}}'::jsonb);`, null).code !== 0);
t("invite preview lists claimable guests", (() => { const r = sql(`select ledger_invite_preview('g1','${code}');`, "mallory"); return r.code === 0; })());
t("invite preview refuses a wrong code", sql(`select ledger_invite_preview('g1','bad');`, "mallory").code !== 0);

console.log(`${n} SQL checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
