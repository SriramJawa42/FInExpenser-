import { useEffect, useRef, useState } from "react";
import { Activity, Bell, ChevronRight, Database, Download, Eye, Globe, Lock, Moon, Palette, Settings as Cog, Sparkles, Tag, Trash2, Upload, Users as UsersIcon, GitMerge, Pencil, Plus, Wallet, CalendarClock, PiggyBank, FileText, HelpCircle, Fingerprint, LogIn, Mail } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { KIND_LABEL, useOptions } from "../options";
import { CURRENCIES, addDays, addMonths, importCSV, today, uid } from "../utils";
import { downloadFile } from "../reports";
import { readAutoBackup, runAutoBackup } from "../backup";
import { setDailyReminder, isNative } from "../native";
import { ACCENTS, useTheme } from "../theme";
import { Switch } from "../components/ui";
import { clearPin, lockEnabled, setPin } from "../components/AppLock";
import { LANGS, getScanLang, setScanLang } from "../scan/langs";
import { GmailPanel } from "../gmail/GmailPanel";
import { bioAvailable } from "../auth/biometric";
import { configured, googleIdentity } from "../gmail/google";
import Profile from "./Profile";
import Users from "./Users";
import Audit from "./Audit";

/* ---------- sample data ---------- */
function demoTx() {
  const spend = [["Food", 120, 480], ["Grocery", 300, 1800], ["Fuel", 400, 1800], ["Utilities", 300, 2200], ["Shopping", 500, 3500], ["Entertainment", 200, 1200], ["Travel", 300, 2500], ["Medical", 100, 1200], ["Subscription", 149, 699]];
  const methods = ["UPI", "Card", "Cash", "Bank"], out = [];
  for (let i = 0; i < 90; i++) if (Math.random() < 0.65) { const [c, lo, hi] = spend[Math.floor(Math.random() * spend.length)]; out.push({ id: uid(), demo: true, type: "expense", category: c, amount: Math.round(lo + Math.random() * (hi - lo)), method: methods[Math.floor(Math.random() * 4)], date: addDays(today(), -i), note: "Sample" }); }
  for (let m = 0; m < 3; m++) { const d = addMonths(`${today().slice(0, 7)}-01`, -m); if (d <= today()) { out.push({ id: uid(), demo: true, type: "income", category: "Salary", amount: 60000, method: "Bank", date: d, note: "Sample salary" }); out.push({ id: uid(), demo: true, type: "expense", category: "Rent", amount: 12000, method: "UPI", date: d, note: "Sample rent" }); } }
  return out;
}
const demoTasks = () => [{ id: uid(), demo: true, list: "To-Do", text: "Review monthly budget", due: today(), done: false }, { id: uid(), demo: true, list: "Grocery", text: "Milk, eggs, vegetables", due: "", done: false }, { id: uid(), demo: true, list: "Financial", text: "Pay credit card bill", due: addDays(today(), -1), done: false }];
const demoGroup = () => ({ id: uid(), demo: true, name: "Goa Trip", members: ["You", "Asha", "Ravi"], items: [{ id: uid(), kind: "expense", desc: "Hotel", amount: 9000, paidBy: "You", split: ["You", "Asha", "Ravi"], date: today() }, { id: uid(), kind: "expense", desc: "Dinner", amount: 2400, paidBy: "Asha", split: ["You", "Asha", "Ravi"], date: today() }] });

