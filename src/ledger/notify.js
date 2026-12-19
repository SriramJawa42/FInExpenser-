// Decides who should be told about an audit entry. Pure: the caller (session) supplies the signed-in member and
// delivers the result (in-app toast, browser/Android notification). The SQL schema has a matching server-side
// queue (notification_queue) for real push delivery when the app is closed.
import { formatMinor } from "./money.js";

export function notificationFor(entry, state, meId) {
  if (!entry || entry.actorId === meId || !state.group) return null;
  const cur = state.group.baseCurrency;
  const involved = (e) => e && (e.shares?.some((x) => x.memberId === meId) || e.payersBase?.some((x) => x.memberId === meId));
  const mine = (e) => formatMinor(e?.shares?.find((x) => x.memberId === meId)?.amountMinor || 0, cur);
  const g = state.group.name;
  switch (entry.action) {
    case "expense.create": { const e = state.expenses[entry.targetId]; return involved(e) ? { title: `${g}: new bill`, body: `${entry.summary}. Your share ${mine(e)}.`, kind: "bill" } : null; }
    case "expense.update": { const e = state.expenses[entry.targetId]; return involved(e) ? { title: `${g}: split edited`, body: `${entry.summary}. Your share is now ${mine(e)}.`, kind: "edit" } : null; }
    case "expense.delete": { const e = state.expenses[entry.targetId]; return involved(e) ? { title: `${g}: bill deleted`, body: entry.summary, kind: "edit" } : null; }
    case "expense.restore": { const e = state.expenses[entry.targetId]; return involved(e) ? { title: `${g}: bill restored`, body: entry.summary, kind: "edit" } : null; }
    case "settlement.add": { const s = state.settlements[entry.targetId]; return s && (s.fromMemberId === meId || s.toMemberId === meId) ? { title: `${g}: payment recorded`, body: entry.summary, kind: "settle" } : null; }
    case "nudge": return entry.targetId === meId ? { title: `${g}: reminder`, body: entry.summary, kind: "nudge" } : null;
    case "group.update": return { title: g, body: entry.summary, kind: "group" };
    default: return null;
  }
}

// Browser / Android delivery. Safe to call anywhere; silently does nothing when notifications are unavailable.
export async function deliverSystemNotification(n) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) new Notification(n.title, { body: n.body, tag: n.kind });
  } catch { /* not supported */ }
}
