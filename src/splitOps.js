// Changes to a group, written as small pure functions: (group) => group. Every change is versioned and written to the activity log.
import { uid } from "./utils.js";
import { validPhone, waInvite, waNumber } from "./split/whatsapp.js";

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
export const opAddMember = (name, by, phone) => (d) => {
  guard(d);
  if (d.members.includes(name)) return d;
  const phones = phone && validPhone(phone) ? { ...(d.phones || {}), [name]: waNumber(phone) } : d.phones;
  return logged({ ...d, members: [...d.members, name], ...(phones ? { phones } : {}) }, by, `added ${name} to the group`);
};
// A member's WhatsApp number, used to open their chat for invites and payment reminders. The number itself is not written to the log.
export const opSetPhone = (member, phone, by) => (d) => {
  const next = { ...(d.phones || {}) }; const v = validPhone(phone) ? waNumber(phone) : "";
  if (v) next[member] = v; else delete next[member];
  return (d.phones || {})[member] === (next[member] || undefined) ? d : logged({ ...d, phones: next }, by, v ? `saved ${member}'s WhatsApp number` : `removed ${member}'s WhatsApp number`);
};
// The invite link of the WhatsApp group this Split group talks in. An empty value removes it.
export const opSetWaLink = (link, by) => (d) => {
  const v = waInvite(link);
  if ((d.wa || "") === v) return d;
  const { wa, ...rest } = d;
  return logged(v ? { ...rest, wa: v } : rest, by, v ? "linked the WhatsApp group" : "removed the WhatsApp group link");
};
export const opSetLocked = (locked, by) => (d) => (!!d.locked === !!locked ? d : logged({ ...d, locked: !!locked }, by, locked ? "locked the group" : "unlocked the group"));
export const opSetUpi = (member, vpa, by) => (d) => {
  const next = { ...(d.upi || {}) }; const v = String(vpa || "").trim();
  if (v) next[member] = v; else delete next[member];
  return (d.upi || {})[member] === (next[member] || undefined) ? d : logged({ ...d, upi: next }, by, v ? `set ${member}'s UPI ID` : `removed ${member}'s UPI ID`);
};
