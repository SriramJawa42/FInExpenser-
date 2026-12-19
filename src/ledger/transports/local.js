// Reference backend that runs inside the browser. It is a real implementation of the transport contract:
// one authoritative copy of each group (in `kv`), a lock around every write, a strictly increasing server
// timestamp, and change broadcast to other tabs through BroadcastChannel. It gives true multi-tab live sync
// and is what the unit tests use as the "server". It does NOT reach other phones: use the Supabase transport for that.
import { applyOp, emptyState } from "../reducer.js";
import { NetworkError } from "../sync.js";

const chain = new Map();
async function withLock(name, fn) {
  if (typeof navigator !== "undefined" && navigator.locks?.request) return navigator.locks.request(name, fn);
  const prev = chain.get(name) || Promise.resolve();
  const next = prev.then(fn, fn); chain.set(name, next.catch(() => {})); return next;
}
const KINDS = [["group", null], ["member", "members"], ["expense", "expenses"], ["settlement", "settlements"], ["recurring", "recurring"]];

export class LocalTransport {
  constructor({ kv, now = Date.now, channel = "spendsense-ledger" }) {
    this.kv = kv; this.now = now; this.offline = false; this.subs = new Map(); this.mine = new Map(); this.seen = new Map();
    this.bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(channel) : null;
    if (this.bc) this.bc.onmessage = (ev) => this._onMsg(ev.data);
  }
  label = "Local (this browser only)";
  setOffline(v) { this.offline = v; if (!v) this.subs.forEach((hs) => hs.forEach((h) => h.onStatus?.(true))); else this.subs.forEach((hs) => hs.forEach((h) => h.onStatus?.(false))); }
  _check() { if (this.offline) throw new NetworkError("offline"); }
  _key(id) { return `ledger:v1:srv:${id}`; }

  async push(groupId, op) {
    this._check();
    return withLock(`ledger-${groupId}`, async () => {
      const st = this.kv.get(this._key(groupId)) || emptyState(groupId);
      const ts = Math.max(this.now(), (st.lastTs || 0) + 1);
      const r = applyOp(st, op, ts);
      if (r.status === "ok") {
        r.state.lastTs = ts; this.kv.set(this._key(groupId), r.state);
        this.bc?.postMessage({ t: "ent", groupId, entities: r.changed, audit: r.audit });
      } else if (r.status === "exists") { this.kv.set(this._key(groupId), r.state); }
      return { status: r.status, reason: r.reason, conflict: r.conflict, entities: r.changed, audit: r.audit, serverTs: ts };
    });
  }

  async pull(groupId, since = 0) {
    this._check();
    const st = this.kv.get(this._key(groupId));
    if (!st) return { entities: [], audit: [] };
    const entities = [];
    if (st.group && st.group.serverTs > since) entities.push({ kind: "group", row: st.group });
    for (const [kind, key] of KINDS) if (key) for (const row of Object.values(st[key])) if (row.serverTs > since) entities.push({ kind, row });
    return { entities, audit: st.audit.filter((a) => a.at > since), seenOps: st.seenOps };
  }

  // What an invite link shows before joining: group name and the guest profiles that can be claimed.
  async preview(groupId, code) {
    this._check();
    const st = this.kv.get(this._key(groupId));
    if (!st?.group || st.group.inviteCode !== code) throw new Error("That invite is not valid");
    return { name: st.group.name, baseCurrency: st.group.baseCurrency, guests: Object.values(st.members).filter((m) => m.isGuest).map((m) => ({ id: m.id, name: m.name })) };
  }

  subscribe(groupId, h) {
    if (!this.subs.has(groupId)) this.subs.set(groupId, new Set());
    this.subs.get(groupId).add(h);
    this.bc?.postMessage({ t: "hello", groupId });
    return () => this.subs.get(groupId)?.delete(h);
  }
  // Presence: announce (or clear, with payload null) what this member is editing.
  track(groupId, memberId, payload) {
    if (payload) this.mine.set(groupId, { memberId, payload }); else this.mine.delete(groupId);
    this.bc?.postMessage({ t: "presence", groupId, memberId, payload });
  }

  _onMsg(m) {
    const hs = this.subs.get(m.groupId); if (!hs) return;
    if (m.t === "ent") hs.forEach((h) => h.onEntities?.(m.entities, m.audit));
    else if (m.t === "hello") { const p = this.mine.get(m.groupId); if (p) this.track(m.groupId, p.memberId, { ...p.payload, at: this.now() }); }
    else if (m.t === "presence") {
      const map = this.seen.get(m.groupId) || new Map(); this.seen.set(m.groupId, map);
      if (m.payload) map.set(m.memberId, m.payload); else map.delete(m.memberId);
      hs.forEach((h) => h.onPresence?.([...map.values()]));
    }
  }
}

// localStorage-backed key/value with JSON, used by the app. Tests pass a Map-backed one.
export const browserKV = () => ({
  get: (k) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
});