/* ---------- layout bits ---------- */
const Section = ({ title, children }) => (<section className="mb-5"><h3 className="eyebrow mb-2 px-1">{title}</h3><div className="overflow-hidden rounded-2xl border border-line bg-panel">{children}</div></section>);
function Row({ icon: Icon, title, sub, right, onClick, href }) {
  const inner = (<><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-panel2 text-accent"><Icon size={17} /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span>{sub && <span className="block text-xs text-dim">{sub}</span>}</span>{right ?? ((onClick || href) && <ChevronRight size={16} className="text-dim" />)}</>);
  const cls = "flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left last:border-0";
  if (href) return <a href={href} className={`${cls} hover:bg-panel2`}>{inner}</a>;
  if (onClick) return <button type="button" onClick={onClick} className={`${cls} hover:bg-panel2`}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

/* ---------- General ---------- */
function General({ openTab }) {
  const { user, logout, log, updateProfile, enableFingerprint, disableFingerprint, bioEnabled, linkGoogle, unlinkGoogle } = useAuth();
  const { data, update } = useData();
  const { theme, setTheme, accent, setAccent } = useTheme();
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState(null);
  const [lockOn, setLockOn] = useState(lockEnabled());
  const [pinForm, setPinForm] = useState(null);
  const [lang, setLang] = useState(getScanLang());
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [fpOn, setFpOn] = useState(() => bioEnabled(user.id));
  const [fpOk, setFpOk] = useState(true);
  useEffect(() => { bioAvailable().then(setFpOk); }, []);
  const toggleFp = async (on) => {
    if (!on) { disableFingerprint(); setFpOn(false); return say("Fingerprint sign-in is off."); }
    const r = await enableFingerprint();
    if (r.ok) { setFpOn(true); say("Fingerprint sign-in is on. Use it on the sign-in screen and to unlock the app."); } else if (r.error !== "cancelled") say(r.error, false);
  };
  const googleOk = isNative() && configured();
  const toggleGoogle = async () => {
    if (user.googleEmail) { unlinkGoogle(); return say("Google sign-in removed. Your password still works."); }
    try { const r = linkGoogle(await googleIdentity()); if (r.ok) say("Google linked. Use Continue with Google on the sign-in screen."); else say(r.error, false); }
    catch (e) { say(e?.message || "Google sign-in failed.", false); }
  };
  const [accOpen, setAccOpen] = useState(!!user.mustChange);
  const fileRef = useRef();
  const say = (text, ok = true) => setMsg({ ok, text });
  const hasDemo = data.tx.some((x) => x.demo) || data.tasks.some((x) => x.demo) || data.groups.some((x) => x.demo);
  const auto = readAutoBackup(user.id);

  const saveName = () => { if (name.trim() && name.trim() !== user.name) updateProfile({ name, email: user.email }); else setName(user.name); };
  const toggleLock = (on) => { if (on) setPinForm({ pin: "", again: "" }); else { clearPin(); setLockOn(false); log("security.lock_off", "App lock removed"); } };
  const savePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pinForm.pin)) return say("The PIN must be 4 to 6 digits.", false);
    if (pinForm.pin !== pinForm.again) return say("The PINs don't match.", false);
    await setPin(pinForm.pin); setLockOn(true); setPinForm(null); log("security.lock_on", "App lock enabled"); say("App lock is on. It locks after the app has been in the background for 30 seconds.");
  };
  const toggleReminder = async (on) => {
    update((d) => ({ ...d, reminder: { ...d.reminder, on } }));
    const r = await setDailyReminder(on, data.reminder.time);
    if (on && !r.ok) say(r.error === "native_only" ? "Daily reminders work in the Android app." : "Notification permission was not granted.", false);
    else say(on ? `Reminder set for ${data.reminder.time} every day.` : "Reminder turned off.");
  };
  const setTime = async (time) => { update((d) => ({ ...d, reminder: { ...d.reminder, time } })); if (data.reminder.on) await setDailyReminder(true, time); };
  const toggleAuto = (on) => { update((d) => ({ ...d, autoBackup: on })); if (on) runAutoBackup(user.id, { ...data, autoBackup: true }); log("backup.auto", on ? "on" : "off"); };
  const restoreAuto = () => {
    if (!confirmRestore) { setConfirmRestore(true); setTimeout(() => setConfirmRestore(false), 4000); return; }
    update((d) => ({ ...d, ...auto.data })); setConfirmRestore(false); log("backup.restore_auto", auto.at); say("Restored from the automatic backup.");
  };
  const loadDemo = () => { update((d) => ({ ...d, tx: [...d.tx, ...demoTx()], tasks: [...d.tasks, ...demoTasks()], groups: [...d.groups, demoGroup()] })); log("demo.load", "Sample data loaded"); say("Sample data added."); };
  const removeDemo = () => { update((d) => ({ ...d, tx: d.tx.filter((x) => !x.demo), tasks: d.tasks.filter((x) => !x.demo), groups: d.groups.filter((x) => !x.demo) })); log("demo.remove", "Sample data removed"); say("Sample data removed. Your own entries are untouched."); };
  const backup = () => { downloadFile(`spendsense-backup-${today()}.json`, JSON.stringify({ app: "finexpenser", version: 7, exportedAt: new Date().toISOString(), data }, null, 2), "application/json"); log("data.backup", "JSON backup exported"); };

  const importFile = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const text = await file.text(); e.target.value = "";
    if (file.name.toLowerCase().endsWith(".csv")) {
      const { items, skipped } = importCSV(text);
      update((d) => ({ ...d, tx: [...d.tx, ...items] })); log("tx.import", `${items.length} transactions imported from CSV`);
      return say(`${items.length} imported${skipped ? `, ${skipped} skipped (check date, type and amount)` : ""}.`);
    }
    try {
      const j = JSON.parse(text), src = j.data || j;
      if (!Array.isArray(src.tx)) throw new Error("shape");
      let added = 0;
      update((d) => {
        const have = new Set(d.tx.map((x) => x.id));
        const tx = src.tx.filter((x) => x && x.id && !have.has(x.id) && ["income", "expense"].includes(x.type) && x.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date || ""));
        added = tx.length;
        const merge = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...(Array.isArray(b) ? b.filter((x) => x && x.id && !ids.has(x.id)) : [])]; };
        return { ...d, tx: [...d.tx, ...tx], rec: merge(d.rec, src.rec), tasks: merge(d.tasks, src.tasks), groups: merge(d.groups, src.groups), accounts: merge(d.accounts, src.accounts), transfers: merge(d.transfers, src.transfers),
          catBudgets: { ...(src.catBudgets && typeof src.catBudgets === "object" ? src.catBudgets : {}), ...d.catBudgets }, budget: Number(src.budget) >= 0 && src.budget !== undefined ? Number(src.budget) : d.budget, currency: src.currency || d.currency };
      });
      log("data.restore", `${added} transactions restored from JSON`); say(`Backup restored: ${added} new transactions added.`);
    } catch { say("That file isn't a valid SpendSense backup.", false); }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4"><div className="eyebrow">Settings</div><h2 className="text-2xl font-extrabold">Preferences & data</h2><p className="text-sm text-dim">{user.email || user.username}</p></div>
      <label className="lbl mb-5 font-semibold">Display name<input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} /></label>

      <Section title="Appearance">
        <Row icon={Moon} title="Dark mode" sub={theme === "dark" ? "On" : "Off"} right={<Switch checked={theme === "dark"} onChange={(v) => setTheme(v ? "dark" : "light")} label="Dark mode" />} />
        <Row icon={Palette} title="Accent colour" right={<span className="flex gap-1.5">{Object.entries(ACCENTS).map(([k, a]) => <button key={k} type="button" aria-label={a.label} aria-pressed={accent === k} onClick={() => setAccent(k)} className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-panel ${accent === k ? "ring-2 ring-main" : ""}`} style={{ background: `rgb(${a[theme]})` }} />)}</span>} />
      </Section>

      <Section title="Region">
        <Row icon={Globe} title="Currency" right={<select aria-label="Currency" className="!w-44" value={data.currency} onChange={(e) => { update((d) => ({ ...d, currency: e.target.value })); log("currency.update", e.target.value); }}>{CURRENCIES.map(([c, s, n]) => <option key={c} value={c}>{c} ({s} {n})</option>)}</select>} />
        <Row icon={Globe} title="Receipt language" sub="Default language for scanning" right={<select aria-label="Receipt language" className="!w-44" value={lang} onChange={(e) => { setLang(e.target.value); setScanLang(e.target.value); }}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>} />
      </Section>

      <Section title="Data setup">
        <Row icon={Tag} title="Manage categories & payment methods" sub="Shared lists. Admins can add, rename, merge and remove" onClick={() => openTab("categories")} />
        <Row icon={Wallet} title="Accounts" sub="Cash, bank, card and wallet balances" href="#accounts" />
        <Row icon={PiggyBank} title="Budgets" sub="Total and per-category limits" href="#budgets" />
        <Row icon={CalendarClock} title="Scheduled transactions" sub="Daily, weekly, monthly and yearly" href="#scheduled" />
        <Row icon={FileText} title="Export account statement" sub="CSV or PDF from Insights" href="#insights" />
      </Section>

      <Section title="Security">
        <Row icon={Lock} title="App lock" sub="Ask for a PIN when you come back to the app" right={<Switch checked={lockOn} onChange={toggleLock} label="App lock" />} />
        {pinForm && (
          <form onSubmit={savePin} className="grid gap-3 border-b border-line bg-panel2/40 p-4 sm:grid-cols-3">
            <label className="lbl">New PIN (4 to 6 digits)<input type="password" inputMode="numeric" maxLength={6} autoFocus value={pinForm.pin} onChange={(e) => setPinForm({ ...pinForm, pin: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="lbl">Repeat PIN<input type="password" inputMode="numeric" maxLength={6} value={pinForm.again} onChange={(e) => setPinForm({ ...pinForm, again: e.target.value.replace(/\D/g, "") })} /></label>
            <div className="flex items-end gap-2"><button className="btn">Set PIN</button><button type="button" className="ghost" onClick={() => setPinForm(null)}>Cancel</button></div>
          </form>
        )}
        {googleOk && <Row icon={LogIn} title="Google sign-in" sub={user.googleEmail ? `Linked: ${user.googleEmail}` : "Sign in with your Google account"} right={<button className="ghost" onClick={toggleGoogle}>{user.googleEmail ? "Remove" : "Link"}</button>} />}
        <Row icon={Fingerprint} title="Fingerprint sign-in" sub={fpOk ? "Sign in and unlock with your fingerprint" : "No fingerprint set up on this device"} right={<Switch checked={fpOn} onChange={toggleFp} label="Fingerprint sign-in" />} />
        <Row icon={Eye} title="Hide amounts" sub="Show •••• instead of money values everywhere" right={<Switch checked={!!data.privacy} onChange={(v) => update((d) => ({ ...d, privacy: v }))} label="Hide amounts" />} />
      </Section>

      <Section title="Integrations">
        <Row icon={Mail} title="Gmail & Drive" sub={isNative() ? "Import bank emails and back up to Google Drive" : "Available in the Android app"} onClick={isNative() ? () => setGmailOpen(true) : () => say("Gmail & Drive sync works in the Android app.", false)} />
      </Section>

      <Section title="Notifications">
        <Row icon={Bell} title="Daily reminder" sub={isNative() ? `Every day at ${data.reminder.time}` : "Available in the Android app"} right={<Switch checked={!!data.reminder.on} onChange={toggleReminder} label="Daily reminder" />} />
        <Row icon={Bell} title="Reminder time" right={<input type="time" aria-label="Reminder time" className="!w-32" value={data.reminder.time} onChange={(e) => setTime(e.target.value)} />} />
      </Section>

      <Section title="Backup & restore">
        <Row icon={Database} title="Auto backup" sub={auto ? `Last copy: ${new Date(auto.at).toLocaleString()}` : "Keeps a rolling copy on this device"} right={<Switch checked={!!data.autoBackup} onChange={toggleAuto} label="Auto backup" />} />
        <div className="flex flex-wrap gap-2 p-4">
          <button className="ghost" onClick={backup}><Download size={14} /> Export backup</button>
          <button className="ghost" onClick={() => fileRef.current.click()}><Upload size={14} /> Import file (JSON / CSV)</button>
          <button className="ghost" disabled={!auto} onClick={restoreAuto}>{confirmRestore ? "Tap again to confirm" : "Restore from auto backup"}</button>
          <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" className="hidden" aria-label="Import file" onChange={importFile} />
        </div>
        <p className="px-4 pb-4 text-xs text-dim">Your data stays on this device. Receipt images have their own backup on the Scan page.</p>
      </Section>

      <Section title="Sample data">
        <div className="p-4"><div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/15 text-accent"><Sparkles size={17} /></span><div><div className="text-sm font-semibold">Try it with sample data</div><div className="text-xs text-dim">Removing it never touches what you entered</div></div></div><span className="rounded-full bg-panel2 px-2.5 py-1 text-xs font-semibold">{hasDemo ? "Loaded" : "None"}</span></div>
          <div className="mt-3">{hasDemo ? <button className="ghost" onClick={removeDemo}><Trash2 size={14} /> Remove sample data</button> : <button className="btn inline-flex items-center gap-1.5" onClick={loadDemo}><Sparkles size={14} /> Load sample data</button>}</div></div>
      </Section>

      {gmailOpen && <GmailPanel uid={user.id} onClose={() => setGmailOpen(false)} />}
      {msg && <p role="status" className={`mb-4 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}

      <details className="mb-5 rounded-2xl border border-line bg-panel p-4" open={accOpen} onToggle={(e) => setAccOpen(e.target.open)}>
        <summary className="cursor-pointer font-bold">Account & password</summary>
        {user.mustChange && <p role="alert" className="my-3 rounded-xl bg-warn/10 p-3 text-sm text-warn">You must choose a new password before you can use the app.</p>}
        <div className="mt-3"><Profile /></div>
      </details>
      <Row icon={HelpCircle} title="Help & FAQ" href="#help" />
      <button className="ghost mt-4 w-full justify-center !rounded-2xl !py-3 font-semibold" onClick={() => logout()}>Sign out</button>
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
                  <select aria-label={`Merge ${n} into`} className="!w-36 !py-1.5" value={target[n] || ""} onChange={(e) => setTarget({ ...target, [n]: e.target.value })}><option value="">Merge into…</option>{list.filter((o) => o !== n).map((o) => <option key={o}>{o}</option>)}</select>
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

/* ---------- shell ---------- */
export default function Settings() {
  const { user, can } = useAuth();
  const [tab, setTab] = useState("general");
  const tabs = [["general", "General", Cog], ["categories", "Categories", Tag], ["activity", "Activity", Activity], can("users:manage") && ["users", "Users", UsersIcon]].filter(Boolean);
  const current = user.mustChange ? "general" : tab;
  return (
    <>
      <div role="tablist" className="no-print mb-5 flex gap-1 rounded-full border border-line bg-panel p-1">
        {tabs.map(([k, l, Icon]) => <button key={k} role="tab" aria-selected={current === k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-sm font-semibold ${current === k ? "bg-panel2 ring-1 ring-accent/60" : "text-dim hover:text-main"}`}><Icon size={15} /> {l}</button>)}
      </div>
      {current === "general" && <General openTab={setTab} />}
      {current === "categories" && <OptionsManager />}
      {current === "activity" && <Audit />}
      {current === "users" && <Users />}
    </>
  );
}
