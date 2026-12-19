// Real-time sync session for one group: offline-first queue, optimistic view, last-write-wins merge by server
// timestamp, presence, audit log and notifications. It talks to the world only through a `transport`
// (see transports/local.js and transports/supabase.js), so the same logic runs against any backend.
import { applyOp, cloneState, emptyState, mergeEntities } from "./reducer.js";
import { notificationFor } from "./notify.js";

export class NetworkError extends Error {}
const PRESENCE_TTL = 25000, PRESENCE_BEAT = 8000;
const rid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
export const newId = rid;

export class GroupSession {
  constructor({ groupId, transport, kv, me, deviceId, now = Date.now, onNotify, retryMs = 4000 }) {
    Object.assign(this, { groupId, transport, kv, me, deviceId, now, onNotify, retryMs });
    this.key = `ledger:v1:grp:${groupId}`;
    const saved = kv.get(this.key);
    this.confirmed = saved?.state || emptyState(groupId);
    this.outbox = saved?.outbox || [];
    this.rejected = saved?.rejected || [];
    this.cursor = saved?.cursor || 0;
    this.notified = new Set(saved?.notified || []);
    this.online = true; this.syncing = false; this.flushing = false; this.ready = false;
    this.presence = new Map(); this.editing = null; this.listeners = new Set(); this._view = null; this.version = 0;
  }

  // ---- lifecycle ----
  async start() {
    this.unsub = this.transport.subscribe(this.groupId, {
      onEntities: (entities, audit) => this._remote(entities, audit),
      onPresence: (list) => { this.presence = new Map(list.map((p) => [p.memberId, p])); this._emit(); },
      onStatus: (up) => { this._setOnline(up); },
    });
    await this.sync();
    this.beat = setInterval(() => { if (this.editing) this._track(); this._emit(); }, PRESENCE_BEAT);
  }
  stop() { this.unsub?.(); clearInterval(this.beat); clearTimeout(this.retry); if (this.editing) this.transport.track?.(this.groupId, this.me.memberId, null); this.listeners.clear(); }

  // Pull anything we missed, then push whatever is queued.
  async sync() {
    try {
      const r = await this.transport.pull(this.groupId, this.cursor);
      this._remote(r.entities, r.audit, true);
      this._setOnline(true);
    } catch (e) { this._setOnline(false); }
    this.ready = true; this._emit();
    return this.flush();
  }

  _setOnline(up) {
    if (up === this.online) { if (up && this.outbox.length) this.flush(); return; }
    this.online = up; this._emit();
    if (up) this.sync(); else this._scheduleRetry();
  }
  _scheduleRetry() { clearTimeout(this.retry); this.retry = setTimeout(() => this.sync(), this.retryMs); }

  // ---- state ----
  _persist() { this.kv.set(this.key, { state: this.confirmed, outbox: this.outbox, rejected: this.rejected, cursor: this.cursor, notified: [...this.notified].slice(-300) }); }
  _emit() { this._view = null; this.version++; this.listeners.forEach((f) => f()); }
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  // What the screen shows: confirmed server state with every queued (not yet confirmed) change applied on top.
  view() {
    if (this._view) return this._view;
    let s = this.confirmed;
    for (const op of this.outbox) { const r = applyOp(s, op, op.clientTs); if (r.status === "ok") s = r.state; }
    return (this._view = s);
  }
  pendingCount() { return this.outbox.length; }
  getPresence() {
    const t = this.now();
    return [...this.presence.values()].filter((p) => p.memberId !== this.me.memberId && t - p.at < PRESENCE_TTL);
  }

  _remote(entities = [], audit = [], quiet = false) {
    const before = this.confirmed;
    this.confirmed = mergeEntities(before, entities, audit);
    for (const e of entities) if (e.row.serverTs > this.cursor) this.cursor = e.row.serverTs;
    for (const a of audit) if (a.at > this.cursor) this.cursor = a.at;
    // A queued op the server already applied (it answered after we lost the connection) must not run twice.
    if (this.outbox.length) this.outbox = this.outbox.filter((op) => !this.confirmed.seenOps[op.opId]);
    this._persist();
    if (!quiet) for (const a of audit) {
      if (this.notified.has(a.id) || before.auditIds[a.id]) continue;
      this.notified.add(a.id);
      const n = notificationFor(a, this.confirmed, this.me.memberId);
      if (n) this.onNotify?.({ ...n, entry: a });
    }
    this._emit();
  }

