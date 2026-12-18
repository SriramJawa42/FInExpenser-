import { useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { addMonths, monthLabel } from "../utils";

export function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition ${checked ? "border-accent bg-accent" : "border-line bg-panel2"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${checked ? "left-6 bg-app" : "left-0.5 bg-dim"}`} />
    </button>
  );
}

export function Accordion({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line last:border-0">
      <button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}<ChevronDown size={16} className={`shrink-0 text-dim transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="pb-3 text-sm leading-relaxed text-dim">{children}</div>}
    </div>
  );
}

// Swipe a row left or right to delete it (touch and mouse).
export function SwipeRow({ children, onDelete }) {
  const [dx, setDx] = useState(0);
  const st = useRef(null), swiped = useRef(false);
  const move = (e) => {
    if (!st.current) return;
    const d = e.clientX - st.current.x;
    if (Math.abs(d) > 8 && Math.abs(d) > Math.abs(e.clientY - st.current.y)) { st.current.moved = true; setDx(Math.max(-140, Math.min(140, d))); }
  };
  const up = () => {
    const moved = st.current?.moved; st.current = null;
    if (moved) { swiped.current = true; setTimeout(() => { swiped.current = false; }, 50); }
    if (moved && Math.abs(dx) > 90) onDelete();
    setDx(0);
  };
  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-0 flex items-center justify-between bg-danger/15 px-4 text-danger" aria-hidden="true"><Trash2 size={18} /><Trash2 size={18} /></div>
      <div onPointerDown={(e) => { st.current = { x: e.clientX, y: e.clientY, moved: false }; }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={(e) => { if (swiped.current) e.stopPropagation(); }}
        style={{ transform: `translateX(${dx}px)`, touchAction: "pan-y", transition: dx === 0 ? "transform .2s" : "none" }} className="relative bg-panel">
        {children}
      </div>
    </div>
  );
}

export function MonthNav({ month, setMonth }) {
  const step = (n) => setMonth(addMonths(`${month}-01`, n).slice(0, 7));
  return (
    <div className="flex items-center gap-1.5">
      <button className="ghost !p-2" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={16} /></button>
      <label className="relative flex cursor-pointer items-center gap-2 rounded-full border border-line bg-panel2 px-4 py-2 text-sm font-semibold">
        <Calendar size={15} className="text-accent" /> {monthLabel(month)}
        <input type="month" aria-label="Choose month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="absolute inset-0 !w-full cursor-pointer opacity-0" />
      </label>
      <button className="ghost !p-2" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={16} /></button>
    </div>
  );
}
