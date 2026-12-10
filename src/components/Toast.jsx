import { createContext, useCallback, useContext, useState } from "react";
import { X } from "lucide-react";
import { uid } from "../utils";

const Ctx = createContext(() => {});
export const useToast = () => useContext(Ctx);

// toast({ text, actionLabel?, onAction?, tone?: "ok" | "warn" | "danger", ms? })
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const close = useCallback((id) => setItems((l) => l.filter((x) => x.id !== id)), []);
  const push = useCallback((t) => {
    const id = uid();
    setItems((l) => [...l.slice(-2), { id, ...t }]);
    setTimeout(() => close(id), t.ms || 6000);
  }, [close]);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {items.map((t) => (
          <div key={t.id} role="status" className="pop pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 text-sm shadow-2xl">
            <span className={t.tone === "danger" ? "text-danger" : t.tone === "warn" ? "text-warn" : "text-main"}>{t.text}</span>
            {t.onAction && <button className="font-bold text-accent" onClick={() => { t.onAction(); close(t.id); }}>{t.actionLabel || "Undo"}</button>}
            <button className="text-dim hover:text-main" aria-label="Dismiss" onClick={() => close(t.id)}><X size={14} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
