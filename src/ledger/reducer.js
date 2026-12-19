// The one place that decides what an operation does. The same function runs in the phone (optimistic
// update), in the reference server (local mode, tests) and defines what the SQL function must do.
// It is pure: the server timestamp is passed in, nothing reads a clock.
import { formatMinor } from "./money.js";
import { verifyExpense } from "./engine.js";

export const emptyState = (groupId) => ({ groupId, group: null, members: {}, expenses: {}, settlements: {}, recurring: {}, audit: [], auditIds: {}, seenOps: {} });
export const cloneState = (s) => ({ ...s, members: { ...s.members }, expenses: { ...s.expenses }, settlements: { ...s.settlements }, recurring: { ...s.recurring }, audit: [...s.audit], auditIds: { ...s.auditIds }, seenOps: { ...s.seenOps } });

const MAP = { member: "members", expense: "expenses", settlement: "settlements", recurring: "recurring" };
const iso = (ms) => new Date(ms).toISOString();
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Merge rows that arrived from the server (push result, realtime event or pull). Last write wins by serverTs.
export function mergeEntities(state, entities = [], audit = []) {
  const s = cloneState(state);
  entities.forEach(({ kind, row }) => {
    if (kind === "group") { if (!s.group || row.serverTs >= s.group.serverTs) s.group = row; return; }
    const m = s[MAP[kind]];
    if (m && (!m[row.id] || row.serverTs >= m[row.id].serverTs)) m[row.id] = row;
  });
  audit.forEach((a) => { if (!s.auditIds[a.id]) { s.auditIds[a.id] = 1; s.audit.push(a); } });
  s.audit.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  return s;
}

const reject = (state, reason) => ({ state, status: "rejected", reason, changed: [], audit: [] });
const nameOf = (s, id) => s.members[id]?.name || "Someone";
const money = (s, amt, cur) => formatMinor(amt, cur || s.group?.baseCurrency || "INR");

// Fields shown in an audit diff, with a printable form.
function diffExpense(s, a, b) {
  const out = [];
  const pr = (arr, key = "payers") => (arr || []).map((p) => `${nameOf(s, p.memberId)} ${money(s, p.amountMinor, b.currency)}`).join(", ");
  const chk = (field, from, to) => { if (!sameJson(from, to)) out.push({ field, from, to }); };
  chk("title", a.title, b.title); chk("amount", money(s, a.amountMinor, a.currency), money(s, b.amountMinor, b.currency));
  chk("category", a.category, b.category); chk("notes", a.notes || "", b.notes || ""); chk("spentAt", a.spentAt, b.spentAt);
  chk("paidBy", pr(a.payers), pr(b.payers)); chk("splitType", a.splitType, b.splitType);
  chk("shares", (a.shares || []).map((x) => [x.memberId, x.amountMinor]), (b.shares || []).map((x) => [x.memberId, x.amountMinor]));
  return out;
}

