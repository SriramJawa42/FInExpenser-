import { useState } from "react";
import { Mic, Sparkles } from "lucide-react";
import { useData } from "../useData";
import { useOptions } from "../options";
import { isNative } from "../native";
import { parseQuick } from "../scan/quick";

// Type or speak a short phrase such as "Coffee 120" or "Uber 180 yesterday". The result opens in the Add form to confirm.
export default function QuickAdd({ onParsed }) {
  const { data } = useData();
  const { opts } = useOptions();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [listening, setListening] = useState(false);
  const SR = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

  const submit = (e) => {
    e.preventDefault();
    const q = parseQuick(text, { expense: opts.expense, income: opts.income, methods: opts.methods, merchantMap: data.merchantMap || {} });
    if (!q || !(q.amount > 0)) return setErr('Include an amount, for example: Coffee 120');
    setErr(""); setText(""); onParsed(q);
  };
  const listen = () => {
    if (!SR) return;
    const r = new SR();
    r.lang = navigator.language || "en-IN"; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => { setText(e.results[0][0].transcript); setErr(""); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setErr("Couldn't hear that. Try again or type it."); };
    setListening(true); r.start();
  };
  return (
    <div className="mb-4">
      <form onSubmit={submit} className="flex items-center gap-2 rounded-2xl border border-line bg-panel p-2">
        <Sparkles size={16} className="ml-2 shrink-0 text-accent" />
        <input aria-label="Quick add" placeholder='Quick add: "Coffee 120" or "Uber 180 yesterday"' value={text} onChange={(e) => setText(e.target.value)} className="!border-0 !bg-transparent !shadow-none" />
        {SR && <button type="button" onClick={listen} aria-label="Speak" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${listening ? "animate-pulse bg-danger text-app" : "bg-panel2 text-accent"}`}><Mic size={16} /></button>}
        <button className="btn shrink-0">Add</button>
      </form>
      {err && <p role="alert" className="mt-1 px-2 text-xs text-danger">{err}</p>}
      {!SR && isNative() && <p className="mt-1 px-2 text-xs text-dim">Tip: tap the microphone on your keyboard to speak your expense.</p>}
    </div>
  );
}
