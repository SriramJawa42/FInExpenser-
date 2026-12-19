import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GroupSession, newId, registry } from "../sync.js";
import { browserKV } from "../transports/local.js";
import { getTransport } from "../config.js";
import { deliverSystemNotification } from "../notify.js";
import { occurrencesUpTo } from "../recurring.js";
import { computeExpense, budgetStatus } from "../engine.js";
import { budgetRows, crossedThresholds } from "../analytics.js";
import { formatMinor } from "../money.js";

export const kv = browserKV();
export function deviceId() { let d = kv.get("ledger:v1:device"); if (!d) { d = newId(); kv.set("ledger:v1:device", d); } return d; }

const listeners = new Set();
const bump = () => listeners.forEach((f) => f());
export const addGroup = (g) => { registry.add(kv, g); bump(); };
export const dropGroup = (id) => { registry.remove(kv, id); bump(); };
export function useRegistry() {
  const [list, setList] = useState(() => registry.list(kv));
  useEffect(() => { const f = () => setList(registry.list(kv)); listeners.add(f); window.addEventListener("storage", f); return () => { listeners.delete(f); window.removeEventListener("storage", f); }; }, []);
  const kind = getTransport().kind;
  return list.filter((g) => (g.backend || "local") === kind);
}

// Opens a sync session for one group and keeps React in step with it.
export function useSession(meta, { toast }) {
  const [session, setSession] = useState(null);
  const toastRef = useRef(toast); toastRef.current = toast;
  useEffect(() => {
    const s = new GroupSession({
      groupId: meta.id, transport: getTransport(), kv, me: { memberId: meta.meId, name: meta.meName }, deviceId: deviceId(),
      onNotify: (n) => { toastRef.current({ text: `${n.title}: ${n.body}`, ms: 8000 }); deliverSystemNotification(n); },
    });
    setSession(s); s.start();
    return () => { s.stop(); setSession(null); };
  }, [meta.id, meta.meId]);
  const subscribe = useCallback((f) => (session ? session.subscribe(f) : () => {}), [session]);
  useSyncExternalStore(subscribe, () => (session ? session.version : -1));
  return { session, view: session?.view() || null };
}

// Bills from recurring rules. Ids are deterministic, so two phones doing this at once write the same row.
export function useRecurringRunner(session, view) {
  const done = useRef(new Set());
  useEffect(() => {
    if (!session || !view?.group || !session.ready || !session.online || view.group.locked || view.group.archived) return;
    const me = view.members[session.me.memberId]; if (!me || me.isGuest) return;
    const nowIso = new Date().toISOString();
    Object.values(view.recurring).forEach((rule) => {
      occurrencesUpTo(rule, nowIso).forEach((o) => {
        if (view.expenses[o.expenseId] || done.current.has(o.expenseId)) return;
        done.current.add(o.expenseId);
        try {
          const e = computeExpense({ ...rule.template, id: o.expenseId, spentAt: o.at, recurringRuleId: rule.id, createdAt: nowIso }, { baseCurrency: view.group.baseCurrency });
          session.dispatch("expense.ensure", { expense: e });
        } catch { /* a rule whose members changed is skipped; the person can fix the rule */ }
      });
    });
  }, [session, view, session?.ready, session?.online]);
}

// Toast once when a personal or group budget crosses 80% and again at 100%.
export function useBudgetAlerts(view, meId, toast) {
  useEffect(() => {
    if (!view?.group) return;
    const key = `ledger:v1:budget:${view.group.id}`, seen = kv.get(key) || {};
    budgetRows(view).filter((r) => r.scope === "group" || r.id === meId).forEach((r) => {
      crossedThresholds(seen[r.id] ?? 0, r.pct).forEach((th) => toast({ tone: th >= 100 ? "danger" : "warn", ms: 9000, text: `${th >= 100 ? "Over" : `${th}% of`} ${r.scope === "group" ? "the group" : "your"} budget of ${formatMinor(r.budgetMinor, view.group.baseCurrency)}${th >= 100 ? `: ${r.pct}% used` : " used"}` }));
      seen[r.id] = r.pct;
    });
    kv.set(key, seen);
  }, [view, meId]); // eslint-disable-line react-hooks/exhaustive-deps
}
