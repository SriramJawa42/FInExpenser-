// Supabase backend: REST for writes (one RPC, ledger_apply_op) and reads, Realtime WebSocket for live changes and
// presence. No SDK is needed, so nothing new is added to package.json. Each phone signs in anonymously (Supabase
// "anonymous sign-ins") and keeps that identity; membership is enforced in the database (see supabase/schema.sql).
import { NetworkError } from "../sync.js";

const TABLES = { ledger_groups: "group", ledger_members: "member", ledger_expenses: "expense", ledger_settlements: "settlement", ledger_recurring: "recurring" };
const SESSION_KEY = "ledger:v1:sb-session";

export class SupabaseTransport {
  constructor({ url, anonKey, kv, fetchImpl, WebSocketImpl, now = Date.now }) {
    this.url = url.replace(/\/+$/, ""); this.key = anonKey; this.kv = kv; this.now = now;
    this.fetch = fetchImpl || ((...a) => globalThis.fetch(...a));
    this.WS = WebSocketImpl || globalThis.WebSocket;
    this.channels = new Map();
  }
  label = "Cloud (Supabase)";

  // ---- auth ----
  async session() {
    let s = this.kv.get(SESSION_KEY);
    if (s && s.expiresAt - this.now() > 60000) return s;
    let res;
    try {
      res = s?.refresh
        ? await this.fetch(`${this.url}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: this.key, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.refresh }) })
        : null;
      if (!res || !res.ok) res = await this.fetch(`${this.url}/auth/v1/signup`, { method: "POST", headers: { apikey: this.key, "Content-Type": "application/json" }, body: "{}" });
    } catch { throw new NetworkError("offline"); }
    if (!res.ok) throw new Error("Could not sign in to the sync server. Check that Anonymous sign-ins are enabled.");
    const j = await res.json();
    s = { token: j.access_token, refresh: j.refresh_token, expiresAt: this.now() + (j.expires_in || 3600) * 1000, uid: j.user?.id };
    this.kv.set(SESSION_KEY, s);
    return s;
  }
  async _req(path, opts = {}) {
    const s = await this.session();
    let res;
    try { res = await this.fetch(`${this.url}${path}`, { ...opts, headers: { apikey: this.key, Authorization: `Bearer ${s.token}`, "Content-Type": "application/json", ...(opts.headers || {}) } }); }
    catch { throw new NetworkError("offline"); }
    if (res.status >= 500 || res.status === 0) throw new NetworkError(`server ${res.status}`);
    if (!res.ok) { let m = `${res.status}`; try { m = (await res.json()).message || m; } catch { /* body is not JSON */ } throw new Error(m); }
    return res.status === 204 ? null : res.json();
  }

  // ---- writes and reads ----
  push(groupId, op) { return this._req("/rest/v1/rpc/ledger_apply_op", { method: "POST", body: JSON.stringify({ op }) }); }
  async preview(groupId, code) { return this._req("/rest/v1/rpc/ledger_invite_preview", { method: "POST", body: JSON.stringify({ gid: groupId, code }) }); }

  async pull(groupId, since = 0) {
    const entities = []; let audit = [];
    const page = async (table, filter, order, tsCol, handle) => {
      let from = since;
      for (let guard = 0; guard < 200; guard++) {
        const rows = await this._req(`/rest/v1/${table}?select=doc&${filter}&${tsCol}=gt.${from}&order=${order}.asc&limit=1000`);
        rows.forEach(handle);
        if (rows.length < 1000) break;
        from = rows[rows.length - 1].doc[tsCol === "at" ? "at" : "serverTs"];
      }
    };
    for (const [table, kind] of Object.entries(TABLES)) {
      await page(table, table === "ledger_groups" ? `id=eq.${encodeURIComponent(groupId)}` : `group_id=eq.${encodeURIComponent(groupId)}`, "server_ts", "server_ts", (r) => entities.push({ kind, row: r.doc }));
    }
    await page("ledger_audit", `group_id=eq.${encodeURIComponent(groupId)}`, "at", "at", (r) => audit.push(r.doc));
    return { entities, audit };
  }

  // ---- realtime ----
  subscribe(groupId, h) {
    const ch = { groupId, h, ws: null, ref: 0, joined: false, presence: new Map(), pendingTrack: null, closed: false, tries: 0 };
    this.channels.set(groupId, ch);
    this._open(ch);
    return () => { ch.closed = true; clearInterval(ch.hb); clearInterval(ch.tk); try { ch.ws?.close(); } catch { /* already closed */ } this.channels.delete(groupId); };
  }
  async _open(ch) {
    if (ch.closed || !this.WS) return;
    let s;
    try { s = await this.session(); } catch { return this._retry(ch); }
    const wsUrl = `${this.url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(this.key)}&vsn=1.0.0`;
    const ws = (ch.ws = new this.WS(wsUrl));
    const send = (topic, event, payload) => ws.send(JSON.stringify({ topic, event, payload, ref: String(++ch.ref), join_ref: ch.joinRef }));
    ch.send = send;
    ws.onopen = () => {
      const g = encodeURIComponent(ch.groupId);
      const changes = Object.keys(TABLES).map((table) => ({ event: "*", schema: "public", table, filter: table === "ledger_groups" ? `id=eq.${ch.groupId}` : `group_id=eq.${ch.groupId}` }));
      changes.push({ event: "INSERT", schema: "public", table: "ledger_audit", filter: `group_id=eq.${ch.groupId}` });
      ch.joinRef = String(ch.ref + 1);
      ch.topic = `realtime:ledger-${ch.groupId}`;
      send(ch.topic, "phx_join", { config: { broadcast: { self: false }, presence: { key: ch.presenceKey || "device" }, postgres_changes: changes }, access_token: s.token });
      ch.hb = setInterval(() => ws.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ch.ref) })), 25000);
      ch.tk = setInterval(async () => { try { const n = await this.session(); if (ch.joined) send(ch.topic, "access_token", { access_token: n.token }); } catch { /* retried on next tick */ } }, 50 * 60 * 1000);
    };
    ws.onmessage = (ev) => this._msg(ch, JSON.parse(ev.data));
    ws.onclose = () => { clearInterval(ch.hb); clearInterval(ch.tk); const was = ch.joined; ch.joined = false; if (was) ch.h.onStatus?.(false); this._retry(ch); };
    ws.onerror = () => { try { ws.close(); } catch { /* already closing */ } };
  }
  _retry(ch) { if (ch.closed) return; ch.tries++; setTimeout(() => this._open(ch), Math.min(30000, 1000 * 2 ** Math.min(ch.tries, 5))); }

  _msg(ch, m) {
    if (m.event === "phx_reply" && m.topic === ch.topic && m.payload?.status === "ok" && !ch.joined) {
      ch.joined = true; ch.tries = 0; ch.h.onStatus?.(true);
      if (ch.pendingTrack !== null) this._presence(ch, ch.pendingTrack);
    } else if (m.event === "phx_error" || m.event === "phx_close") { try { ch.ws.close(); } catch { /* retry follows */ } }
    else if (m.event === "postgres_changes") {
      const d = m.payload?.data; if (!d || d.type === "DELETE" || !d.record?.doc) return;       // nothing is ever hard-deleted
      if (d.table === "ledger_audit") ch.h.onEntities?.([], [d.record.doc]);
      else if (TABLES[d.table]) ch.h.onEntities?.([{ kind: TABLES[d.table], row: d.record.doc }], []);
    } else if (m.event === "presence_state") {
      ch.presence = new Map(); Object.values(m.payload || {}).forEach((v) => { const p = v.metas?.[v.metas.length - 1]; if (p?.memberId) ch.presence.set(p.memberId, p); });
      ch.h.onPresence?.([...ch.presence.values()]);
    } else if (m.event === "presence_diff") {
      Object.values(m.payload?.leaves || {}).forEach((v) => v.metas?.forEach((p) => ch.presence.delete(p.memberId)));
      Object.values(m.payload?.joins || {}).forEach((v) => { const p = v.metas?.[v.metas.length - 1]; if (p?.memberId) ch.presence.set(p.memberId, p); });
      ch.h.onPresence?.([...ch.presence.values()]);
    }
  }
  _presence(ch, payload) {
    if (!ch.send || !ch.joined) return;
    ch.send(ch.topic, "presence", payload ? { type: "presence", event: "track", payload } : { type: "presence", event: "untrack" });
  }
  track(groupId, memberId, payload) {
    const ch = this.channels.get(groupId); if (!ch) return;
    ch.presenceKey = memberId; ch.pendingTrack = payload; this._presence(ch, payload);
  }
}
