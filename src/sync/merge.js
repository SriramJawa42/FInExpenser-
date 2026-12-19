// Pure helpers that decide what a phone shows for a shared group: the Drive copy plus this phone's not-yet-sent changes.
import { applySpec } from "../splitOps";

export const FIELDS = ["name", "members", "items", "locked", "log", "upi", "emails"];

// Which member is the person signed in to Google on this phone?
export const matchMe = (emails, myEmail) => (myEmail ? Object.entries(emails || {}).find(([, e]) => String(e).toLowerCase() === myEmail.toLowerCase())?.[0] || null : null);

// Re-apply queued changes on top of a Drive copy (a change that no longer fits, e.g. group got locked, is skipped).
// Changes the Drive copy already contains are not applied again.
export const withPending = (doc, outbox = []) => outbox.reduce((d, o) => {
  if ((d.log || []).some((l) => l.op === o.spec.sid)) return d;
  try { return applySpec(o.spec)(d); } catch { return d; }
}, doc);

// Decide what to do with each queued change after looking at the Drive copy.
//  - sent and now seen for a while  -> done, forget it
//  - sent but missing from Drive     -> another phone overwrote it at the same moment: send it again
const GRACE = 2000;
export const reconcile = (outbox = [], doc, now = Date.now()) => outbox.flatMap((o) => {
  const seen = (doc.log || []).some((l) => l.op === o.spec.sid);
  if (seen) return o.sentAt && now - o.sentAt > GRACE ? [] : [{ ...o, sentAt: o.sentAt || now }];
  return o.sentAt ? [{ ...o, sentAt: 0 }] : [o];
});

export const mergeRemote = (g, doc, myEmail) => {
  const v = withPending(doc, g.outbox);
  const emails = v.emails || {};
  const mine = g.me && v.members.includes(g.me) ? g.me : matchMe(emails, myEmail);
  return { ...g, name: v.name || g.name, members: v.members, items: v.items, locked: !!v.locked, log: v.log || [], upi: v.upi || {}, emails, me: mine || null };
};
export const sameShown = (a, b) => (a.me || null) === (b.me || null) && FIELDS.every((k) => JSON.stringify(a[k] ?? (k === "locked" ? false : undefined)) === JSON.stringify(b[k]));

// Activity entries made by other people that this phone has not seen yet.
export const newFromOthers = (g, doc, myName) => {
  const known = new Set((g.log || []).map((l) => l.id));
  return (doc.log || []).filter((l) => !known.has(l.id) && l.by !== myName);
};