  // ---- writing ----
  dispatch(type, payload) {
    const base = type.startsWith("expense.") && payload.expense ? this.confirmed.expenses[payload.expense.id]?.serverTs ?? null : null;
    const op = { opId: rid(), type, groupId: this.groupId, actor: { memberId: this.me.memberId, name: this.me.name }, clientTs: this.now(), baseTs: base, payload };
    // The audit text is composed here (it needs names and formatting); the server stamps actor, time and order.
    const draft = applyOp(this.view(), op, op.clientTs);
    op.auditDraft = draft.audit.map((a) => ({ action: a.action, targetId: a.targetId, summary: a.summary, changes: a.changes }));
    this.outbox.push(op); this._persist(); this._emit();
    this.flush();
    return op.opId;
  }

  async flush() {
    if (this.flushing || !this.online) return;
    this.flushing = true;
    try {
      while (this.outbox.length) {
        const op = this.outbox[0];
        let res;
        try { res = await this.transport.push(this.groupId, op); }
        catch (e) {
          if (e instanceof NetworkError || e?.name === "TypeError") { this._setOnlineQuiet(false); return; }
          res = { status: "rejected", reason: e?.message || "error" };
        }
        this.outbox.shift();
        if (res.status === "rejected") { this.rejected.push({ op, reason: res.reason, at: this.now() }); }
        else if (res.status === "duplicate") { try { const r = await this.transport.pull(this.groupId, this.cursor); this._remote(r.entities, r.audit, true); } catch { /* next sync */ } }
        else { this._remote(res.entities, res.audit, true); if (res.conflict) this.conflicts = [...(this.conflicts || []), res.conflict]; }
        this._persist(); this._emit();
      }
    } finally { this.flushing = false; }
  }
  _setOnlineQuiet(up) { this.online = up; this._emit(); if (!up) this._scheduleRetry(); }
  dismissRejected(i) { this.rejected.splice(i, 1); this._persist(); this._emit(); }

  // ---- presence ----
  setEditing(expenseId, title) {
    this.editing = expenseId ? { id: expenseId, title } : null;
    if (this.editing) this._track(); else this.transport.track?.(this.groupId, this.me.memberId, null);
  }
  _track() { this.transport.track?.(this.groupId, this.me.memberId, { memberId: this.me.memberId, name: this.me.name, editingId: this.editing.id, editingTitle: this.editing.title, at: this.now() }); }
}

// ---- group creation and joining (these are the only calls made before a session exists) ----
export async function createGroup(transport, { name, baseCurrency, creator, guests = [], now = Date.now }) {
  const id = rid(), inviteCode = rid().replace(/-/g, "").slice(0, 8);
  const op = { opId: rid(), type: "group.create", groupId: id, actor: { memberId: creator.id, name: creator.name }, clientTs: now(), payload: { group: { id, name, baseCurrency, createdAt: new Date(now()).toISOString(), createdBy: creator.id, inviteCode, budgetMinor: null }, creator: { ...creator, claimedBy: creator.deviceId } } };
  const res = await transport.push(id, op);
  if (res.status !== "ok") throw new Error(res.reason || "Could not create the group");
  const sess = { groupId: id, inviteCode };
  for (const g of guests) {
    const gid = rid();
    await transport.push(id, { opId: rid(), type: "member.add", groupId: id, actor: { memberId: creator.id, name: creator.name }, clientTs: now(), payload: { member: { id: gid, name: g } } });
  }
  return sess;
}

export async function joinGroup(transport, { groupId, inviteCode, deviceId, claimMemberId, newMember, now = Date.now }) {
  const memberId = claimMemberId || newMember.id;
  const type = claimMemberId ? "member.claim" : "member.join";
  const op = { opId: rid(), type, groupId, actor: { memberId, name: newMember?.name || "" }, clientTs: now(), payload: { inviteCode, deviceId, memberId: claimMemberId, member: newMember } };
  const res = await transport.push(groupId, op);
  if (res.status === "rejected") throw new Error(res.reason === "bad_invite" ? "That invite code is not valid" : res.reason === "already_claimed" ? "That profile was already claimed on another device" : res.reason);
  return { memberId };
}

// Registry of groups this device belongs to.
export const registry = {
  list: (kv) => kv.get("ledger:v1:groups") || [],
  add: (kv, g) => kv.set("ledger:v1:groups", [...registry.list(kv).filter((x) => x.id !== g.id), g]),
  remove: (kv, id) => kv.set("ledger:v1:groups", registry.list(kv).filter((x) => x.id !== id)),
};
