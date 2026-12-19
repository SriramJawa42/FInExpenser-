// One round of syncing for one shared group: send this phone's queued changes, then look at the Drive copy and
// make this phone match it. The app and the tests run this same code.
import { changeGroup, fileVersion, readGroup } from "./driveShare";
import { applySpec } from "../splitOps";
import { mergeRemote, newFromOthers, reconcile, sameShown } from "./merge";

export const isNet = (e) => /internet|network|fetch|failed to/i.test(e?.message || "");
export const isAuth = (e) => /expired|connect your google|access/i.test(e?.message || "");

// ctx: { get(): group, patch(fn), myEmail, myName, seen: Map, docs: Map, primed: Set, onDropped(msg) }
export async function syncGroup(id, ctx, { force = false, now = Date.now() } = {}) {
  // 1. send what has not gone out yet
  for (const o of [...(ctx.get()?.outbox || [])].filter((e) => !e.sentAt)) {
    try {
      const doc = await changeGroup(id, applySpec(o.spec), o.spec.sid);
      const applied = (doc.log || []).some((l) => l.op === o.spec.sid);
      ctx.patch((x) => mergeRemote({ ...x, outbox: (x.outbox || []).flatMap((e) => (e.id !== o.id ? [e] : applied ? [{ ...e, sentAt: now }] : [])) }, doc, ctx.myEmail));
      ctx.seen.delete(id);
    } catch (e) {
      if (isNet(e) || isAuth(e)) throw e; // keep it queued and try again later
      ctx.patch((x) => ({ ...x, outbox: (x.outbox || []).filter((e2) => e2.id !== o.id) })); // can no longer apply (e.g. the group got locked)
      ctx.onDropped?.(e.message);
    }
  }
  // 2. look at the Drive copy
  const m = await fileVersion(id);
  if (m.trashed) throw new Error("The owner deleted this shared group.");
  let doc, changed = false;
  if (!force && ctx.seen.get(id) === m.version && ctx.docs.has(id)) doc = ctx.docs.get(id);
  else { doc = await readGroup(id); ctx.seen.set(id, m.version); ctx.docs.set(id, doc); changed = true; }
  const before = ctx.get();
  const fresh = changed && before && ctx.primed.has(id) ? newFromOthers(before, doc, ctx.myName) : [];
  ctx.primed.add(id);
  ctx.patch((x) => {
    const outbox = reconcile(x.outbox, doc, now);
    const next = { ...mergeRemote({ ...x, outbox }, doc, ctx.myEmail), outbox };
    return sameShown(x, next) && JSON.stringify(x.outbox || []) === JSON.stringify(outbox) ? x : next;
  });
  return { fresh };
}
