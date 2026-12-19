import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Modal from "../../components/Modal";
import { CURRENCIES } from "../../utils";
import { computeExpense, CATEGORIES } from "../engine.js";
import { fromMinor, formatMinor, toMinor } from "../money.js";
import { newId } from "../sync.js";

const SPLITS = [["equal", "Equal"], ["exact", "Exact"], ["percentage", "Percent"], ["shares", "Shares"], ["itemized", "Itemized"]];
const pad = (n) => String(n).padStart(2, "0");
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

async function fetchRate(from, to) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`https://api.frankfurter.app/latest?from=${from}&to=${to}`, { signal: ctl.signal });
    const j = await r.json(); const v = j?.rates?.[to];
    if (!v) throw new Error("no rate");
    return String(v);
  } finally { clearTimeout(tm); }
}

function initial(e, view, meId) {
  const ids = Object.keys(view.members);
  const base = { title: "", category: "Food", notes: "", when: toLocalInput(new Date().toISOString()), currency: view.group.baseCurrency, amount: "", fx: "", paid: { [meId]: "" }, splitType: "equal", pick: Object.fromEntries(ids.map((i) => [i, true])), vals: {}, items: [{ id: newId(), name: "", amount: "", ids: Object.fromEntries(ids.map((i) => [i, true])) }], tax: "", tip: "", rec: { on: false, freq: "monthly", interval: 1, end: "" } };
  if (!e) return base;
  const cur = e.currency, s = e.split || {};
  const vals = {};
  (s.entries || []).forEach((x) => { vals[x.memberId] = e.splitType === "exact" ? fromMinor(x.amountMinor, cur) : e.splitType === "percentage" ? String(x.bp / 100) : String(x.shares); });
  return {
    ...base, title: e.title, category: e.category || "Other", notes: e.notes || "", when: toLocalInput(e.spentAt), currency: cur, amount: e.splitType === "itemized" ? "" : fromMinor(e.amountMinor, cur),
    fx: cur === view.group.baseCurrency ? "" : e.fxRate, paid: Object.fromEntries(e.payers.map((p) => [p.memberId, fromMinor(p.amountMinor, cur)])), splitType: e.splitType,
    pick: e.splitType === "equal" ? Object.fromEntries(ids.map((i) => [i, (s.members || []).includes(i)])) : base.pick, vals,
    items: (s.items || []).length ? s.items.map((it) => ({ id: it.id || newId(), name: it.name, amount: fromMinor(it.amountMinor, cur), ids: Object.fromEntries(ids.map((i) => [i, (it.memberIds || []).includes(i)])) })) : base.items,
    tax: s.taxMinor ? fromMinor(s.taxMinor, cur) : "", tip: s.tipMinor ? fromMinor(s.tipMinor, cur) : "",
  };
}

