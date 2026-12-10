import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { KIND_LABEL, useOptions } from "../options";

// Shown under a dropdown in the Add transaction form. Admin only.
export default function OptionAdmin({ kind, value, onPick }) {
  const { can } = useAuth();
  const { addOption, removeOption } = useOptions();
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  if (!can("options:manage")) return null;

  const add = () => {
    const r = addOption(kind, name);
    if (r.ok) { onPick(name.trim()); setName(""); setMsg(""); } else setMsg(r.error);
  };
  const remove = () => {
    const r = removeOption(kind, value);
    if (r.ok) { onPick(""); setMsg(""); } else setMsg(r.error);
  };

  return (
    <div className="mt-1 grid gap-1.5 rounded-xl border border-dashed border-line p-2">
      <div className="flex gap-1.5">
        <input aria-label={`New ${KIND_LABEL[kind]}`} placeholder={`New ${KIND_LABEL[kind]}`} value={name} maxLength={30} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="ghost shrink-0" onClick={add}><Plus size={14} /> Add</button>
      </div>
      <button type="button" className="ghost justify-center text-danger" disabled={!value} onClick={remove}>
        <Trash2 size={14} /> Remove{value ? ` "${value}"` : ""}
      </button>
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
    </div>
  );
}
