import { useEffect, useState } from "react";
import { Mic, Sparkles } from "lucide-react";
import { useData } from "../useData";
import { useOptions } from "../options";
import { listenOnce, speechSupported } from "../speech";
import { parseQuick } from "../scan/quick";

// One bar for everything. "Coffee 120" opens the Add form to confirm; a question or a sum ("EMI for 5 lakh at 9% 3 years",
// "how much did I spend on food?") opens the AI assistant. Speak into it with the mic.
const ASKY = /\?\s*$|^(how|what|where|why|when|which|who|can|could|should|is|are|do|does|did|will|calculate|calc|compute|convert|compare|show|tell|explain|suggest|help|split|save|emi|sip|loan|gst|fd)\b|\b(emi|sip|gst|interest|percent|%|budget|saving|invest\w*|afford|average|total|biggest|compare|how much)\b/i;

export default function QuickAdd({ onParsed }) {
  const { data } = useData();
  const { opts } = useOptions();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => { speechSupported().then(setCanSpeak); }, []);

  const ask = (prompt, spoken) => { setErr(""); setText(""); window.dispatchEvent(new CustomEvent("advisor:open", { detail: { prompt, spoken } })); };
  const route = (raw, spoken) => {
    const t = String(raw || "").trim();
    if (!t) return;
    const isCommand = /^(please\s+)?(add|log|record|enter)\b/i.test(t);
    if (!isCommand && ASKY.test(t)) return ask(t, spoken);
    const q = parseQuick(isCommand ? t.replace(/^(please\s+)?(add|log|record|enter)\s+/i, "") : t, { expense: opts.expense, income: opts.income, methods: opts.methods, merchantMap: data.merchantMap || {} });
    if (!q || !(q.amount > 0)) return ask(t, spoken); // no amount: it is a question
    setErr(""); setText(""); onParsed(q);
  };
  const submit = (e) => { e.preventDefault(); route(text, false); };
  const listen = async () => {
    if (listening) return;
    setListening(true); setErr("");
    const r = await listenOnce();
    setListening(false);
    if (r.text) route(r.text, true); else if (r.error) setErr(r.error);
  };
  return (
    <div className="mb-4">
      <form onSubmit={submit} className="flex items-center gap-2 rounded-3xl border border-accent/30 bg-panel p-2 shadow-[0_10px_30px_-12px_rgb(var(--accent2)/.45)]">
        <span className="ml-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-teal-400 text-white"><Sparkles size={16} /></span>
        <input aria-label="Add an expense or ask a question" placeholder={listening ? "Listening…" : "Coffee 120, or ask anything"} value={text} onChange={(e) => setText(e.target.value)} className="!border-0 !bg-transparent !shadow-none" />
        {canSpeak && <button type="button" onClick={listen} aria-label="Speak" className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${listening ? "animate-pulse bg-danger text-white" : "bg-panel2 text-accent"}`}><Mic size={17} /></button>}
        <button className="btn shrink-0">Go</button>
      </form>
      {err && <p role="alert" className="mt-1 px-2 text-xs text-danger">{err}</p>}
      <div className="no-print mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Try asking">
        {["How much did I spend this month?", "EMI 5 lakh 9% 3 years", "Where can I cut spending?", "Add coffee 120"].map((c) => (
          <button key={c} type="button" onClick={() => route(c, false)} className="shrink-0 rounded-full border border-line bg-panel/60 px-3 py-1.5 text-xs font-semibold text-dim hover:border-accent hover:text-main">{c}</button>
        ))}
      </div>
    </div>
  );
}
