import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { addDays, today, uid } from "../utils";

const BASE = ["To-Do", "Grocery", "Financial"];

export default function Tasks() {
  const { log } = useAuth();
  const { data, update } = useData();
  const [list, setList] = useState(data.taskLists[0] || BASE[0]);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [newList, setNewList] = useState("");
  const [err, setErr] = useState("");
  const t0 = today();
  const items = data.tasks.filter((t) => t.list === list).sort((a, b) => Number(a.done) - Number(b.done) || (a.due || "9").localeCompare(b.due || "9"));
  const open = items.filter((t) => !t.done).length;

  const add = (e) => { e.preventDefault(); if (!text.trim()) return; update((d) => ({ ...d, tasks: [...d.tasks, { id: uid(), list, text: text.trim(), due, done: false }] })); log("task.add", `${list}: ${text.trim()}`); setText(""); setDue(""); };
  const toggle = (id) => update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }));
  const del = (id) => update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }));
  const addList = (e) => {
    e.preventDefault();
    const n = newList.trim();
    if (!n) return;
    if (data.taskLists.some((l) => l.toLowerCase() === n.toLowerCase())) return setErr("A list with that name already exists.");
    update((d) => ({ ...d, taskLists: [...d.taskLists, n] })); setList(n); setNewList(""); setErr("");
  };
  const delList = () => { update((d) => ({ ...d, taskLists: d.taskLists.filter((l) => l !== list), tasks: d.tasks.filter((t) => t.list !== list) })); log("tasklist.delete", list); setList(BASE[0]); };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3"><div className="eyebrow">Tasks</div><h2 className="text-2xl font-extrabold">To-Do & Reminders</h2></div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {data.taskLists.map((l) => <button key={l} className={`pill border border-line ${list === l ? "pill-on" : ""}`} onClick={() => setList(l)}>{l} <span className="ml-1 rounded-full bg-app/60 px-1.5 text-xs">{data.tasks.filter((t) => t.list === l && !t.done).length}</span></button>)}
        <form onSubmit={addList} className="flex gap-1"><input aria-label="New list" placeholder="New list" maxLength={24} value={newList} onChange={(e) => setNewList(e.target.value)} className="!w-28 !rounded-full !py-1.5" /><button className="ghost !rounded-full" aria-label="Add list"><Plus size={14} /></button></form>
      </div>
      {err && <p role="alert" className="mb-2 text-sm text-danger">{err}</p>}
      <section className="card">
        <form onSubmit={add} className="mb-3 flex flex-wrap gap-2">
          <input aria-label="Task" placeholder={`Add to ${list}…`} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} className="min-w-[200px] flex-1" />
          <input type="date" aria-label="Reminder date" value={due} onChange={(e) => setDue(e.target.value)} className="!w-auto" />
          <span className="flex gap-1">{[["Today", 0], ["Tomorrow", 1], ["Next week", 7]].map(([l, n]) => <button key={l} type="button" onClick={() => setDue(addDays(today(), n))} className={`rounded-full border px-3 py-1 text-xs font-semibold ${due === addDays(today(), n) ? "border-accent bg-accent/15 text-accent" : "border-line text-dim hover:text-main"}`}>{l}</button>)}</span>
          <button className="btn">Add</button>
        </form>
        {items.length === 0 && <p className="text-dim">Nothing here yet.</p>}
        {items.map((t) => (
          <div key={t.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
            <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} aria-label={`Mark ${t.text} done`} className="h-4 w-4" />
            <span className={`flex-1 ${t.done ? "text-dim line-through" : ""}`}>{t.text}</span>
            {t.due && !t.done && (t.due < t0 ? <span className="rounded-md bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">Overdue · {t.due}</span> : t.due === t0 ? <span className="rounded-md bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">Due today</span> : <span className="text-xs text-dim">{t.due}</span>)}
            <button className="rounded-lg p-1.5 text-dim hover:text-danger" aria-label="Delete task" onClick={() => del(t.id)}><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="mt-3 flex items-center justify-between text-sm text-dim"><span>{open} open</span>{!BASE.includes(list) && <button className="ghost text-danger" onClick={delList}>Delete list</button>}</div>
      </section>
    </div>
  );
}
