// Changes to a group, written as small pure functions: (group) => group. The same ones run on this phone for private groups
// and on the newest Drive copy for shared groups, so both behave the same. Every change is versioned and written to the activity log.
import { uid } from "./utils";

const LOG_MAX = 200;
export const LOCKED_MSG = "This group is locked. Unlock it to change expenses.";
const logged = (d, by, text) => ({ ...d, log: [...(d.log || []), { id: uid(), at: Date.now(), by: by || "Someone", text }].slice(-LOG_MAX) });
const guard = (d) => { if (d.locked) throw new Error(LOCKED_MSG); };
const touch = (old, patch, by) => ({ ...old, ...patch, id: old.id, ts: old.ts, ver: (old.ver || 1) + 1, upd: Date.now(), by });

export const opAddItem = (item, by, text) => (d) => {
  guard(d);
  if (d.items.some((i) => i.id === item.id)) return d;
  return logged({ ...d, items: [...d.items, { ...item, ts: item.ts || Date.now(), ver: 1, upd: Date.now(), by }] }, by, text);
};
export const opSettle = (item, by, text) => (d) => {
  if (d.items.some((i) => i.id === item.id)) return d;
  return logged({ ...d, items: [...d.items, { ...item, ts: item.ts || Date.now(), ver: 1, upd: Date.now(), by }] }, by, text);
};
export const opEditItem = (item, by, text) => (d) => {
  guard(d);
  if (!d.items.some((i) => i.id === item.id)) return d;
  return logged({ ...d, items: d.items.map((i) => (i.id === item.id ? touch(i, item, by) : i)) }, by, text);
};
export const opDeleteItem = (id, by, text) => (d) => {
  const it = d.items.find((i) => i.id === id);
  if (!it || it.deleted) return d;
  if (it.kind !== "settle") guard(d);
  return logged({ ...d, items: d.items.map((i) => (i.id === id ? touch(i, { deleted: true }, by) : i)) }, by, text);
};
export const opRestoreItem = (id, by, text) => (d) => {
  const it = d.items.find((i) => i.id === id);
  if (!it || !it.deleted) return d;
  return logged({ ...d, items: d.items.map((i) => (i.id === id ? touch(i, { deleted: false }, by) : i)) }, by, text);
};
export const opAddMember = (name, by, email) => (d) => {
  guard(d);
  if (d.members.includes(name)) return d;
  const emails = email ? { ...(d.emails || {}), [name]: String(email).trim().toLowerCase() } : d.emails;
  return logged({ ...d, members: [...d.members, name], ...(emails ? { emails } : {}) }, by, `added ${name} to the group`);
};
// Which Google account is this member? Lets their phone join the group on its own and know who "I" am.
export const opSetEmail = (member, email, by) => (d) => {
  const next = { ...(d.emails || {}) }; const v = String(email || "").trim().toLowerCase();
  if (v) next[member] = v; else delete next[member];
  return (d.emails || {})[member] === (next[member] || undefined) ? d : logged({ ...d, emails: next }, by, v ? `linked ${member}'s Google account` : `unlinked ${member}'s Google account`);
};
export const opSetLocked = (locked, by) => (d) => (!!d.locked === !!locked ? d : logged({ ...d, locked: !!locked }, by, locked ? "locked the group" : "unlocked the group"));
export const opSetUpi = (member, vpa, by) => (d) => {
  const next = { ...(d.upi || {}) }; const v = String(vpa || "").trim();
  if (v) next[member] = v; else delete next[member];
  return (d.upi || {})[member] === (next[member] || undefined) ? d : logged({ ...d, upi: next }, by, v ? `set ${member}'s UPI ID` : `removed ${member}'s UPI ID`);
};

// ---------- queued changes ----------
// A change is stored as a small plain object so it can wait in the phone's outbox (offline) and be sent later.
export const spec = {
  add: (item, by, text) => ({ t: "add", item, by, text, sid: uid() }),
  edit: (item, by, text) => ({ t: "edit", item, by, text, sid: uid() }),
  del: (id, by, text) => ({ t: "del", id, by, text, sid: uid() }),
  restore: (id, by, text) => ({ t: "restore", id, by, text, sid: uid() }),
  settle: (item, by, text) => ({ t: "settle", item, by, text, sid: uid() }),
  member: (name, by, email) => ({ t: "member", name, email, by, sid: uid() }),
  email: (member, email, by) => ({ t: "email", member, email, by, sid: uid() }),
  lock: (locked, by) => ({ t: "lock", locked, by, sid: uid() }),
  upi: (member, vpa, by) => ({ t: "upi", member, vpa, by, sid: uid() }),
};
const BUILD = {
  add: (s) => opAddItem(s.item, s.by, s.text), edit: (s) => opEditItem(s.item, s.by, s.text), del: (s) => opDeleteItem(s.id, s.by, s.text),
  restore: (s) => opRestoreItem(s.id, s.by, s.text), settle: (s) => opSettle(s.item, s.by, s.text), member: (s) => opAddMember(s.name, s.by, s.email), email: (s) => opSetEmail(s.member, s.email, s.by),
  lock: (s) => opSetLocked(s.locked, s.by), upi: (s) => opSetUpi(s.member, s.vpa, s.by),
};
// The group change for a spec. The newest activity entry is stamped with the spec id so a save can be verified later.
export const applySpec = (s) => (d) => {
  const out = BUILD[s.t](s)(d);
  if (out === d || !out.log?.length) return out;
  const log = out.log.slice(); log[log.length - 1] = { ...log[log.length - 1], op: s.sid };
  return { ...out, log };
};
