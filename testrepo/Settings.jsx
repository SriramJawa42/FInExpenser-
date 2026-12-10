import { useRef, useState } from "react";
import { Database, GitMerge, Pencil, Plus, Repeat, Settings as Cog, Sparkles, Tag, Trash2, Upload, Download, Activity, Users as UsersIcon } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { KIND_LABEL, useOptions } from "../options";
import { CURRENCIES, addDays, addMonths, applyRecurring, importCSV, symbolOf, today, uid } from "../utils";
import { downloadFile } from "../reports";
import Profile from "./Profile";
import Users from "./Users";
import Audit from "./Audit";

/* ---------- demo data ---------- */
function demoTx() {
  const spend = [["Food", 120, 480], ["Grocery", 300, 1800], ["Fuel", 400, 1800], ["Utilities", 300, 2200], ["Shopping", 500, 3500], ["Entertainment", 200, 1200], ["Travel", 300, 2500], ["Medical", 100, 1200], ["Subscription", 149, 699]];
  const methods = ["UPI", "Card", "Cash", "Bank"];
  const out = [];
  for (let i = 0; i < 90; i++) {
    if (Math.random() < 0.65) {
      const [c, lo, hi] = spend[Math.floor(Math.random() * spend.length)];
      out.push({ id: uid(), demo: true, type: "expense", category: c, amount: Math.round(lo + Math.random() * (hi - lo)), method: methods[Math.floor(Math.random() * 4)], date: addDays(today(), -i), note: "Sample" });
    }
  }
  for (let m = 0; m < 3; m++) {
    const d = addMonths(`${today().slice(0, 7)}-01`, -m);
    if (d <= today()) {
      out.push({ id: uid(), demo: true, type: "income", category: "Salary", amount: 60000, method: "Bank", date: d, note: "Sample salary" });
      out.push({ id: uid(), demo: true, type: "expense", category: "Rent", amount: 12000, method: "UPI", date: d, note: "Sample rent" });
    }
  }
  return out;
}
const demoTasks = () => [
  { id: uid(), demo: true, list: "To-Do", text: "Review monthly budget", due: today(), done: false },
  { id: uid(), demo: true, list: "Grocery", text: "Milk, eggs, vegetables", due: "", done: false },
  { id: uid(), demo: true, list: "Financial", text: "Pay credit card bill", due: addDays(today(), -1), done: false },
];
const demoGroup = () => ({
  id: uid(), demo: true, name: "Goa Trip", members: ["You", "Asha", "Ravi"],
  items: [
    { id: uid(), kind: "expense", desc: "Hotel", amount: 9000, paidBy: "You", split: ["You", "Asha", "Ravi"], date: today() },
    { id: uid(), kind: "expense", desc: "Dinner", amount: 2400, paidBy: "Asha", split: ["You", "Asha", "Ravi"], date: today() },
  ],
});

