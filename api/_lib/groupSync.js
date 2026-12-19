import { createHash, randomBytes } from "node:crypto";
import { CATS, SPLIT_MODES, validateAlloc, validVpa, balances, suggest } from "../../src/splitMath.js";
import { validPhone, waInvite, waNumber } from "../../src/split/whatsapp.js";
import * as ops from "../../src/splitOps.js";

export class GroupError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (message, status = 400) => { throw new GroupError(status, message); };
const hash = x => createHash("sha256").update(x).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const tokenOk = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const idOk = v => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
const nameOk = v => typeof v === "string" && !!v.trim() && v === v.trim() && v.length <= 40 && !(v in Object.prototype) && v !== "all";
const itemId = v => typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const member = (g, v) => { if (!g.members.includes(v)) bad("Unknown member."); return v; };
const text = (v, max) => { if (typeof v !== "string" || !v.trim() || v.length > max) bad("Invalid text."); return v.trim(); };
const amount = v => { if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1e12 || Math.abs(v * 100 - Math.round(v * 100)) > .001) bad("Invalid amount."); return v; };
function item(g, v) {
  if (!v || !itemId(v.id) || !/^\d{4}-\d{2}-\d{2}$/.test(v.date || "")) bad("Invalid entry.");
  const base = { id: v.id, date: v.date, amount: amount(v.amount) };
  if (v.kind === "settle") {
    if (v.from === v.to) bad("Select different members.");
    return { ...base, kind: "settle", from: member(g, v.from), to: member(g, v.to) };
  }
  if (v.kind !== "expense" || !Array.isArray(v.split) || new Set(v.split).size !== v.split.length || !v.split.every(m => g.members.includes(m))) bad("Invalid split.");
  const mode = v.mode || "equal";
  if (!SPLIT_MODES.some(([key]) => key === mode)) bad("Invalid method.");
  const alloc = mode === "equal" ? undefined : Object.fromEntries(v.split.map(m => {
    const n = v.alloc?.[m];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1e12) bad("Invalid split value.");
    return [m, n];
  }));
  if (!validateAlloc({ mode, amount: base.amount, split: v.split, alloc }).ok) bad("Invalid split totals.");
  return { ...base, kind: "expense", desc: text(v.desc, 60), cat: CATS.includes(v.cat) ? v.cat : "Other", paidBy: member(g, v.paidBy), split: v.split, mode, ...(alloc ? { alloc } : {}) };
}
function initial(group) {
  if (!group || !Array.isArray(group.members) || group.members.length < 2 || group.members.length > 100 || !group.members.every(nameOk) ||
      new Set(group.members.map(m => m.toLowerCase())).size !== group.members.length || !Array.isArray(group.items) || group.items.length > 3000) bad("Invalid group or too many entries.");
  const g = { name: text(group.name, 40), members: group.members, items: [], log: [], phones: {}, upi: {}, locked: !!group.locked };
  for (const v of group.items) {
    const i = item(g, v);
    g.items.push({ ...i, deleted: !!v.deleted, ts: Number.isFinite(v.ts) ? v.ts : Date.now(), ver: Number.isSafeInteger(v.ver) && v.ver > 0 ? v.ver : 1, ...(g.members.includes(v.by) ? { by: v.by } : {}) });
  }
  if (new Set(g.items.map(i => i.id)).size !== g.items.length) bad("Duplicate entries.");
  for (const m of g.members) {
    if (validPhone(group.phones?.[m])) g.phones[m] = waNumber(group.phones[m]);
    if (validVpa(group.upi?.[m])) g.upi[m] = group.upi[m];
  }
  if (waInvite(group.wa)) g.wa = waInvite(group.wa);
  g.log = (Array.isArray(group.log) ? group.log : []).slice(-200).filter(l => l && typeof l.text === "string" && typeof l.by === "string").map(l => ({ id: secret().slice(0,16), at: Number.isFinite(l.at) ? l.at : Date.now(), by: l.by.slice(0,40), text: l.text.slice(0,200) }));
  return g;
}
function apply(g, a, by) {
  if (!a || typeof a !== "object") bad("Invalid action.");
  const note = (verb, i) => i.kind === "settle" ? `${verb} ${i.from} paid ${i.to} ${i.amount}` : `${verb} ${i.desc} (${i.amount})`;
  switch (a.type) {
    case "add":
    case "edit":
    case "settle": {
      const i = item(g, a.item);
      if (a.type === "settle" ? i.kind !== "settle" : i.kind !== "expense") bad("Wrong entry type.");
      const old = g.items.find(v => v.id === i.id);
      if (a.type === "edit" && (!old || old.deleted || old.kind !== "expense")) bad("Entry no longer exists.", 409);
      if (a.type === "edit" && (old.ver || 1) !== a.expectedVer) bad("This expense changed on another phone. Close this form and reopen the updated expense.", 409);
      if (a.type !== "edit" && old) {
        if (!old.deleted && JSON.stringify(item(g, old)) === JSON.stringify(i)) return g;
        bad("Entry already exists.", 409);
      }
      if (a.type === "settle") {
        const due = suggest(balances(g)).find(s => s.from === i.from && s.to === i.to);
        if (!due || i.amount > due.amount) bad("Payment amount changed. Review the current balances.", 409);
      }
      if (a.type !== "edit" && g.items.length >= 3000) bad("Group entry limit reached.");
      return (a.type === "add" ? ops.opAddItem : a.type === "edit" ? ops.opEditItem : ops.opSettle)(i, by, note(a.type === "edit" ? "edited" : "recorded", i))(g);
    }
    case "delete":
    case "restore": {
      const i = g.items.find(v => v.id === a.id);
      if (!i) bad("Entry not found.", 409);
      return (a.type === "delete" ? ops.opDeleteItem : ops.opRestoreItem)(i.id, by, note(a.type === "delete" ? "deleted" : "restored", i))(g);
    }
    case "lock": return ops.opSetLocked(!!a.value, by)(g);
    case "member": {
      if (!nameOk(a.name) || g.members.length >= 100 || g.members.some(m => m.toLowerCase() === a.name.toLowerCase())) bad("Choose a unique member name.");
      if (a.phone && !validPhone(a.phone)) bad("Invalid phone.");
      return ops.opAddMember(a.name, by, a.phone)(g);
    }
    case "phone": if (a.value && !validPhone(a.value)) bad("Invalid phone."); return ops.opSetPhone(member(g, a.member), a.value, by)(g);
    case "upi": if (a.value && (typeof a.value !== "string" || a.value.length > 120 || !validVpa(a.value))) bad("Invalid UPI ID."); return ops.opSetUpi(member(g, a.member), a.value, by)(g);
    case "whatsapp": if (a.value && !waInvite(a.value)) bad("Invalid WhatsApp link."); return ops.opSetWaLink(a.value, by)(g);
    default: bad("Unknown action.");
  }
}
export async function handleGroup(store, b) {
  if (!b || !idOk(b.id)) bad("Invalid group ID.");
  if (b.type === "create") {
    if (!tokenOk(b.token)) bad("Invalid credential.");
    const existing = await store.get(b.id);
    if (existing) {
      const r = JSON.parse(existing);
      if (r.owner === r.people.find(p => p.token === hash(b.token))?.name) return view(r, r.owner);
      bad("Group ID already in use.", 409);
    }
    const group = initial(b.group), owner = member(group, b.me);
    const r = { revision: 1, group, owner, people: [{ name: owner, token: hash(b.token) }], invites: [] };
    if (!(await store.cas(b.id, null, JSON.stringify(r)))) bad("Group already exists. Try again.", 409);
    return view(r, owner);
  }
  if (!tokenOk(b.token)) bad("Invalid credential.", 401);
  const raw = await store.get(b.id);
  if (!raw) bad("Group unavailable.", 404);
  const r = JSON.parse(raw), token = hash(b.token);
  const person = r.people.find(p => p.token === token);
  const save = async (change = true) => {
    if (change) r.revision++;
    if (!(await store.cas(b.id, raw, JSON.stringify(r)))) bad("Another member just updated the group. Refresh and try again.", 409);
  };
  if (b.type === "join") {
    if (person) return view(r, person.name); // safe retry after a dropped response
    const invite = r.invites.find(i => tokenOk(b.invite) && i.token === hash(b.invite) && i.expires > Date.now());
    if (!invite) bad("Invitation invalid, used or expired.", 403);
    r.people = r.people.filter(p => p.name !== invite.name);
    r.people.push({ name: invite.name, token });
    r.invites = r.invites.filter(i => i.name !== invite.name);
    await save(false);
    return view(r, invite.name);
  }
  if (!person) bad("Access denied. Ask the group creator for a new invitation.", 403);
  if (b.type === "read") return view(r, person.name);
  if (b.type === "invite") {
    if (person.name !== r.owner || b.member === r.owner) bad("Only the group creator can invite friends.", 403);
    member(r.group, b.member);
    const invite = secret();
    r.invites = r.invites.filter(i => i.name !== b.member);
    r.invites.push({ name: b.member, token: hash(invite), expires: Date.now() + 7 * 86400000 });
    await save(false);
    return { ...view(r, person.name), invite: `${b.id}.${invite}` };
  }
  if (b.type !== "mutate") bad("Unknown request.");
  if (r.revision !== b.revision) bad("Another member updated this group. Refresh and try again.", 409);
  try { r.group = apply(r.group, b.action, person.name); }
  catch (e) { if (e instanceof GroupError) throw e; bad(e.message || "Change rejected."); }
  await save();
  return view(r, person.name);
}
function view(r, name) {
  return { ok: true, group: r.group, revision: r.revision, me: name, admin: name === r.owner };
}
