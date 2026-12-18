import { useState } from "react";
import { ArrowRightLeft, Banknote, CreditCard, Landmark, PiggyBank, Plus, TrendingUp, Trash2, Wallet } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useToast } from "../components/Toast";
import { accountOf, balances } from "../accounts";
import { symbolOf, today, uid } from "../utils";

const TYPES = [["cash", "Cash", Banknote], ["bank", "Bank account", Landmark], ["card", "Credit or debit card", CreditCard], ["wallet", "UPI / Wallet", Wallet], ["savings", "Savings", PiggyBank], ["investment", "Investment", TrendingUp]];
const iconOf = (t) => (TYPES.find((x) => x[0] === t) || TYPES[0])[2];
const blank = { id: null, name: "", type: "bank", opening: "" };

export default function Accounts() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [err, setErr] = useState("");
  const [tr, setTr] = useState({ from: "", to: "", amount: "", date: today(), note: "" });
  const [terr, setTerr] = useState("");
  const { bal, flow, total } = balances(data);
  const active = data.accounts.filter((a) => !a.archived), archived = data.accounts.filter((a) => a.archived);
  const used = (a) => data.tx.some((x) => accountOf(x, data.accounts) === a.id) || data.transfers.some((t) => t.from === a.id || t.to === a.id);
  const name = (id) => data.accounts.find((a) => a.id === id)?.name || "Account";

  const save = (e) => {
    e.preventDefault();
    const n = form.name.trim();
    if (!n) return setErr("Enter a name.");
    if (data.accounts.some((a) => a.name.toLowerCase() === n.toLowerCase() && a.id !== form.id)) return setErr("An account with that name already exists.");
    const acc = { id: form.id || `acc_${uid()}`, name: n, type: form.type, opening: Number(form.opening) || 0 };
    update((d) => ({ ...d, accounts: form.id ? d.accounts.map((a) => (a.id === form.id ? { ...a, ...acc } : a)) : [...d.accounts, acc] }));
    log(form.id ? "account.edit" : "account.add", n); setForm(null); setErr("");
  };
  const archive = (a) => update((d) => ({ ...d, accounts: d.accounts.map((x) => (x.id === a.id ? { ...x, archived: !x.archived } : x)) }));
  const del = (a) => { update((d) => ({ ...d, accounts: d.accounts.filter((x) => x.id !== a.id) })); log("account.delete", a.name); };
  const transfer = (e) => {
    e.preventDefault();
    const amount = parseFloat(tr.amount);
    if (!tr.from || !tr.to || tr.from === tr.to) return setTerr("Choose two different accounts.");
    if (!(amount > 0)) return setTerr("Enter an amount greater than zero.");
    update((d) => ({ ...d, transfers: [...d.transfers, { id: uid(), from: tr.from, to: tr.to, amount, date: tr.date, note: tr.note.trim() }] }));
    log("account.transfer", `${name(tr.from)} to ${name(tr.to)} ${fmt(amount)}`);
    toast({ text: `Moved ${fmt(amount)} from ${name(tr.from)} to ${name(tr.to)}` }); setTr({ ...tr, amount: "", note: "" }); setTerr("");
  };
  const month = today().slice(0, 7);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div><div className="eyebrow">Accounts</div><h2 className="text-2xl font-extrabold">All accounts</h2><div className={`text-3xl font-extrabold ${total < 0 ? "text-danger" : ""}`}>{fmt(total)}</div></div>
        <button className="btn inline-flex items-center gap-1.5" onClick={() => { setForm(blank); setErr(""); }}><Plus size={16} /> Add account</button>
      </div>

      {form && (
        <form onSubmit={save} className="card grid gap-3 sm:grid-cols-3">
          <label className="lbl">Name<input autoFocus required maxLength={30} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="lbl">Type<select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="lbl">Opening balance ({symbolOf(data.currency)})<input type="number" inputMode="decimal" step="0.01" value={form.opening} onChange={(e) => setForm({ ...form, opening: e.target.value })} /></label>
          {err && <p role="alert" className="text-sm text-danger sm:col-span-3">{err}</p>}
          <div className="flex gap-2 sm:col-span-3"><button className="btn">{form.id ? "Save account" : "Add account"}</button><button type="button" className="ghost" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {active.map((a) => { const Icon = iconOf(a.type); return (
          <section key={a.id} className="card !mb-0">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/15 text-accent"><Icon size={20} /></span>
              <div className="min-w-0 flex-1"><div className="font-bold">{a.name}</div><div className="text-xs text-dim">This month: <span className="text-ok">+{fmt(flow[a.id].inc)}</span> · <span className="text-danger">-{fmt(flow[a.id].exp)}</span></div></div>
              <div className={`text-lg font-extrabold ${bal[a.id] < 0 ? "text-danger" : ""}`}>{fmt(bal[a.id])}</div>
            </div>
            <div className="mt-3 flex gap-2 text-sm">
              <button className="ghost" onClick={() => { setForm({ id: a.id, name: a.name, type: a.type, opening: String(a.opening || 0) }); setErr(""); }}>Edit</button>
              {used(a) ? <button className="ghost" onClick={() => archive(a)}>Archive</button> : <button className="ghost text-danger" aria-label={`Delete ${a.name}`} onClick={() => del(a)}><Trash2 size={13} /> Delete</button>}
            </div>
          </section>
        ); })}
      </div>
      <p className="mt-2 text-xs text-dim">Balances = opening balance + income − expenses ± transfers. Older entries without an account use the account that matches their payment method.</p>

      <form onSubmit={transfer} className="card mt-4 grid gap-3 sm:grid-cols-4">
        <h3 className="flex items-center gap-2 font-bold sm:col-span-4"><ArrowRightLeft size={16} className="text-accent" /> Transfer between accounts</h3>
        <label className="lbl">From<select value={tr.from} onChange={(e) => setTr({ ...tr, from: e.target.value })}><option value="">Select…</option>{active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="lbl">To<select value={tr.to} onChange={(e) => setTr({ ...tr, to: e.target.value })}><option value="">Select…</option>{active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="lbl">Amount<input type="number" inputMode="decimal" min="0.01" step="0.01" value={tr.amount} onChange={(e) => setTr({ ...tr, amount: e.target.value })} /></label>
        <label className="lbl">Date<input type="date" value={tr.date} onChange={(e) => setTr({ ...tr, date: e.target.value })} /></label>
        <label className="lbl sm:col-span-3">Note<input maxLength={60} value={tr.note} onChange={(e) => setTr({ ...tr, note: e.target.value })} /></label>
        <div className="flex items-end"><button className="btn w-full">Transfer</button></div>
        {terr && <p role="alert" className="text-sm text-danger sm:col-span-4">{terr}</p>}
        <p className="text-xs text-dim sm:col-span-4">Transfers move money between your accounts. They are not counted as income or spending.</p>
      </form>

      {data.transfers.length > 0 && (
        <section className="card">
          <h3 className="mb-2 font-bold">Recent transfers</h3>
          {[...data.transfers].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((t) => (
            <div key={t.id} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
              <span>{t.date} · {name(t.from)} → {name(t.to)}{t.note ? ` · ${t.note}` : ""}</span>
              <span className="flex items-center gap-1 font-bold">{fmt(t.amount)}<button className="rounded-lg p-1.5 text-dim hover:text-danger" aria-label="Delete transfer" onClick={() => update((d) => ({ ...d, transfers: d.transfers.filter((x) => x.id !== t.id) }))}><Trash2 size={14} /></button></span>
            </div>
          ))}
        </section>
      )}
      {archived.length > 0 && <section className="card"><h3 className="mb-2 font-bold">Archived</h3>{archived.map((a) => <div key={a.id} className="flex items-center justify-between py-1.5 text-sm"><span>{a.name} <span className="text-dim">({fmt(bal[a.id])})</span></span><button className="ghost" onClick={() => archive(a)}>Restore</button></div>)}</section>}
      <span className="hidden">{month}</span>
    </>
  );
}