/* ---------- General ---------- */
function General() {
  const { user, logout, log, updateProfile } = useAuth();
  const { data, update, fmt } = useData();
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef();
  const say = (text, ok = true) => setMsg({ ok, text });
  const hasDemo = data.tx.some((x) => x.demo) || data.tasks.some((x) => x.demo) || data.groups.some((x) => x.demo);

  const saveName = () => { if (name.trim() && name.trim() !== user.name) updateProfile({ name, email: user.email }); else setName(user.name); };
  const loadDemo = () => { update((d) => ({ ...d, tx: [...d.tx, ...demoTx()], tasks: [...d.tasks, ...demoTasks()], groups: [...d.groups, demoGroup()] })); log("demo.load", "Sample data loaded"); say("Sample data added."); };
  const removeDemo = () => { update((d) => ({ ...d, tx: d.tx.filter((x) => !x.demo), tasks: d.tasks.filter((x) => !x.demo), groups: d.groups.filter((x) => !x.demo) })); log("demo.remove", "Sample data removed"); say("Sample data removed. Your own entries are untouched."); };

  const backup = () => {
    downloadFile(`finexpenser-backup-${today()}.json`, JSON.stringify({ app: "finexpenser", version: 3, exportedAt: new Date().toISOString(), data }, null, 2), "application/json");
    log("data.backup", "JSON backup downloaded");
  };
  const importFile = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const text = await file.text(); e.target.value = "";
    if (file.name.toLowerCase().endsWith(".csv")) {
      const { items, skipped } = importCSV(text);
      update((d) => ({ ...d, tx: [...d.tx, ...items] }));
      log("tx.import", `${items.length} transactions imported from CSV`);
      return say(`${items.length} imported${skipped ? `, ${skipped} skipped (check date, type and amount)` : ""}.`);
    }
    try {
      const j = JSON.parse(text); const src = j.data || j;
      if (!Array.isArray(src.tx)) throw new Error("shape");
      let added = 0;
      update((d) => {
        const have = new Set(d.tx.map((x) => x.id));
        const tx = src.tx.filter((x) => x && x.id && !have.has(x.id) && ["income", "expense"].includes(x.type) && x.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date || ""));
        added = tx.length;
        const merge = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...(Array.isArray(b) ? b.filter((x) => x && x.id && !ids.has(x.id)) : [])]; };
        return { ...d, tx: [...d.tx, ...tx], rec: merge(d.rec, src.rec), tasks: merge(d.tasks, src.tasks), groups: merge(d.groups, src.groups), budget: Number(src.budget) >= 0 && src.budget !== undefined ? Number(src.budget) : d.budget, currency: src.currency || d.currency };
      });
      log("data.restore", `${added} transactions restored from JSON`);
      say(`Backup restored: ${added} new transactions added.`);
    } catch { say("That file isn't a valid FinExpenser backup.", false); }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <section className="card !p-6">
        <div className="eyebrow">Settings</div>
        <h2 className="mb-1 text-2xl font-extrabold">App Preferences & Data</h2>
        <p className="mb-4 text-sm text-dim">{user.email || user.username}</p>
        <div className="grid gap-4">
          <label className="lbl font-semibold">Display name<input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} className="!rounded-2xl !py-3" /></label>
          <label className="lbl font-semibold">MONTHLY BUDGET
            <span className="relative block"><span className="absolute left-3 top-3 text-dim">{symbolOf(data.currency)}</span>
              <input type="number" min="0" step="500" className="!rounded-2xl !py-3 !pl-8 font-bold" value={data.budget} onChange={(e) => update((d) => ({ ...d, budget: Math.max(0, Number(e.target.value) || 0) }))} /></span>
          </label>
          <label className="lbl font-semibold">Currency
            <select className="!rounded-2xl !py-3" value={data.currency} onChange={(e) => { update((d) => ({ ...d, currency: e.target.value })); log("currency.update", e.target.value); }}>
              {CURRENCIES.map(([c, s, n]) => <option key={c} value={c}>{c} ({s} – {n})</option>)}
            </select>
          </label>
        </div>

        <div className="mt-5 rounded-2xl border border-line bg-panel2/40 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent"><Sparkles size={18} /></span><div><div className="font-bold">Sample / Demo Data</div><div className="text-sm text-dim">Explore charts, insights, tasks & split groups</div></div></div>
            <span className="rounded-full bg-panel2 px-2.5 py-1 text-xs font-semibold">{hasDemo ? "Demo Data Loaded" : "No Demo Data"}</span>
          </div>
          <p className="my-3 text-sm text-dim">Backfill sample data across Dashboard, Insights, Tasks and Split Groups. You can remove sample data at any time with one click <b className="text-main">without affecting any data you entered manually</b>.</p>
          {hasDemo ? <button className="ghost" onClick={removeDemo}><Trash2 size={14} /> Remove Demo Data</button> : <button className="btn inline-flex items-center gap-1.5" onClick={loadDemo}><Sparkles size={14} /> Load Demo Data</button>}
        </div>

        <div className="mt-4 rounded-2xl border border-line p-4">
          <div className="flex gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-panel2"><Database size={18} /></span><div><div className="font-bold">Account Backup & Restore</div><div className="text-sm text-dim">Full database export or import</div></div></div>
          <p className="my-3 text-sm text-dim">Download a full JSON snapshot of your transactions, budget, recurring rules, tasks and groups, or import records from a backup file.</p>
          <div className="flex flex-wrap gap-2">
            <button className="ghost" onClick={backup}><Download size={14} /> Backup JSON</button>
            <button className="ghost" onClick={() => fileRef.current.click()}><Upload size={14} /> Import File (JSON / CSV)</button>
            <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" className="hidden" onChange={importFile} aria-label="Import file" />
          </div>
          <a href="#insights" className="mt-3 flex items-center justify-between rounded-xl bg-panel2/60 px-3 py-2 text-sm text-dim">Looking for monthly or annual PDF statements or CSV exports? <b className="text-accent">Go to Insights →</b></a>
        </div>
        {msg && <p role="status" className={`mt-3 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}

        <details className="mt-4 rounded-2xl border border-line p-4" open={user.mustChange}>
          <summary className="cursor-pointer font-bold">Account & security</summary>
          {user.mustChange && <p role="alert" className="my-3 rounded-xl bg-warn/10 p-3 text-sm text-warn">You must choose a new password before you can use the app.</p>}
          <div className="mt-3"><Profile /></div>
        </details>
        <button className="ghost mt-4 w-full justify-center !rounded-2xl !py-3 font-semibold" onClick={() => logout()}>Sign Out</button>
      </section>
    </div>
  );
}

/* ---------- Recurring ---------- */
function Recurring() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const blank = { id: null, type: "expense", amount: "", category: "", method: "", day: 1, start: today().slice(0, 7), note: "", active: true };
  const [f, setF] = useState(null);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const cats = f ? (f.type === "income" ? opts.income : opts.expense) : [];
  const inc = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);

  const save = (e) => {
    e.preventDefault();
    const amount = parseFloat(f.amount), day = Math.min(31, Math.max(1, parseInt(f.day, 10) || 1));
    if (!(amount > 0)) return setErr("Enter an amount greater than zero.");
    if (!f.category || !f.method) return setErr("Choose a category and payment method.");
    const rule = { ...f, amount, day, note: f.note.trim() };
    update((d) => applyRecurring({ ...d, rec: f.id ? d.rec.map((r) => (r.id === f.id ? rule : r)) : [...d.rec, { ...rule, id: uid() }] }));
    log(f.id ? "recurring.edit" : "recurring.add", `${rule.type} ${rule.category} ${fmt(amount)} on day ${day}`);
    setF(null); setErr("");
  };
  const toggle = (r) => { update((d) => applyRecurring({ ...d, rec: d.rec.map((x) => (x.id === r.id ? { ...x, active: x.active === false } : x)) })); log("recurring.toggle", `${r.category}: ${r.active === false ? "resumed" : "paused"}`); };
  const del = (r) => { update((d) => ({ ...d, rec: d.rec.filter((x) => x.id !== r.id) })); log("recurring.delete", r.category); };

  return (
    <div className="mx-auto max-w-2xl">
      <section className="card">
        <div className="mb-3 flex items-center justify-between"><div><div className="eyebrow">Recurring</div><h3 className="text-xl font-bold">Monthly repeats</h3></div>
          <button className="btn" onClick={() => { setF({ ...blank, category: opts.expense[0] || "", method: opts.methods[0] || "" }); setErr(""); }}>Add rule</button></div>
        {f && (
          <form onSubmit={save} className="mb-4 grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
            <label className="lbl">Type<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, category: (e.target.value === "income" ? opts.income : opts.expense)[0] || "" })}><option value="expense">Expense</option><option value="income">Income</option></select></label>
            <label className="lbl">Amount<input type="number" min="0.01" step="0.01" required value={f.amount} onChange={set("amount")} /></label>
            <label className="lbl">Category<select value={f.category} onChange={set("category")}>{inc(cats, f.category).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="lbl">Payment method<select value={f.method} onChange={set("method")}>{inc(opts.methods, f.method).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="lbl">Day of month<input type="number" min="1" max="31" value={f.day} onChange={set("day")} /></label>
            <label className="lbl">Starts<input type="month" value={f.start} onChange={set("start")} /></label>
            <label className="lbl sm:col-span-2">Note<input maxLength={60} value={f.note} onChange={set("note")} /></label>
            {err && <p role="alert" className="text-sm text-danger sm:col-span-2">{err}</p>}
            <div className="flex gap-2 sm:col-span-2"><button className="btn">{f.id ? "Save rule" : "Add rule"}</button><button type="button" className="ghost" onClick={() => setF(null)}>Cancel</button></div>
          </form>
        )}
        {data.rec.length === 0 && !f && <p className="text-dim">No recurring rules. Add one here, or tick "Repeat every month" when adding a transaction.</p>}
        {data.rec.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-2 border-b border-line py-2.5 last:border-0">
            <div className={r.active === false ? "opacity-50" : ""}><div className="font-semibold">{r.category} · {fmt(r.amount)}{r.type === "income" ? " (income)" : ""}</div><div className="text-sm text-dim">Day {r.day} · {r.method} · from {r.start}{r.note ? ` · ${r.note}` : ""}{r.active === false ? " · paused" : ""}</div></div>
            <div className="flex gap-1 text-sm"><button className="ghost" onClick={() => setF({ ...r, amount: String(r.amount) })}><Pencil size={13} /> Edit</button><button className="ghost" onClick={() => toggle(r)}>{r.active === false ? "Resume" : "Pause"}</button><button className="ghost text-danger" onClick={() => del(r)} aria-label="Delete rule"><Trash2 size={13} /></button></div>
          </div>
        ))}
      </section>
    </div>
  );
}

/* ---------- Categories / options (admin-managed) ---------- */
const KINDS = [["expense", "Expense categories"], ["income", "Income categories"], ["methods", "Payment methods"]];

function OptionsManager() {
  const { can } = useAuth();
  const admin = can("options:manage");
  const { opts, usage, addOption, removeOption, renameOption, mergeOption, isDefault } = useOptions();
  const [kind, setKind] = useState("expense");
  const [name, setName] = useState("");
  const [edit, setEdit] = useState(null);
  const [target, setTarget] = useState({});
  const [msg, setMsg] = useState(null);
  const done = (r, text) => { setMsg(r.ok ? { ok: true, text } : { ok: false, text: r.error }); return r.ok; };
  const list = opts[kind];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-3 flex flex-wrap gap-1.5">{KINDS.map(([k, l]) => <button key={k} className={`pill ${kind === k ? "pill-on" : ""}`} onClick={() => { setKind(k); setMsg(null); setEdit(null); }}>{l}</button>)}</div>
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div><div className="eyebrow">{kind === "methods" ? "Payment methods" : "Categories"}</div><h3 className="text-2xl font-extrabold">Manage {kind === "methods" ? "payment methods" : kind === "income" ? "income categories" : "categories"}</h3></div>
        {admin && (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (done(addOption(kind, name), `Added "${name.trim()}". It now appears in the Add transaction form.`)) setName(""); }}>
            <input placeholder={`New ${KIND_LABEL[kind]}`} aria-label={`New ${KIND_LABEL[kind]}`} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className="!w-48 !rounded-full" />
            <button className="ghost !rounded-full" aria-label="Add option"><Plus size={16} /></button>
          </form>
        )}
      </section>
      {!admin && <p className="mb-3 rounded-xl bg-panel2 p-3 text-sm text-dim">These lists are shared by everyone. Only an admin can add, rename, merge or remove options.</p>}
      {msg && <p role="status" className={`mb-3 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        {list.map((n) => {
          const used = usage(kind, n);
          return (
            <div key={n} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 last:border-0">
              <div className="flex items-center gap-2">
                <Tag size={16} className="text-accent" />
                {edit?.from === n
                  ? <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (done(renameOption(kind, n, edit.val), `Renamed to "${edit.val.trim()}". Existing records were updated.`)) setEdit(null); }}>
                      <input autoFocus aria-label="New name" value={edit.val} maxLength={30} onChange={(e) => setEdit({ from: n, val: e.target.value })} className="!w-40 !py-1" /><button className="btn !py-1">Save</button><button type="button" className="ghost !py-1" onClick={() => setEdit(null)}>Cancel</button></form>
                  : <><span className="font-semibold">{n}</span><span className="rounded bg-panel2 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-dim">{isDefault(kind, n) ? "DEFAULT" : "CUSTOM"}</span><span className="text-xs text-dim">{used} record{used === 1 ? "" : "s"}</span></>}
              </div>
              {admin && edit?.from !== n && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button className="ghost" onClick={() => setEdit({ from: n, val: n })}><Pencil size={13} /> Rename</button>
                  <select aria-label={`Merge ${n} into`} className="!w-36 !py-1.5" value={target[n] || ""} onChange={(e) => setTarget({ ...target, [n]: e.target.value })}>
                    <option value="">Merge into…</option>{list.filter((o) => o !== n).map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <button className="ghost" disabled={!target[n]} onClick={() => { if (done(mergeOption(kind, n, target[n]), `Merged "${n}" into "${target[n]}".`)) setTarget({ ...target, [n]: "" }); }}><GitMerge size={13} /> Merge</button>
                  <button className="ghost text-danger" aria-label={`Delete ${n}`} onClick={() => done(removeOption(kind, n), `Removed "${n}".`)}><Trash2 size={13} /></button>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

/* ---------- Settings shell ---------- */
export default function Settings() {
  const { user, can } = useAuth();
  const [tab, setTab] = useState("general");
  const tabs = [["general", "General", Cog], ["recurring", "Recurring", Repeat], ["categories", "Categories", Tag], ["activity", "Activity", Activity], can("users:manage") && ["users", "Users", UsersIcon]].filter(Boolean);
  const current = user.mustChange ? "general" : tab;
  return (
    <>
      <div role="tablist" className="no-print mb-5 flex gap-1 rounded-full border border-line bg-panel p-1">
        {tabs.map(([k, l, Icon]) => (
          <button key={k} role="tab" aria-selected={current === k} onClick={() => setTab(k)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-sm font-semibold ${current === k ? "bg-panel2 ring-1 ring-accent/60" : "text-dim hover:text-main"}`}><Icon size={15} /> {l}</button>
        ))}
      </div>
      {current === "general" && <General />}
      {current === "recurring" && <Recurring />}
      {current === "categories" && <OptionsManager />}
      {current === "activity" && <Audit />}
      {current === "users" && <Users />}
    </>
  );
}
