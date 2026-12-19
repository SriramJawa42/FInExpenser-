import { useEffect, useRef, useState } from "react";
import { Calculator, Mic, Send, Settings, ShieldCheck, Sparkles, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { getAudit } from "../auth/store";
import { useData } from "../useData";
import { DISCLAIMER, MAX_LEN, REFUSALS, checkInput, checkOutput, checkSafety, redact } from "../../shared/guardrail";
import { answer, buildStats, quick, summaryForServer } from "./local";
import { askServer, getConfig, lockedFor, registerBlock, saveConfig, serverPossible } from "./service";
import { uid } from "../utils";
import { useOptions } from "../options";
import { appData, appGuide, draftAction } from "./appTools";
import { transactionIntent } from "./intent";
import { educational } from "./education";
import { listenOnce, speechSupported } from "../speech";
import { calculate, cardText } from "./calc";
import { askData } from "./data";
import { setSpeakPref, speak, speakPref, stopSpeaking } from "./voice";
import Logo from "../components/Logo";

// A calculator result: title, rows, optional note.
function CalcCard({ c }) {
  return (
    <div className="min-w-[220px]">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent"><Calculator size={13} /> {c.title}</div>
      <dl className="grid gap-1">
        {c.rows.map(([k, v], i) => <div key={i} className={`flex items-baseline justify-between gap-4 ${i === 0 ? "text-base" : "text-sm"}`}><dt className="text-dim">{k}</dt><dd className={`text-right font-bold ${i === 0 || /total|maturity|value|pay|result|each/i.test(k) ? "text-main" : ""}`}>{v}</dd></div>)}
      </dl>
      {c.note && <p className="mt-2 text-[11px] leading-snug text-dim">{c.note}</p>}
    </div>
  );
}
const SKILLS = [
  ["Ask about your money", "How much did I spend on food this month?"],
  ["Scientific calculator", "sqrt(144) + 2^3"],
  ["Finance calculator", "EMI for 5 lakh at 9% for 3 years"],
  ["Say it, we log it", "Add coffee 120"],
  ["Groups and accounts", "Show my group balances"],
  ["Plan and save", "Set monthly budget to 25000"],
];

const PROMPTS = {
  dashboard: ["How can I stay within my budget this month?", "Where can I cut my spending?", "How much should I save each month?"],
  insights: ["Which category should I reduce first?", "Give me a savings plan", "How can I spend less on my top category?"],
  scan: ["How can I keep track of small cash expenses?", "How do I spend less on shopping?"],
  tax: ["Which tax-saving options should I consider?", "Old or new regime: what should I think about?"],
  sip: ["How much should I invest each month?", "How do I pick an SIP amount I can keep up?"],
  loan: ["How can I repay my loan faster?", "Should I prepay my loan or invest?"],
  savings: ["FD or RD: how do I decide?", "How big should my emergency fund be?"],
  split: ["How can I split bills fairly and save money?"],
  tasks: ["Which money tasks should I do every month?"],
  settings: ["How should I set my monthly budget?"],
  records: ["Where is most of my money going?", "How can I spend less on small purchases?"],
  budgets: ["How should I set my category budgets?", "How do I stick to my budget?"],
  accounts: ["How should I split money across my accounts?", "How much should I keep in savings?"],
  scheduled: ["Which bills should I automate?", "How do I cut my subscriptions?"],
};
const QUICK = [["daily", "Daily average spending"], ["predict", "End of month prediction"], ["alert", "Overspending alert level"], ["saving", "Saving target suggestion"]];
const DEFAULT_PROMPTS = ["How can I save more money?", "How can I cut my spending?", "How do I build an emergency fund?"];
const ERR = {
  bad_code: "The access code is wrong. Ask an admin to check the Advisor settings.",
  rate_limited: "Too many questions for now.",
  not_configured: "The AI server has no key yet.",
};

export default function AdvisorLauncher({ page }) {
  const { user, can, log } = useAuth();
  const { data, fmt, update: updateData } = useData();
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState(getConfig);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("chat");
  const [mode, setMode] = useState("on-device");
  const [test, setTest] = useState("");
  const { opts } = useOptions();
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakOn, setSpeakOn] = useState(speakPref);
  useEffect(() => { speechSupported().then(setCanSpeak); }, []);
  const toggleSpeak = () => { const n = !speakOn; setSpeakOn(n); setSpeakPref(n); if (!n) stopSpeaking(); };
  const say = (t, spoken) => { if (spoken || speakOn) speak(t); };
  const listen = async () => {
    if (listening || busy) return;
    stopSpeaking(); setListening(true);
    const r = await listenOnce();
    setListening(false);
    if (r.text) ask(r.text, { spoken: true });
    else if (r.error) push({ role: "bot", kind: "blocked", text: r.error });
  };
  const pending = useRef(null), lastNumber = useRef(undefined), previousServer = useRef(""), lastData = useRef(""), usedActions = useRef(new Set()), asking = useRef(false);
  const result = (text, details = {}) => ({kind:details.kind||"answer",speak:text,msg:{role:"bot",kind:"answer",source:"on-device",text,...details}});
  const runTool = (q) => {
    const follow = lastData.current && /^(?:and\s+)?(?:today|yesterday|last week|this week|last month|this month|this year|(?:last|past) \d+ days?)\??$/i.test(q);
    const query = follow ? lastData.current.replace(/\b(?:today|yesterday|last week|this week|last month|this month|this year|(?:last|past) \d+ days?)\b/gi,"").trim()+" "+q : q;
    const action=draftAction(query,data,opts);
    if(action){pending.current=null;return result(action.type==="task"?`Add task “${action.text}”${action.due?" due "+action.due:""}?`:`Set ${action.type==="budget"?"your monthly budget":action.type==="catBudget"?"your "+action.category+" budget":"your savings target"} to ${fmt(action.amount)}?`,{action,kind:"confirm"});}
    const g=appGuide(query);
    if(g){pending.current=null;return result(g.text,{page:g.page});}
    if(pending.current){const draft=transactionIntent(q,opts,data,pending.current);pending.current=null;if(draft?.kind==="draft"){window.dispatchEvent(new CustomEvent("app:add",{detail:draft.prefill}));const p=draft.prefill;return result(`Draft ready: ${fmt(p.amount)} · ${p.note||p.category}. Review and tap Save.`);}}
    const c=calculate(query,fmt,lastNumber.current);
    if(c){pending.current=null;if(Number.isFinite(c.value))lastNumber.current=c.value;return {kind:"calc",speak:cardText(c),msg:{role:"bot",kind:"calc",source:"on-device",card:c,text:cardText(c)}};}
    const tx=transactionIntent(query,opts,data);
    if(tx?.kind==="draft"){
      pending.current=null;const p=tx.prefill;
      window.dispatchEvent(new CustomEvent("app:add",{detail:p}));
      return result(`I opened the Add form with ${fmt(p.amount)}${p.category?" · "+p.category:""}${p.note?" · "+p.note:""}. Review it and tap Save.`);
    }
    if(tx?.kind==="clarify"){pending.current=tx.pending||null;return result(tx.text);}
    const d=appData(query,data,user,fmt)||askData(query,data,fmt);
    if(d){pending.current=null;lastData.current=query;return result(d,{kind:"data"});}
    return null;
  };
  const confirmAction = (m, accept) => {
    if(usedActions.current.has(m.id))return; usedActions.current.add(m.id);
    if(accept){
      const a=m.action;
      updateData(d=>a.type==="task"?{...d,tasks:[...d.tasks,{id:uid(),list:d.taskLists.includes(a.list)?a.list:d.taskLists[0]||"To-Do",text:a.text,due:a.due,done:false}]}:a.type==="catBudget"?{...d,catBudgets:{...d.catBudgets,[a.category]:a.amount}}:{...d,[a.type]:a.amount});
      log("ai.confirm",a.type);
    }
    setMsgs(list=>list.map(x=>x.id===m.id?{...x,done:accept?"Saved":"Cancelled"}:x));
  };
  const clearChat=()=>{setMsgs([]);pending.current=null;lastData.current="";lastNumber.current=undefined;previousServer.current="";usedActions.current.clear();};
  const endRef = useRef(), inputRef = useRef(), askRef = useRef(), noted = useRef(false);
  const admin = can("ai:manage");

  const push = (m) => setMsgs((l) => [...l, { id: uid(), ...m }]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs, busy, open]);
  useEffect(() => { if (open && view === "chat") inputRef.current?.focus(); }, [open, view]);
  useEffect(() => {
    const onOpen = (e) => { setCfg(getConfig()); setOpen(true); setView("chat"); if (e.detail?.prompt) setTimeout(() => askRef.current?.(e.detail.prompt, { spoken: !!e.detail.spoken }), 50); };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("advisor:open", onOpen); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("advisor:open", onOpen); window.removeEventListener("keydown", onKey); };
  }, []);

  async function ask(raw, o = {}) {
    const q = String(raw ?? text).trim();
    if (asking.current || !q) return;
    push({role:"user",text:q.slice(0,MAX_LEN)}); setText("");
    const safety=checkSafety(q);
    if(!safety.ok){push({role:"bot",kind:"blocked",text:safety.message});log("ai.blocked",safety.category);if(["injection","harmful"].includes(safety.category))registerBlock();return;}
    const tool=runTool(safety.text);
    if(tool){setMode("on-device");push(tool.msg);say(tool.speak,o.spoken);log("ai.ask",`tool:${tool.kind}`);return;}
    const g=checkInput(q);
    if(!g.ok){push({role:"bot",kind:"blocked",text:g.message});log("ai.blocked",g.category);return;}
    if(g.intent==="greeting")return push({role:"bot",kind:"answer",text:"Hi! Ask me about maths, finance, your records, split groups, accounts, budgets, tasks or any SpendSense tool."});
    const known=educational(g.text);
    if(known){setMode("on-device");push({role:"bot",kind:"answer",source:"on-device",text:known});say(known,o.spoken);log("ai.ask","tool:education");return;}
    const stats=buildStats(data);
    let reply=null,source="on-device",note="";
    asking.current=true;setBusy(true);
    try{
      if(serverPossible(cfg)&&lockedFor()===0){
        const res=await askServer({question:g.text,previousQuestion:previousServer.current||undefined,page,summary:cfg.share?summaryForServer(stats):null},cfg);
        if(res.ok){reply=res.reply;source="ai";previousServer.current=g.text;}
        else if(res.blocked){
          if(res.category==="injection"||res.category==="harmful")registerBlock();
          push({role:"bot",kind:"blocked",text:res.message||REFUSALS.off_topic});log("ai.blocked",`server:${res.category}`);return;
        }else if(!noted.current){noted.current=true;note=`${ERR[res.error]||"Couldn't reach the AI server."} Local tools remain available.`;}
      }
      if(!reply){
        reply=educational(g.text);
        if(!reply&&/\b(?:budget|save|saving|spend|expense|debt|loan|emi|invest|sip|tax|insurance|income|interest|fd|rd|credit|emergency)\b/i.test(g.text))reply=answer(g.text,stats,fmt);
        if(reply&&/\b(invest\w*|sip|stocks?|mutual funds?|prepay|portfolio)\b/i.test(g.text))reply="I'm not a financial advisor. "+reply;
        if(!reply)reply="Tell me what you want to find or calculate. Try “coffee 120”, “my group balances”, “50/30/20 for salary 40000” or “sqrt(144)”. For open-ended questions and advanced symbolic maths, connect the AI server in settings.";
      }
      const out=checkOutput(reply);
      setMode(source);push({role:"bot",kind:"answer",source,note,advice:true,text:out.ok?out.text:REFUSALS.unavailable});
      say(out.ok?out.text:REFUSALS.unavailable,o.spoken);log("ai.ask",`${source}${g.redacted?" (sensitive data hidden)":""}`);
    }finally{asking.current=false;setBusy(false);}
  }
  askRef.current = ask;
  const quickAsk = (kind, label) => {
    push({ role: "user", text: label });
    push({ role: "bot", kind: "answer", source: "on-device", text: quick(kind, buildStats(data), fmt) });
    log("ai.ask", `quick:${kind}`);
  };

  const update = (patch) => { const n = { ...cfg, ...patch }; setCfg(n); saveConfig(n); };
  const runTest = async () => {
    setTest("Testing…");
    const r = await askServer({ question: "How can I save more money each month?", page: "settings", summary: null }, cfg);
    setTest(r.ok ? "Connected. The AI is answering." : r.error === "not_configured" ? "Server reached, but ANTHROPIC_API_KEY is not set on it." : r.error === "bad_code" ? "Server reached, but the access code is wrong." : r.blocked ? "Server reached (the test question was blocked unexpectedly)." : "Couldn't reach the server. Check the address.");
  };
  const blocked7d = getAudit().filter((e) => e.action === "ai.blocked" && Date.now() - new Date(e.at) < 7 * 864e5).length;

  if (!can("ai:use") || (!cfg.enabled && !admin)) return null;
  const chips = PROMPTS[page] || DEFAULT_PROMPTS;

  return (
    <>
      {!open && (
        <button onClick={() => { setCfg(getConfig()); setOpen(true); }} aria-label="Open finance advisor"
          className="no-print fixed bottom-28 right-4 z-40 flex items-center gap-2 rounded-full bg-gradient-to-br from-violet-500 via-indigo-500 to-teal-400 px-4 py-3 text-sm font-bold text-white shadow-xl shadow-indigo-500/40 md:bottom-6 md:right-6">
          <Sparkles size={18} /> <span className="hidden sm:inline">Ask AI</span>
        </button>
      )}
      {open && (
        <section role="dialog" aria-label="Finance advisor" className="no-print pop fixed inset-x-2 bottom-2 top-16 z-50 flex flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl md:inset-auto md:bottom-6 md:right-6 md:h-[620px] md:w-[400px]">
          <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2"><Logo size={32} />
              <div><div className="text-sm font-bold">SpendSense AI</div><div className="text-[11px] text-dim">{mode === "ai" ? "AI connected" : "Ask · Calculate · Speak"}</div></div></div>
            <div className="flex items-center gap-1">
              <button className={`rounded-lg p-2 hover:bg-panel2 ${speakOn ? "text-accent" : "text-dim"}`} aria-label={speakOn ? "Turn off spoken answers" : "Turn on spoken answers"} aria-pressed={speakOn} onClick={toggleSpeak}>{speakOn ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
              {msgs.length > 0 && view === "chat" && <button className="rounded-lg p-2 text-dim hover:bg-panel2" aria-label="Clear chat" onClick={clearChat} disabled={busy}><Trash2 size={16} /></button>}
              {admin && <button className={`rounded-lg p-2 hover:bg-panel2 ${view === "settings" ? "text-accent" : "text-dim"}`} aria-label="Advisor settings" onClick={() => setView(view === "chat" ? "settings" : "chat")}><Settings size={16} /></button>}
              <button className="rounded-lg p-2 text-dim hover:bg-panel2" aria-label="Close advisor" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
          </header>

          {view === "settings" ? (
            <div className="grid flex-1 content-start gap-3 overflow-y-auto p-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.enabled} onChange={(e) => update({ enabled: e.target.checked })} /> Advisor enabled for everyone on this device</label>
              <label className="lbl">Server address (optional if shared server is configured)<input placeholder="https://your-app.vercel.app" value={cfg.url} onChange={(e) => update({ url: e.target.value })} /></label>
              <label className="lbl">Access code (if set on the server)<input type="password" autoComplete="off" value={cfg.code} onChange={(e) => update({ code: e.target.value })} /></label>
              <div className="flex items-center gap-2"><button className="ghost" onClick={runTest}>Test connection</button><span className="text-xs text-dim">{test}</span></div>
              <p className="rounded-xl bg-panel2 p-3 text-xs text-dim">The AI key is stored only on the server, never in this app. Without a server the local calculator, app guide, record queries and confirmed drafts still work. Cloud AI uses the configured address or the shared server address on Android. Blocked requests in the last 7 days on this device: <b className="text-main">{blocked7d}</b>. See the Activity log for details.</p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2 border-b border-line bg-panel2/50 px-4 py-2 text-xs text-dim"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" /> Ask about maths, finance or any SpendSense tool. Local calculations and record lookups stay on-device. Cloud AI receives the typed question when connected. Changes require confirmation.</div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {msgs.length === 0 && (
                  <div>
                    <div className="mb-3 rounded-2xl bg-gradient-to-br from-violet-500/15 to-teal-400/10 p-3 text-sm">Hi {user.name.split(" ")[0]}! Ask a financial question, calculate something, review your records or tell me what you want to do.</div>
                    <div className="grid grid-cols-2 gap-2">{SKILLS.map(([t, ex]) => <button key={t} onClick={() => ask(ex)} className="rounded-2xl border border-line bg-panel2/60 p-3 text-left transition hover:border-accent/60"><div className="text-xs font-bold text-accent">{t}</div><div className="mt-1 text-xs text-dim">"{ex}"</div></button>)}</div>
                  </div>
                )}
                {msgs.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex"}>
                    <div className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "bg-accent text-app" : m.kind === "blocked" ? "border border-warn/40 bg-warn/10 text-warn" : "bg-panel2"}`}>
                      {m.kind === "blocked" && <ShieldCheck size={14} className="mb-0.5 mr-1 inline" />}{m.kind === "calc" ? <CalcCard c={m.card} /> : m.text}
                      {m.page && <button className="ghost mt-2" onClick={()=>{window.location.hash=m.page;setOpen(false);}}>Open screen</button>}
                      {m.action && <div className="mt-2 flex gap-2">{m.done?<span className="text-xs font-bold text-ok">{m.done}</span>:<><button className="btn" onClick={()=>confirmAction(m,true)}>Confirm</button><button className="ghost" onClick={()=>confirmAction(m,false)}>Cancel</button></>}</div>}
                      {m.note && <div className="mt-2 text-[11px] text-dim">{m.note}</div>}
                      {m.kind === "answer" && m.role === "bot" && (m.source !== "on-device" || m.advice) && <div className="mt-2 text-[10px] text-dim">{DISCLAIMER}</div>}
                    </div>
                  </div>
                ))}
                {busy && <div className="text-sm text-dim">Thinking…</div>}
                <div ref={endRef} />
              </div>
              <div className="flex gap-1.5 overflow-x-auto px-4 pb-2" aria-label="Instant insights">
                {QUICK.map(([k, l]) => <button key={k} disabled={busy} onClick={() => quickAsk(k, l)} className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-app">{l}</button>)}
              </div>
              <div className="flex gap-1.5 overflow-x-auto px-4 pb-2">
                {chips.map((c) => <button key={c} onClick={() => ask(c)} disabled={busy} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-dim hover:border-accent hover:text-main">{c}</button>)}
              </div>
              <label className="flex items-center gap-2 px-4 pb-2 text-[11px] text-dim"><input type="checkbox" checked={cfg.share} onChange={(e) => update({ share: e.target.checked })} /> Include spending totals in cloud AI questions (optional)</label>
              <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); ask(); }}>
                <input ref={inputRef} value={text} maxLength={MAX_LEN} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Listening…" : "Ask about money, maths or the app…"} aria-label="Your question" />
                {canSpeak && <button type="button" onClick={listen} aria-label="Speak your question" className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${listening ? "animate-pulse bg-danger text-white" : "bg-panel2 text-accent"}`}><Mic size={18} /></button>}
                <button className="btn !px-3" aria-label="Send" disabled={busy || !text.trim()}><Send size={16} /></button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}
