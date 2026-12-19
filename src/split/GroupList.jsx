import { useState } from "react";
import { Lock, Plus, Users, X } from "lucide-react";
import Modal from "../components/Modal";
import { live, totalSpend } from "../splitMath";
import { waInvite } from "./whatsapp";

export function Avatar({ name }) {
  return <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent/15 font-bold text-accent">
    {name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase()}
  </span>;
}

function NewGroup({ groups, close, create, userName }) {
  const [name, setName] = useState("");
  const [members, setMembers] = useState([userName]);
  const [draft, setDraft] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const contacts = [...new Set(groups.flatMap(g => g.members))];
  function collect(value) {
    const list = [...members];
    for (const member of value.split(",").map(s => s.trim()).filter(Boolean)) {
      if (member.length > 40 || member in Object.prototype || member === "all") {
        setError("Choose another member name of up to 40 characters.");
        return null;
      }
      if (!list.some(m => m.toLowerCase() === member.toLowerCase())) list.push(member);
    }
    setError("");
    setDraft("");
    setMembers(list);
    return list;
  }
  function submit(e) {
    e.preventDefault();
    const list = collect(draft);
    if (!list) return;
    if (!name.trim() || list.length < 2) return setError("Enter a group name and choose at least two different people.");
    const wa = waInvite(link);
    if (link.trim() && !wa) return setError("Paste a valid chat.whatsapp.com invite link.");
    create({ name: name.trim(), members: list, ...(list.includes(userName) ? {me:userName} : {}), ...(wa ? { wa } : {}) });
  }
  return <Modal title="New group" onClose={close}>
    <form className="grid gap-4" onSubmit={submit}>
      <label className="lbl">Group name<input autoFocus placeholder="Weekend trip" required maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">{members.map(m =>
        <button key={m} className="ghost max-w-full break-all" type="button" aria-label={`Remove ${m}`} onClick={() => setMembers(members.filter(x => x !== m))}>{m}<X size={14}/></button>)}</div>
      <div className="flex gap-2">
        <input aria-label="Members" placeholder="Name or comma-separated names" value={draft} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); collect(draft); } }} />
        <button type="button" className="ghost" disabled={!draft.trim()} onClick={() => collect(draft)}>Add</button>
      </div>
      {contacts.length > 0 && <div className="max-h-32 overflow-auto">
        <p className="mb-2 text-xs text-dim">From your groups</p>
        {contacts.filter(m => !members.includes(m) && m.toLowerCase().includes(draft.trim().toLowerCase())).map(m =>
          <button type="button" className="ghost mb-1 mr-1" key={m} onClick={() => collect(m)}><Plus size={14}/>{m}</button>)}
      </div>}
      <label className="lbl">WhatsApp group link (optional)<input placeholder="https://chat.whatsapp.com/…" value={link} onChange={e => setLink(e.target.value)} /></label>
      <p className="text-xs text-dim">Create the group, then enable live sync in Group info to share it with friends.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn">Create group</button>
    </form>
  </Modal>;
}

export default function GroupList({ groups, gid, pick, create, fmt, onJoin, onServer, userName }) {
  const [query, search] = useState("");
  const [open, setOpen] = useState(false);
  const shown = groups.filter(g => [g.name, ...g.members].some(v => v.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a,b) => (b.log?.at(-1)?.at || 0) - (a.log?.at(-1)?.at || 0));
  return <aside className={gid ? "hidden min-w-0 md:block" : "min-w-0"}>
    <div className="mb-4 flex items-center justify-between">
      <h2 className="text-xl font-bold">Groups</h2>
      <button className="btn flex items-center gap-1" onClick={() => setOpen(true)}><Plus size={16}/> New group</button>
    </div>
    <div className="mb-3 flex flex-wrap gap-2"><button className="ghost" onClick={onJoin}>Join group</button><button className="ghost" onClick={onServer}>Shared server</button></div>
    {groups.length > 0 && <input type="search" aria-label="Search groups" placeholder="Search groups or members" value={query} onChange={e => search(e.target.value)}/>}
    <div className="mt-3 grid gap-1">
      {shown.map(g => {
        const last = live(g).at(-1);
        return <button key={g.id} aria-pressed={gid === g.id} onClick={() => pick(g.id)}
          className="flex min-w-0 items-center gap-3 rounded-2xl border border-transparent p-3 text-left hover:bg-panel2 aria-pressed:border-accent/40 aria-pressed:bg-panel">
          <Avatar name={g.name}/>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">{g.locked && <Lock size={12}/>}<b className="truncate">{g.name}</b><small className="ml-auto text-dim">{fmt(totalSpend(g))}</small></span>
            <span className="block truncate text-xs text-dim">{last ? last.kind === "settle" ? `${last.from} paid ${last.to}` : `${last.paidBy} · ${last.desc}` : g.members.join(", ")}</span>{g.cloud && <span className="block text-xs text-ok">Shared group</span>}
          </span>
        </button>;
      })}
      {!shown.length && <div className="py-8 text-center text-sm text-dim"><Users className="mx-auto mb-3"/>{groups.length ? "No matching groups" : "Create a group to start splitting bills."}</div>}
    </div>
    {open && <NewGroup userName={userName} groups={groups} close={() => setOpen(false)} create={group => { search(""); setOpen(false); create(group); }}/>}
  </aside>;
}