export function applyOp(state, op, serverTs) {
  if (state.seenOps[op.opId]) return { state, status: "duplicate", changed: [], audit: [] };
  const s = cloneState(state);
  const p = op.payload || {}, actorId = op.actor?.memberId;
  const changed = [], audit = [];
  const stamp = (row) => ({ ...row, serverTs, updatedAt: iso(serverTs) });
  const put = (kind, row) => { const r = stamp(row); if (kind === "group") s.group = r; else s[MAP[kind]][r.id] = r; changed.push({ kind, row: r }); return r; };
  const log = (action, targetId, summary, changes = [], extra = {}) => {
    const a = { id: `a_${op.opId}${audit.length ? `_${audit.length}` : ""}`, groupId: s.groupId, at: serverTs, clientAt: op.clientTs, actorId: actorId || null, actorName: nameOf(s, actorId), action, targetId, summary, changes, ...extra };
    audit.push(a); s.auditIds[a.id] = 1; s.audit.push(a);
  };
  const done = (extra = {}) => { s.seenOps[op.opId] = serverTs; return { state: s, status: "ok", changed, audit, ...extra }; };
  const actor = s.members[actorId];
  const isAdmin = actor?.role === "admin";

  // ---- group creation: the very first op of a group ----
  if (op.type === "group.create") {
    if (s.group) return reject(state, "exists");
    const g = put("group", { ...p.group, locked: false, archived: false });
    put("member", { ...p.creator, groupId: g.id, role: "admin", isGuest: false, joinedAt: iso(serverTs) });
    audit.length = 0;
    const a = { id: `a_${op.opId}`, groupId: g.id, at: serverTs, clientAt: op.clientTs, actorId: p.creator.id, actorName: p.creator.name, action: "group.create", targetId: g.id, summary: `${p.creator.name} created the group "${g.name}"`, changes: [] };
    audit.push(a); s.audit.push(a); s.auditIds[a.id] = 1;
    return done();
  }
  if (!s.group) return reject(state, "no_group");

  // ---- joining: an invite code stands in for membership ----
  if (op.type === "member.join" || op.type === "member.claim") {
    if (p.inviteCode !== s.group.inviteCode) return reject(state, "bad_invite");
    if (s.group.archived) return reject(state, "group_locked");
    if (op.type === "member.join") {
      if (s.members[p.member.id]) return done();
      const m = put("member", { ...p.member, groupId: s.groupId, role: "member", isGuest: false, claimedBy: p.member.claimedBy || p.deviceId, joinedAt: iso(serverTs) });
      log("member.join", m.id, `${m.name} joined the group`);
      return done();
    }
    const g = s.members[p.memberId];
    if (!g) return reject(state, "no_member");
    if (!g.isGuest && g.claimedBy && g.claimedBy !== p.deviceId) return reject(state, "already_claimed");
    const m = put("member", { ...g, isGuest: false, claimedBy: p.deviceId });
    log("member.claim", m.id, `${m.name} joined and claimed their profile`);
    return done();
  }

  if (!actor || actor.isGuest) return reject(state, "not_a_member");
  const locked = (s.group.locked || s.group.archived) && op.type !== "nudge";
  if (locked) {
    const ok = op.type === "group.update" && isAdmin && Object.keys(p.patch || {}).every((k) => k === "locked" || k === "archived");
    if (!ok) return reject(state, "group_locked");
  }

  switch (op.type) {
    case "expense.upsert":
    case "expense.ensure": {
      const e = p.expense, cur = s.expenses[e.id];
      const bad = verifyExpense(e);
      if (bad.length) return reject(state, `invalid_expense: ${bad.join("; ")}`);
      const members = [...e.payersBase.map((x) => x.memberId), ...e.shares.map((x) => x.memberId)];
      if (members.some((id) => !s.members[id])) return reject(state, "unknown_member");
      if (op.type === "expense.ensure" && cur) { s.seenOps[op.opId] = serverTs; return { state: s, status: "exists", changed: [], audit: [] }; }
      if (cur?.isDeleted) return reject(state, "deleted");
      const row = put("expense", { ...e, groupId: s.groupId, isDeleted: false, createdAt: cur?.createdAt || e.createdAt || iso(op.clientTs), createdBy: cur?.createdBy || e.createdBy || actorId, updatedBy: actorId, version: (cur?.version || 0) + 1 });
      if (!cur) log("expense.create", row.id, `${nameOf(s, actorId)} added '${row.title}' ${money(s, row.amountMinor, row.currency)}`);
      else {
        const changes = diffExpense(s, cur, row), amt = changes.find((c) => c.field === "amount");
        const conflict = op.baseTs != null && cur.serverTs > op.baseTs && cur.updatedBy !== actorId ? { overwrote: cur.updatedBy, overwroteName: nameOf(s, cur.updatedBy), at: cur.serverTs } : null;
        const what = amt ? `from ${amt.from} to ${amt.to}` : `(${changes.map((c) => c.field).join(", ") || "no visible change"})`;
        log("expense.update", row.id, `${nameOf(s, actorId)} updated '${row.title}' ${what}`, changes, conflict ? { conflict } : {});
        return done({ conflict });
      }
      return done();
    }
    case "expense.delete":
    case "expense.restore": {
      const cur = s.expenses[p.id];
      if (!cur) return reject(state, "not_found");
      const del = op.type === "expense.delete";
      if (cur.isDeleted === del) return done();
      const row = put("expense", { ...cur, isDeleted: del, deletedAt: del ? iso(serverTs) : null, deletedBy: del ? actorId : null, updatedBy: actorId, version: cur.version + 1 });
      log(del ? "expense.delete" : "expense.restore", row.id, `${nameOf(s, actorId)} ${del ? "deleted" : "restored"} '${row.title}' ${money(s, row.amountMinor, row.currency)}`);
      return done();
    }
    case "settlement.add": {
      const x = p.settlement;
      if (!s.members[x.fromMemberId] || !s.members[x.toMemberId] || x.fromMemberId === x.toMemberId) return reject(state, "bad_settlement");
      if (!Number.isInteger(x.amountMinor) || x.amountMinor <= 0) return reject(state, "bad_settlement");
      if (s.settlements[x.id]) return done();
      const row = put("settlement", { ...x, groupId: s.groupId, isDeleted: false, createdBy: actorId });
      log("settlement.add", row.id, `${nameOf(s, x.fromMemberId)} paid ${nameOf(s, x.toMemberId)} ${money(s, x.amountMinor)}`);
      return done();
    }
    case "settlement.delete":
    case "settlement.restore": {
      const cur = s.settlements[p.id];
      if (!cur) return reject(state, "not_found");
      const del = op.type === "settlement.delete";
      if (cur.isDeleted === del) return done();
      put("settlement", { ...cur, isDeleted: del });
      log(op.type, cur.id, `${nameOf(s, actorId)} ${del ? "removed" : "restored"} the payment from ${nameOf(s, cur.fromMemberId)} to ${nameOf(s, cur.toMemberId)} of ${money(s, cur.amountMinor)}`);
      return done();
    }
    case "member.add": {
      const m = p.member;
      if (s.members[m.id]) return done();
      const row = put("member", { ...m, groupId: s.groupId, role: "member", isGuest: true, claimedBy: null, joinedAt: iso(serverTs) });
      log("member.add", row.id, `${nameOf(s, actorId)} added ${row.name} (guest)`);
      return done();
    }
    case "member.update": {
      const cur = s.members[p.id];
      if (!cur) return reject(state, "not_found");
      if (cur.id !== actorId && !isAdmin && !cur.isGuest) return reject(state, "forbidden");
      const patch = {}; ["name", "upiId", "budgetMinor"].forEach((k) => { if (k in p.patch) patch[k] = p.patch[k]; });
      if (isAdmin && p.patch.role && cur.id !== actorId) patch.role = p.patch.role;
      const row = put("member", { ...cur, ...patch });
      const changes = Object.keys(patch).filter((k) => !sameJson(cur[k], patch[k])).map((k) => ({ field: k, from: cur[k] ?? null, to: patch[k] }));
      log("member.update", row.id, `${nameOf(s, actorId)} updated ${row.name} (${changes.map((c) => c.field).join(", ") || "no change"})`, changes);
      return done();
    }
    case "group.update": {
      if (!isAdmin) return reject(state, "forbidden");
      const patch = {}; ["name", "budgetMinor", "locked", "archived"].forEach((k) => { if (k in p.patch) patch[k] = p.patch[k]; });
      const cur = s.group, row = put("group", { ...cur, ...patch });
      const changes = Object.keys(patch).filter((k) => !sameJson(cur[k], patch[k])).map((k) => ({ field: k, from: cur[k] ?? null, to: patch[k] }));
      const word = "locked" in patch && patch.locked !== cur.locked ? (patch.locked ? "locked the group" : "unlocked the group") : "archived" in patch && patch.archived !== cur.archived ? (patch.archived ? "archived the group" : "restored the group from archive") : `changed group settings (${changes.map((c) => c.field).join(", ")})`;
      log("group.update", row.id, `${nameOf(s, actorId)} ${word}`, changes);
      return done();
    }
    case "nudge": {
      const to = s.members[p.toMemberId];
      if (!to) return reject(state, "not_found");
      log("nudge", to.id, `${nameOf(s, actorId)} reminded ${to.name} to settle ${money(s, p.amountMinor)}`);
      return done();
    }
    case "recurring.upsert": {
      const r = p.rule, cur = s.recurring[r.id];
      const row = put("recurring", { ...r, groupId: s.groupId, createdBy: cur?.createdBy || actorId });
      log(cur ? "recurring.update" : "recurring.create", row.id, `${nameOf(s, actorId)} ${cur ? "updated" : "set up"} recurring '${row.template.title}' (${row.freq})`);
      return done();
    }
    case "recurring.stop": {
      const cur = s.recurring[p.id];
      if (!cur) return reject(state, "not_found");
      put("recurring", { ...cur, active: false });
      log("recurring.stop", cur.id, `${nameOf(s, actorId)} stopped recurring '${cur.template.title}'`);
      return done();
    }
    default: return reject(state, "unknown_op");
  }
}