export default function ExpenseForm({ view, session, expense, onClose, fmt }) {
  const meId = session.me.memberId, baseCur = view.group.baseCurrency;
  const members = Object.values(view.members);
  const [f, setF] = useState(() => initial(expense, view, meId));
  const [fxMsg, setFxMsg] = useState("");
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const foreign = f.currency !== baseCur;

  // let the others see that this expense is being worked on
  useEffect(() => { session.setEditing(expense?.id || "new", expense?.title || "a new expense"); return () => session.setEditing(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (foreign && !f.fx && !expense) getRate(); }, [f.currency]); // eslint-disable-line react-hooks/exhaustive-deps
  async function getRate() { setFxMsg("Getting today's rate…"); try { set({ fx: await fetchRate(f.currency, baseCur) }); setFxMsg("Rate locked for this expense."); } catch { setFxMsg("Could not fetch a rate. Type it in."); } }

  const built = useMemo(() => {
    try {
      const cur = f.currency, paidIds = Object.keys(f.paid);
      const split = {};
      let amountMinor = 0;
      if (f.splitType === "itemized") {
        const items = f.items.filter((i) => i.name.trim() || i.amount).map((i) => {
          const a = toMinor(i.amount, cur); if (a == null || a <= 0) throw new Error(`Enter an amount for "${i.name || "item"}"`);
          return { id: i.id, name: i.name.trim() || "Item", amountMinor: a, memberIds: Object.keys(i.ids).filter((k) => i.ids[k]) };
        });
        const tax = f.tax ? toMinor(f.tax, cur) : 0, tip = f.tip ? toMinor(f.tip, cur) : 0;
        if (tax == null || tip == null) throw new Error("Tax and tip must be numbers");
        Object.assign(split, { items, taxMinor: tax, tipMinor: tip });
        amountMinor = items.reduce((s, i) => s + i.amountMinor, 0) + tax + tip;
      } else {
        amountMinor = toMinor(f.amount, cur);
        if (amountMinor == null || amountMinor <= 0) throw new Error("Enter the amount");
        const ids = members.map((m) => m.id);
        if (f.splitType === "equal") split.members = ids.filter((i) => f.pick[i]);
        else {
          split.entries = ids.filter((i) => f.vals[i] !== undefined && f.vals[i] !== "").map((i) => {
            const raw = f.vals[i];
            if (f.splitType === "exact") { const a = toMinor(raw, cur); if (a == null) throw new Error("Exact amounts must be numbers"); return { memberId: i, amountMinor: a }; }
            if (f.splitType === "percentage") { const p = Number(raw); if (!(p >= 0)) throw new Error("Percentages must be numbers"); return { memberId: i, bp: Math.round(p * 100) }; }
            const sh = Number(raw); if (!Number.isInteger(sh)) throw new Error("Shares must be whole numbers"); return { memberId: i, shares: sh };
          }).filter((x) => (x.amountMinor ?? x.bp ?? x.shares) > 0);
        }
      }
      if (!paidIds.length) throw new Error("Say who paid");
      const payers = paidIds.length === 1 ? [{ memberId: paidIds[0], amountMinor }] : paidIds.map((id) => { const a = toMinor(f.paid[id] || "0", cur); if (a == null) throw new Error("Paid amounts must be numbers"); return { memberId: id, amountMinor: a }; });
      const input = { id: expense?.id || "tmp", title: f.title.trim(), category: f.category, notes: f.notes.trim(), spentAt: new Date(f.when).toISOString(), currency: cur, amountMinor, fxRate: foreign ? f.fx.trim() : null, payers, splitType: f.splitType, split };
      if (!input.title) throw new Error("Give the expense a name");
      if (Number.isNaN(new Date(f.when).getTime())) throw new Error("Pick a date and time");
      return { input, expense: computeExpense(input, { baseCurrency: baseCur }) };
    } catch (e) { return { error: e.message }; }
  }, [f, view.members]); // eslint-disable-line react-hooks/exhaustive-deps

  const paidCount = Object.keys(f.paid).length;
  const paidSum = built.input ? Object.keys(f.paid).reduce((s, id) => s + (toMinor(f.paid[id] || "0", f.currency) || 0), 0) : 0;
  const togglePaid = (id) => { const p = { ...f.paid }; if (id in p) delete p[id]; else p[id] = ""; set({ paid: p }); };

  const save = (ev) => {
    ev.preventDefault();
    if (built.error) return;
    const e = { ...built.expense, id: expense?.id || newId(), createdBy: expense?.createdBy || meId, createdAt: expense?.createdAt || new Date().toISOString() };
    if (f.rec.on && !expense) {
      const { id, createdAt, createdBy, shares, payersBase, baseAmountMinor, spentAt, ...tpl } = built.input;
      session.dispatch("recurring.upsert", { rule: { id: newId(), freq: f.rec.freq, interval: Math.max(1, Number(f.rec.interval) || 1), startAt: built.input.spentAt, endAt: f.rec.end ? new Date(`${f.rec.end}T23:59:59`).toISOString() : null, active: true, template: tpl } });
    } else session.dispatch("expense.upsert", { expense: e });
    onClose();
  };

  const cs = (CURRENCIES.find((c) => c[0] === f.currency) || [])[1] || f.currency;
  return (
    <Modal title={expense ? "Edit expense" : "Add expense"} onClose={onClose} wide>
      <form onSubmit={save} className="grid gap-3">
        <label className="lbl">What was it for<input value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} placeholder="Cab fare" autoFocus /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="lbl">Category<select value={f.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="lbl">When<input type="datetime-local" value={f.when} onChange={(e) => set({ when: e.target.value })} /></label>
        </div>
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <label className="lbl">Currency<select value={f.currency} onChange={(e) => set({ currency: e.target.value, fx: "" })}>{[...new Set([baseCur, ...CURRENCIES.map((c) => c[0])])].map((c) => <option key={c}>{c}</option>)}</select></label>
          {f.splitType === "itemized"
            ? <div className="lbl">Total (from items)<div className="rounded-xl border border-line bg-panel2 px-3 py-2 text-sm font-bold">{built.expense ? formatMinor(built.expense.amountMinor, f.currency) : "—"}</div></div>
            : <label className="lbl">Amount ({cs})<input inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" /></label>}
        </div>
        {foreign && (
          <div className="rounded-xl border border-line p-3 text-sm">
            <label className="lbl">1 {f.currency} = ({baseCur})<input inputMode="decimal" value={f.fx} onChange={(e) => set({ fx: e.target.value })} placeholder="e.g. 83.21" /></label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-dim"><button type="button" className="ghost !py-1" onClick={getRate}>Get today's rate</button><span>{fxMsg || "The rate you save is locked to this expense, so later rate changes never alter it."}</span></div>
            {built.expense && <div className="mt-1 text-xs">Counts as <b>{formatMinor(built.expense.baseAmountMinor, baseCur)}</b> in the group.</div>}
          </div>
        )}

        <fieldset className="rounded-xl border border-line p-3">
          <legend className="px-1 text-xs font-semibold text-dim">Paid by (tick more than one if the bill was shared)</legend>
          <div className="grid gap-1.5">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={m.id in f.paid} onChange={() => togglePaid(m.id)} /><span className="truncate">{m.name}{m.id === meId ? " (you)" : ""}</span></label>
                {m.id in f.paid && paidCount > 1 && <input aria-label={`${m.name} paid`} inputMode="decimal" className="!w-28" value={f.paid[m.id]} onChange={(e) => set({ paid: { ...f.paid, [m.id]: e.target.value } })} placeholder="0.00" />}
              </div>
            ))}
          </div>
          {paidCount > 1 && built.input && <p className="mt-1.5 text-xs text-dim">Entered {formatMinor(paidSum, f.currency)} of {formatMinor(built.input.amountMinor || 0, f.currency)}</p>}
        </fieldset>

        <div>
          <div className="mb-1.5 text-xs font-semibold text-dim">Split</div>
          <div role="tablist" className="mb-2 flex flex-wrap gap-1 rounded-xl border border-line bg-panel2 p-1">
            {SPLITS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={f.splitType === k} onClick={() => set({ splitType: k })} className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-semibold ${f.splitType === k ? "bg-accent text-app" : "text-dim"}`}>{l}</button>)}
          </div>
          {f.splitType === "equal" && <div className="grid gap-1.5">{members.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.pick[m.id]} onChange={() => set({ pick: { ...f.pick, [m.id]: !f.pick[m.id] } })} />{m.name}</label>)}</div>}
          {["exact", "percentage", "shares"].includes(f.splitType) && (
            <div className="grid gap-1.5">
              {members.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{m.name}</span><input inputMode="decimal" className="!w-28" aria-label={`${m.name} ${f.splitType}`} value={f.vals[m.id] ?? ""} onChange={(e) => set({ vals: { ...f.vals, [m.id]: e.target.value } })} placeholder={f.splitType === "exact" ? "0.00" : f.splitType === "percentage" ? "%" : "shares"} /></label>)}
              <p className="text-xs text-dim">{f.splitType === "percentage" ? "Percentages must add up to 100." : f.splitType === "exact" ? "Amounts must add up to the total." : "A person with 2 shares pays double a person with 1."}</p>
            </div>
          )}
          {f.splitType === "itemized" && (
            <div className="grid gap-2">
              {f.items.map((it, k) => (
                <div key={it.id} className="rounded-xl border border-line p-2">
                  <div className="flex gap-2"><input aria-label="Item name" placeholder="Item" value={it.name} onChange={(e) => set({ items: f.items.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} /><input aria-label="Item price" inputMode="decimal" className="!w-28" placeholder="0.00" value={it.amount} onChange={(e) => set({ items: f.items.map((x, j) => (j === k ? { ...x, amount: e.target.value } : x)) })} />
                    {f.items.length > 1 && <button type="button" className="rounded-lg p-1.5 text-dim hover:bg-panel2" aria-label="Remove item" onClick={() => set({ items: f.items.filter((_, j) => j !== k) })}><Trash2 size={16} /></button>}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{members.map((m) => <button type="button" key={m.id} aria-pressed={!!it.ids[m.id]} onClick={() => set({ items: f.items.map((x, j) => (j === k ? { ...x, ids: { ...x.ids, [m.id]: !x.ids[m.id] } } : x)) })} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${it.ids[m.id] ? "border-accent bg-accent/15 text-accent" : "border-line text-dim"}`}>{m.name}</button>)}</div>
                </div>
              ))}
              <button type="button" className="ghost justify-self-start" onClick={() => set({ items: [...f.items, { id: newId(), name: "", amount: "", ids: Object.fromEntries(members.map((m) => [m.id, true])) }] })}><Plus size={14} /> Add item</button>
              <div className="grid grid-cols-2 gap-2"><label className="lbl">Tax<input inputMode="decimal" value={f.tax} onChange={(e) => set({ tax: e.target.value })} placeholder="0.00" /></label><label className="lbl">Tip<input inputMode="decimal" value={f.tip} onChange={(e) => set({ tip: e.target.value })} placeholder="0.00" /></label></div>
              <p className="text-xs text-dim">Tax and tip are shared in proportion to what each person ordered.</p>
            </div>
          )}
        </div>

        {built.expense && (
          <div className="rounded-xl bg-panel2 p-3 text-sm" aria-live="polite">
            <div className="mb-1 text-xs font-semibold text-dim">Each person's share{foreign ? ` (in ${baseCur})` : ""}</div>
            <div className="grid gap-0.5">{built.expense.shares.map((s) => <div key={s.memberId} className="flex justify-between"><span>{view.members[s.memberId]?.name}</span><b>{formatMinor(s.amountMinor, baseCur)}</b></div>)}</div>
          </div>
        )}
        <label className="lbl">Notes (optional)<input value={f.notes} maxLength={200} onChange={(e) => set({ notes: e.target.value })} /></label>
        {!expense && (
          <div className="rounded-xl border border-line p-3 text-sm">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={f.rec.on} onChange={(e) => set({ rec: { ...f.rec, on: e.target.checked } })} />Repeat this expense (rent, Wi-Fi, bills)</label>
            {f.rec.on && <div className="mt-2 grid grid-cols-3 gap-2"><label className="lbl">Every<input type="number" min="1" value={f.rec.interval} onChange={(e) => set({ rec: { ...f.rec, interval: e.target.value } })} /></label><label className="lbl">Unit<select value={f.rec.freq} onChange={(e) => set({ rec: { ...f.rec, freq: e.target.value } })}><option value="daily">day(s)</option><option value="weekly">week(s)</option><option value="monthly">month(s)</option></select></label><label className="lbl">Until<input type="date" value={f.rec.end} onChange={(e) => set({ rec: { ...f.rec, end: e.target.value } })} /></label><p className="col-span-3 text-xs text-dim">Bills are added to the ledger automatically from the date above.</p></div>}
          </div>
        )}
        {built.error && <p role="alert" className="text-sm text-danger">{built.error}</p>}
        <div className="flex gap-2"><button className="btn flex-1" disabled={!!built.error}>{expense ? "Save changes" : f.rec.on ? "Start repeating" : "Add expense"}</button><button type="button" className="ghost" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
