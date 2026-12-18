import { useMemo } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { buildStats, ideas } from "./local";
import { getConfig } from "./service";

const border = { warn: "border-l-warn", ok: "border-l-ok", info: "border-l-accent" };

// Ideas worked out on the device from the person's own numbers. Nothing is sent anywhere.
export default function AdvisorIdeas({ limit = 3 }) {
  const { can } = useAuth();
  const { data, fmt } = useData();
  const list = useMemo(() => ideas(buildStats(data), fmt).slice(0, limit), [data, fmt, limit]);
  if (!can("ai:use") || !getConfig().enabled) return null;
  const ask = (prompt) => window.dispatchEvent(new CustomEvent("advisor:open", { detail: { prompt } }));
  return (
    <section className="card !mb-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold"><Sparkles size={16} className="text-accent" /> Advisor ideas</h3>
        <button className="ghost" onClick={() => ask("Give me a plan to improve my finances")}>Ask the advisor</button>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {list.map((i) => (
          <div key={i.id} className={`rounded-xl border border-line border-l-4 bg-panel2/50 p-3 ${border[i.tone]}`}>
            <div className="text-sm font-semibold">{i.title}</div>
            <p className="mt-1 text-xs text-dim">{i.detail}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-dim"><ShieldCheck size={12} /> Worked out on your device. General ideas, not licensed financial advice.</p>
    </section>
  );
}
