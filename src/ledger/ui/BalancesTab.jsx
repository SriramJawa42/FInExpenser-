import { useMemo } from "react";
import { Bell, CheckCircle2, CreditCard, HandCoins, TriangleAlert } from "lucide-react";
import { useToast } from "../../components/Toast";
import { computeBalances, simplifySettlements, upiLink } from "../engine.js";
import { fromMinor } from "../money.js";
import { newId } from "../sync.js";

export function useBalances(view) {
  return useMemo(() => {
    const ids = Object.values(view.members).sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : 1)).map((m) => m.id);
    const b = computeBalances(ids, Object.values(view.expenses), Object.values(view.settlements));
    const plan = simplifySettlements(Object.fromEntries(b.rows.map((r) => [r.memberId, r.remaining])));
    return { ...b, plan };
  }, [view.members, view.expenses, view.settlements]);
}

export default function BalancesTab({ view, session, bal, money }) {
  const toast = useToast();
  const meId = session.me.memberId, base = view.group.baseCurrency, nm = (id) => view.members[id]?.name || "?";
  const locked = view.group.locked || view.group.archived;
  const sign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + money(Math.abs(v));
  const tone = (v) => (v > 0 ? "text-ok" : v < 0 ? "text-danger" : "text-dim");
  const tot = bal.rows.reduce((t, r) => ({ spend: t.spend + r.spend, split: t.split + r.split, net: t.net + r.net, rem: t.rem + r.remaining, set: t.set + r.settledOut }), { spend: 0, split: 0, net: 0, rem: 0, set: 0 });
  const record = (p) => { session.dispatch("settlement.add", { settlement: { id: newId(), fromMemberId: p.from, toMemberId: p.to, amountMinor: p.amountMinor, note: "Settle up", settledAt: new Date().toISOString() } }); toast({ text: `Recorded: ${nm(p.from)} paid ${nm(p.to)} ${money(p.amountMinor)}` }); };
  const nudge = (p) => { session.dispatch("nudge", { toMemberId: p.from, amountMinor: p.amountMinor }); toast({ text: `Reminder sent to ${nm(p.from)}` }); };

  return (
    <div>
      <div className="card !p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Spend, split and balance per member</caption>
          <thead><tr className="border-b border-line text-left text-dim"><th scope="col" className="p-3">Member</th><th scope="col" className="p-3 text-right">Individual spend</th><th scope="col" className="p-3 text-right">Split amount</th><th scope="col" className="p-3 text-right">Net balance<span className="block font-normal normal-case tracking-normal">spend − split</span></th></tr></thead>
          <tbody>
            {bal.rows.map((r) => (
              <tr key={r.memberId} className="border-b border-line/60 last:border-0">
                <th scope="row" className="p-3 text-left font-semibold">{nm(r.memberId)}{r.memberId === meId && <span className="ml-1 text-xs font-normal text-dim">(you)</span>}{view.members[r.memberId]?.isGuest && <span className="ml-1 rounded bg-panel2 px-1.5 text-[10px] font-semibold text-dim">GUEST</span>}</th>
                <td className="p-3 text-right tabular-nums">{money(r.spend)}</td><td className="p-3 text-right tabular-nums">{money(r.split)}</td>
                <td className={`p-3 text-right font-bold tabular-nums ${tone(r.net)}`}>{sign(r.net)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-line font-bold"><th scope="row" className="p-3 text-left">Total</th><td className="p-3 text-right tabular-nums">{money(tot.spend)}</td><td className="p-3 text-right tabular-nums">{money(tot.split)}</td><td className="p-3 text-right tabular-nums">{money(tot.net)}</td></tr></tfoot>
        </table>
      </div>
      <p className={`mb-4 flex items-center gap-1.5 text-xs ${bal.check.ok ? "text-ok" : "text-danger"}`} role="status">
        {bal.check.ok ? <><CheckCircle2 size={14} /> Checks out: total spend equals total split, and balances add up to zero.</> : <><TriangleAlert size={14} /> Totals do not match. Please report this.</>}
      </p>
      <p className="mb-4 text-xs text-dim">+ means the group owes that person. − means that person owes the group. Payments already recorded: {money(tot.set)}.</p>

      <h3 className="mb-2 font-bold">Settle up</h3>
      {bal.plan.length === 0 ? <p className="card text-sm text-dim">Everyone is settled. Nothing to pay.</p> : (
        <>
          <p className="mb-2 text-sm text-dim">The fewest payments that clear every balance: {bal.plan.length} {bal.plan.length === 1 ? "payment" : "payments"}.</p>
          <ul className="grid gap-2">
            {bal.plan.map((p, i) => {
              const payee = view.members[p.to], iPay = p.from === meId, iGet = p.to === meId;
              const link = iPay ? upiLink({ vpa: payee?.upiId, name: payee?.name, amountMinor: p.amountMinor, note: `${view.group.name} settle up`, currency: base }) : null;
              return (
                <li key={i} className="rounded-2xl border border-line bg-panel p-3">
                  <div className="flex items-center justify-between gap-3"><div><b>{nm(p.from)}</b> pays <b>{nm(p.to)}</b></div><div className="text-lg font-extrabold">{money(p.amountMinor)}</div></div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {iPay && (link ? <a className="btn inline-flex items-center gap-1.5 !py-1.5" href={link}><CreditCard size={15} /> Pay {money(p.amountMinor)} with UPI</a> : <span className="rounded-xl border border-dashed border-line px-3 py-1.5 text-xs text-dim">{base !== "INR" ? "UPI works for INR groups" : `Ask ${nm(p.to)} to add their UPI ID in People`}</span>)}
                    <button className="ghost !py-1.5" disabled={locked || (!iPay && !iGet && view.members[meId]?.role !== "admin")} onClick={() => record(p)}><HandCoins size={15} /> Mark as paid</button>
                    {(iGet || view.members[meId]?.role === "admin") && <button className="ghost !py-1.5" onClick={() => nudge(p)}><Bell size={15} /> Nudge {nm(p.from)}</button>}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-dim">After paying with UPI, tap “Mark as paid” so everyone's balance updates. The app cannot see your bank.</p>
        </>
      )}
    </div>
  );
}
