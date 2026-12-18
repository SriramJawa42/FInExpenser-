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
export const opAddMember = (name, by) => (d) => {
  guard(d);
  return d.members.includes(name) ? d : logged({ ...d, members: [...d.members, name] }, by, `added ${name} to the group`);
};
export const opSetLocked = (locked, by) => (d) => (!!d.locked === !!locked ? d : logged({ ...d, locked: !!locked }, by, locked ? "locked the group" : "unlocked the group"));
export const opSetUpi = (member, vpa, by) => (d) => {
  const next = { ...(d.upi || {}) }; const v = String(vpa || "").trim();
  if (v) next[member] = v; else delete next[member];
  return (d.upi || {})[member] === (next[member] || undefined) ? d : logged({ ...d, upi: next }, by, v ? `set ${member}'s UPI ID` : `removed ${member}'s UPI ID`);
};
