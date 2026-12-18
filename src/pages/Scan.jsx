import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createWorker } from "tesseract.js";
import { AlertTriangle, Camera, CheckCircle2, Download, Eye, FileText, ImagePlus, Loader2, RefreshCw, RotateCw, Sparkles, Trash2, Upload, UploadCloud } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import { downloadFile, line } from "../reports";
import { downloadBlob, enhance, shrink, toDataUrl } from "../scan/image";
import { parseReceipt } from "../scan/parse";
import { LANGS, getScanLang, langName, ocrCode, setScanLang } from "../scan/langs";
import { askScan, getConfig, saveConfig, serverPossible } from "../advisor/service";
import { deleteReceipt, listReceipts, putReceipt } from "../scan/receiptStore";
import { today, uid } from "../utils";

const MAX_MB = 15;
const HEAD = ["date", "type", "category", "amount", "method", "note"];
const csvRow = (f) => [line(...HEAD), line(f.date, f.type, f.category, f.amount, f.method, f.note)].join("\n");
const baseName = (n) => (n || "receipt").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").slice(0, 40) || "receipt";
const withCurrent = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);
const merchantKey = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 24);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
const score = (r, p) => r.confidence + (p.amount !== "" ? 40 : 0) + (p.date ? 10 : 0);

function Thumb({ blob, url, alt, className, style }) {
  const src = useMemo(() => url || (blob ? URL.createObjectURL(blob) : ""), [blob, url]);
  useEffect(() => () => { if (!url && src) URL.revokeObjectURL(src); }, [src, url]);
  return src ? <img src={src} alt={alt} className={className} style={style} /> : null;
}

function Confidence({ value }) {
  const tone = value >= 80 ? "bg-ok/15 text-ok" : value >= 60 ? "bg-warn/15 text-warn" : "bg-danger/15 text-danger";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{value >= 80 ? "Clear" : value >= 60 ? "Fair" : "Unclear"} · {value}%</span>;
}

export default function Scan() {
  const { user, log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const [queue, setQueue] = useState([]);
  const [lang, setLang] = useState(getScanLang);
  const [aiMode, setAiMode] = useState(() => !!getConfig().scanAI);
  const [paste, setPaste] = useState("");
  const [saved, setSaved] = useState([]);
  const [dbErr, setDbErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState(null);
  const [view, setView] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [engine, setEngine] = useState("checking");
  const worker = useRef(null), progressFn = useRef(() => {}), running = useRef(false), local = useRef(null);
  const dataRef = useRef(data); dataRef.current = data;
  const fileRef = useRef(), camRef = useRef(), restoreRef = useRef();
  const patch = useCallback((id, p) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...p } : i))), []);
  const setField = (id, k, v) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, formErr: "", fields: { ...i.fields, [k]: v, ...(k === "type" ? { category: "" } : {}) } } : i)));

  const refresh = useCallback(async () => {
    try { const l = await listReceipts(user.id); setSaved(l.sort((a, b) => b.createdAt.localeCompare(a.createdAt))); setDbErr(""); }
    catch { setDbErr("Saved receipts can't be stored in this browser mode (private browsing blocks it). Scanning still works."); }
  }, [user.id]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => () => { worker.current?.w.terminate(); }, []);

  // Is the offline engine bundled with this build?
  useEffect(() => {
    fetch("/ocr/status.json").then((r) => r.json()).then((s) => {
      const ok = s.worker && s.core && s.eng;
      if (ok) { const b = window.location.origin; local.current = { worker: `${b}/ocr/worker.min.js`, core: `${b}/ocr/`, lang: `${b}/ocr/lang` }; }
      setEngine(ok ? "offline" : "online");
    }).catch(() => setEngine("online"));
  }, []);

  async function getWorker(l) {
    if (worker.current?.lang === l) return worker.current.w;
    if (worker.current) { await worker.current.w.terminate().catch(() => {}); worker.current = null; }
    const logger = (m) => { if (m.status === "recognizing text") progressFn.current(m.progress); };
    let w = null;
    if (l === "eng" && local.current) {
      try { w = await withTimeout(createWorker(l, 1, { logger, workerPath: local.current.worker, corePath: local.current.core, langPath: local.current.lang, gzip: true }), 30000); }
      catch { w = null; local.current = null; setEngine("online"); }
    }
    if (!w) w = await createWorker(l, 1, { logger });
    worker.current = { lang: l, w };
    return w;
  }

  const readText = async (w, blob) => { const { data: d } = await w.recognize(blob); return { text: d.text || "", confidence: Math.round(d.confidence || 0) }; };

  // Reads queued images one at a time: normal pass first, then an enhanced black-and-white pass if the first one is weak.
  useEffect(() => {
    if (running.current) return;
    const next = queue.find((i) => i.status === "queued");
    if (!next) return;
    running.current = true;
    (async () => {
      try {
        patch(next.id, { status: "reading", progress: 0, stage: "Preparing image…" });
        const color = await shrink(next.file, 2000, 0.92, next.rotation || 0);
        let aiNote = "";
        const cfg = getConfig();
        if (aiMode && cfg.scanAI) {
          if (!serverPossible(cfg)) aiNote = "AI reading needs a server address (Advisor settings). This was read on your device.";
          else {
            patch(next.id, { stage: "Reading with AI…" });
            const dataUrl = await toDataUrl(await shrink(color, 1600, 0.8));
            const res = await askScan({ image: dataUrl, language: langName(lang), expenseCategories: opts.expense, incomeCategories: opts.income, methods: opts.methods, currency: dataRef.current.currency }, cfg);
            if (res.ok) {
              const f = res.fields, mem = dataRef.current.merchantMap?.[merchantKey(f.note)];
              patch(next.id, { status: "done", progress: 1, stage: "", blob: color, text: res.text || "", confidence: f.confidence === "high" ? 95 : f.confidence === "medium" ? 75 : 50, pass: "ai", amounts: [f.amount], items: res.items || [], original: res.original,
                fields: { type: f.type, amount: String(f.amount), category: mem?.category || f.category, method: mem?.method || f.method, date: f.date || today(), note: f.note } });
              log("scan.extract", `${next.file.name} (ai)`);
              return;
            }
            aiNote = res.blocked ? "That image doesn't look like a receipt or payment record. Check it, or enter the details yourself." : "AI reading wasn't available, so this was read on your device.";
          }
        }
        const w = await getWorker(ocrCode(lang));
        progressFn.current = (p) => patch(next.id, { progress: p });
        const ps = { expense: opts.expense, methods: opts.methods };
        let best = null, pass = "standard";
        if (!next.forceBw) {
          patch(next.id, { stage: "Reading text…" });
          const gray = await enhance(color, "gray").catch(() => color);
          const r = await readText(w, gray);
          best = { r, p: parseReceipt(r.text, ps) };
        }
        if (!best || best.r.confidence < 65 || best.p.amount === "") {
          patch(next.id, { stage: "Improving the scan…", progress: 0 });
          try {
            const bw = await enhance(color, "bw");
            const r2 = await readText(w, bw);
            const p2 = parseReceipt(r2.text, ps);
            if (!best || score(r2, p2) > score(best.r, best.p)) { best = { r: r2, p: p2 }; pass = "enhanced"; }
          } catch { /* keep the first pass */ }
        }
        const { r, p } = best;
        const mem = dataRef.current.merchantMap?.[merchantKey(p.merchant)];
        patch(next.id, {
          status: "done", progress: 1, stage: "", blob: color, text: r.text.trim(), confidence: r.confidence, pass, aiNote, amounts: p.amounts, items: p.items,
          fields: { type: p.type, amount: p.amount === "" ? "" : String(p.amount), category: mem?.category || p.category, method: mem?.method || p.method, date: p.date || today(), note: p.merchant },
        });
        log("scan.extract", `${next.file.name} (${pass})`);
      } catch {
        patch(next.id, { status: "error", stage: "", error: "Couldn't read this image. Check that it's a JPG, PNG or WebP photo. If this is the first scan, an internet connection is needed to download the reading engine." });
      } finally { running.current = false; setQueue((q) => [...q]); }
    })();
  }, [queue, lang, aiMode, opts, patch, log]);

  const addFiles = useCallback((files) => {
    const items = [], errs = [];
    [...files].forEach((f) => {
      if (!f.type.startsWith("image/")) return errs.push(`${f.name}: not an image`);
      if (f.size > MAX_MB * 1048576) return errs.push(`${f.name}: larger than ${MAX_MB} MB`);
      items.push({ id: uid(), file: f, url: URL.createObjectURL(f), status: "queued", progress: 0, keep: true, rotation: 0 });
    });
    setMsg(errs.length ? { ok: false, text: errs.join(" · ") } : null);
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  useEffect(() => {
    const onPaste = (e) => { const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/")); if (files.length) addFiles(files); };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const addText = () => {
    const t = paste.trim(); if (!t) return;
    const p = parseReceipt(t, { expense: opts.expense, methods: opts.methods });
    const mem = dataRef.current.merchantMap?.[merchantKey(p.merchant)];
    setQueue((q) => [...q, { id: uid(), file: { name: "Pasted message" }, url: "", status: "done", keep: false, progress: 1, pass: "text", text: t, confidence: 100, amounts: p.amounts, items: p.items,
      fields: { type: p.type, amount: p.amount === "" ? "" : String(p.amount), category: mem?.category || p.category, method: mem?.method || p.method, date: p.date || today(), note: p.merchant } }]);
    setPaste("");
  };
  const removeItem = (it) => { URL.revokeObjectURL(it.url); setQueue((q) => q.filter((i) => i.id !== it.id)); };
  const rescan = (it, extra = {}) => patch(it.id, { status: "queued", error: "", formErr: "", ...extra });
  const isDup = (f) => { const a = parseFloat(f.amount); return a > 0 && data.tx.find((x) => x.date === f.date && x.type === f.type && Math.abs(x.amount - a) < 0.01); };

  const saveItem = async (it, quiet) => {
    const f = it.fields, amount = parseFloat(f.amount);
    if (!(amount > 0)) { patch(it.id, { formErr: "Enter an amount greater than zero." }); return false; }
    if (!f.category || !f.method) { patch(it.id, { formErr: "Choose a category and payment method." }); return false; }
    const txId = uid(), receiptId = it.keep ? uid() : null, key = merchantKey(f.note);
    const t = { id: txId, type: f.type, amount, category: f.category, method: f.method, date: f.date, note: f.note.trim().slice(0, 60), ...(receiptId ? { receiptId } : {}) };
    update((d) => ({ ...d, tx: [...d.tx, t], ...(key.length >= 3 ? { merchantMap: { ...(d.merchantMap || {}), [key]: { category: f.category, method: f.method } } } : {}) }));
    log("scan.save", `${f.type} ${f.category} ${fmt(amount)} on ${f.date}`);
    patch(it.id, { status: "saved", formErr: "" });
    if (receiptId) {
      try { await putReceipt({ id: receiptId, userId: user.id, name: it.file.name, type: it.blob.type || "image/jpeg", blob: it.blob, createdAt: new Date().toISOString(), text: it.text, confidence: it.confidence, fields: { ...f, amount }, txId }); await refresh(); }
      catch { patch(it.id, { formErr: "The transaction was saved, but the image couldn't be stored in this browser." }); }
    }
    if (!quiet) toast({ text: `Saved ${f.category} ${fmt(amount)}`, actionLabel: "Undo", onAction: async () => { update((d) => ({ ...d, tx: d.tx.filter((x) => x.id !== txId) })); if (receiptId) { await deleteReceipt(receiptId).catch(() => {}); refresh(); } patch(it.id, { status: "done" }); log("scan.undo", f.category); } });
    return true;
  };

  const ready = queue.filter((i) => i.status === "done");
  const saveAll = async () => { let n = 0; for (const it of ready) if (await saveItem(it, true)) n++; if (n) toast({ text: `Saved ${n} transaction${n > 1 ? "s" : ""}` }); };

  const delSaved = async (r) => {
    if (confirmDel !== r.id) { setConfirmDel(r.id); setTimeout(() => setConfirmDel(null), 4000); return; }
    await deleteReceipt(r.id); log("scan.delete", r.name); setConfirmDel(null); refresh();
  };
  const dlAll = () => { downloadFile(`spendsense-receipts-${today()}.csv`, [line("receipt", ...HEAD, "confidence"), ...saved.map((r) => line(r.name, r.fields.date, r.fields.type, r.fields.category, r.fields.amount, r.fields.method, r.fields.note, r.confidence))].join("\n")); log("scan.export", `${saved.length} receipts as CSV`); };
  const backup = async () => {
    const receipts = await Promise.all(saved.map(async (r) => ({ id: r.id, name: r.name, type: r.type, createdAt: r.createdAt, text: r.text, confidence: r.confidence, fields: r.fields, txId: r.txId, image: await toDataUrl(r.blob) })));
    downloadFile(`spendsense-receipts-backup-${today()}.json`, JSON.stringify({ app: "finexpenser-receipts", version: 1, exportedAt: new Date().toISOString(), receipts }), "application/json");
    log("scan.backup", `${receipts.length} receipts with images`);
  };
  const restore = async (e) => {
    const file = e.target.files?.[0]; if (!file) return; e.target.value = "";
    try {
      const j = JSON.parse(await file.text());
      if (j.app !== "finexpenser-receipts" || !Array.isArray(j.receipts)) throw new Error("shape");
      const have = new Set(saved.map((r) => r.id)); let n = 0;
      for (const r of j.receipts) {
        if (!r || !r.id || have.has(String(r.id)) || typeof r.image !== "string" || !r.image.startsWith("data:image/")) continue;
        const blob = await (await fetch(r.image)).blob();
        await putReceipt({ id: String(r.id), userId: user.id, name: String(r.name || "receipt"), type: blob.type, blob, createdAt: String(r.createdAt || new Date().toISOString()), text: String(r.text || ""), confidence: Number(r.confidence) || 0, fields: r.fields && typeof r.fields === "object" ? r.fields : {}, txId: r.txId || null });
        n++;
      }
      await refresh(); log("scan.restore", `${n} receipts restored`); setMsg({ ok: true, text: `${n} receipt${n === 1 ? "" : "s"} restored.` });
    } catch { setMsg({ ok: false, text: "That file isn't a valid receipts backup." }); }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4"><div className="eyebrow">Scan</div><h2 className="text-2xl font-extrabold">Scan receipts & screenshots</h2>
        <p className="text-sm text-dim">Photograph a bill or upload a UPI payment screenshot. SpendSense reads the amount, date, merchant, category and payment method. Check the details, then save.</p></div>

      <section className="card">
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
          className={`grid place-items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${drag ? "border-accent bg-accent/10" : "border-line bg-panel2/40"}`}>
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-accent"><UploadCloud size={26} /></span>
          <div><div className="font-bold">Drop images here</div><div className="text-sm text-dim">or paste a screenshot (Ctrl+V) · JPG, PNG, WebP · up to {MAX_MB} MB each</div></div>
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn inline-flex items-center gap-1.5" onClick={() => camRef.current.click()}><Camera size={15} /> Take photo</button>
            <button className="ghost" onClick={() => fileRef.current.click()}><ImagePlus size={15} /> Upload images</button>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-label="Upload images" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Take photo" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </div>
          <p className="max-w-md text-xs text-dim">Tips: lay the receipt flat, fill the frame, use good light and avoid shadows. If the text is sideways, use Rotate after the scan.</p>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-dim">
          <label className="flex items-center gap-2">Language<select value={lang} onChange={(e) => { setLang(e.target.value); setScanLang(e.target.value); }} className="!w-auto !py-1.5">{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${engine === "offline" && lang === "eng" ? "bg-ok/15 text-ok" : "bg-panel2"}`}>{lang !== "eng" ? "Language pack downloads once (internet)" : engine === "offline" ? "Works offline" : engine === "online" ? "Needs internet on first use" : "Checking…"}</span>
        </div>
        <div className="mt-3 rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><div className="text-sm font-semibold">Reading method</div><div className="text-xs text-dim">{aiMode ? "AI reads photos, handwriting and any language more accurately. The image is sent to your SpendSense server and Anthropic." : "Images are read on your device and are never sent to a server."}</div></div>
            <div className="flex rounded-xl border border-line bg-panel2 p-1">
              <button className={`pill ${!aiMode ? "pill-on" : ""}`} onClick={() => { setAiMode(false); saveConfig({ ...getConfig(), scanAI: false }); }}>On this device</button>
              <button className={`pill ${aiMode ? "pill-on" : ""}`} onClick={() => { setAiMode(true); saveConfig({ ...getConfig(), scanAI: true }); }}>AI reading</button>
            </div>
          </div>
        </div>
        {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
      </section>

      <section className="card">
        <h3 className="mb-1 font-bold">Paste a bank or UPI message</h3>
        <p className="mb-2 text-xs text-dim">SpendSense never reads your messages. Copy one yourself and paste it here.</p>
        <textarea aria-label="Pasted message" rows={3} maxLength={1200} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Rs 450.00 debited from a/c XX1234 on 05-12-2026 to SWIGGY via UPI" className="w-full" />
        <button className="btn mt-2" disabled={!paste.trim()} onClick={addText}>Read message</button>
      </section>

      {ready.length > 1 && <div className="mb-4 flex items-center justify-between rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3"><span className="text-sm font-semibold">{ready.length} receipts ready to save</span><button className="btn" onClick={saveAll}>Save all</button></div>}

      {queue.map((it) => {
        const dup = it.status === "done" ? isDup(it.fields) : null;
        return (
          <section key={it.id} className="card">
            <div className="flex gap-4">
              {it.url && <Thumb url={it.url} alt={`Preview of ${it.file.name}`} className="h-32 w-24 shrink-0 rounded-xl border border-line object-cover sm:w-32" style={{ transform: `rotate(${it.rotation || 0}deg)` }} />}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2"><div className="truncate font-semibold">{it.file.name}</div><button className="rounded-lg p-1 text-dim hover:text-danger" aria-label="Remove" onClick={() => removeItem(it)}><Trash2 size={15} /></button></div>
                {it.status === "queued" && <p className="mt-2 text-sm text-dim">Waiting…</p>}
                {it.status === "reading" && (<div className="mt-2"><div className="flex items-center gap-2 text-sm text-dim"><Loader2 size={15} className="animate-spin" /> {it.stage} {it.progress > 0 ? `${Math.round(it.progress * 100)}%` : ""}</div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.max(4, it.progress * 100)}%` }} /></div></div>)}
                {it.status === "error" && (<div className="mt-2"><p role="alert" className="text-sm text-danger">{it.error}</p><button className="ghost mt-2" onClick={() => rescan(it)}><RefreshCw size={14} /> Try again</button></div>)}
                {it.status === "saved" && (<p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-ok"><CheckCircle2 size={16} /> Saved as a transaction{it.keep ? " with the image" : ""}.</p>)}
                {it.status === "done" && (<div className="mt-2 flex flex-wrap items-center gap-2"><Confidence value={it.confidence} />{it.pass === "ai" && <span className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent"><Sparkles size={11} /> AI read</span>}{it.pass === "enhanced" && <span className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent"><Sparkles size={11} /> Enhanced scan</span>}</div>)}
                {it.formErr && it.status === "saved" && <p role="alert" className="mt-1 text-sm text-warn">{it.formErr}</p>}
                {it.aiNote && <p className="mt-2 text-xs text-warn">{it.aiNote}</p>}
                {it.original && it.original !== it.fields?.note && <p className="mt-1 text-xs text-dim">Original name: {it.original}</p>}
                {(it.status === "done" || it.status === "error") && it.pass !== "text" && <div className="mt-3 flex flex-wrap gap-2"><button className="ghost" onClick={() => rescan(it, { rotation: ((it.rotation || 0) + 90) % 360 })}><RotateCw size={14} /> Rotate and re-scan</button>{it.status === "done" && <button className="ghost" onClick={() => rescan(it, { forceBw: true })}><Sparkles size={14} /> Enhance and re-scan</button>}</div>}
              </div>
            </div>

            {it.status === "done" && (
              <div className="mt-4 border-t border-line pt-4">
                {it.confidence < 60 && <p role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-warn/10 p-2.5 text-sm text-warn"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> The text was hard to read. Check every field against the image, or try Rotate / Enhance.</p>}
                {dup && <p role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-warn/10 p-2.5 text-sm text-warn"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> Possible duplicate: you already have {fmt(dup.amount)} in {dup.category} on {dup.date}.</p>}
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="lbl">Type<select value={it.fields.type} onChange={(e) => setField(it.id, "type", e.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
                  <label className="lbl">Amount<input type="number" inputMode="decimal" min="0.01" step="0.01" value={it.fields.amount} onChange={(e) => setField(it.id, "amount", e.target.value)} className={it.fields.amount === "" ? "!border-warn" : ""} /></label>
                  <label className="lbl">Date<input type="date" value={it.fields.date} onChange={(e) => setField(it.id, "date", e.target.value)} /></label>
                  <label className="lbl">Category<select value={it.fields.category} onChange={(e) => setField(it.id, "category", e.target.value)} className={it.fields.category ? "" : "!border-warn"}><option value="">Select…</option>{withCurrent(opts[it.fields.type === "income" ? "income" : "expense"], it.fields.category).map((c) => <option key={c}>{c}</option>)}</select></label>
                  <label className="lbl">Payment method<select value={it.fields.method} onChange={(e) => setField(it.id, "method", e.target.value)} className={it.fields.method ? "" : "!border-warn"}><option value="">Select…</option>{withCurrent(opts.methods, it.fields.method).map((c) => <option key={c}>{c}</option>)}</select></label>
                  <label className="lbl">Merchant / note<input maxLength={60} value={it.fields.note} onChange={(e) => setField(it.id, "note", e.target.value)} /></label>
                </div>
                {it.amounts?.length > 1 && (
                  <div className="mt-3"><div className="mb-1 text-xs text-dim">Other amounts found. Tap one if the amount above is wrong:</div>
                    <div className="flex flex-wrap gap-1.5">{it.amounts.map((a) => <button key={a} type="button" onClick={() => setField(it.id, "amount", String(a))} className={`rounded-full border px-3 py-1 text-xs font-semibold ${Number(it.fields.amount) === a ? "border-accent bg-accent/15 text-accent" : "border-line text-dim hover:text-main"}`}>{fmt(a)}</button>)}</div></div>
                )}
                <label className={`mt-3 items-center gap-2 text-sm ${it.pass === "text" ? "hidden" : "flex"}`}><input type="checkbox" checked={it.keep} onChange={(e) => patch(it.id, { keep: e.target.checked })} /> Keep the image in Saved receipts</label>
                {it.formErr && <p role="alert" className="mt-2 text-sm text-danger">{it.formErr}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn" onClick={() => saveItem(it)}>Save as transaction</button>
                  {it.blob && <button className="ghost" onClick={() => downloadBlob(`${baseName(it.file.name)}.jpg`, it.blob)}><Download size={14} /> Image</button>}
                  <button className="ghost" onClick={() => downloadFile(`${baseName(it.file.name)}-data.csv`, csvRow(it.fields))}><Download size={14} /> Data (CSV)</button>
                  <button className="ghost" onClick={() => downloadFile(`${baseName(it.file.name)}-text.txt`, it.text, "text/plain;charset=utf-8")}><FileText size={14} /> Text</button>
                </div>
                {it.items?.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-dim">Items detected ({it.items.length})</summary><div className="mt-2 rounded-xl bg-panel2 p-3">{it.items.map((x, i) => <div key={i} className="flex justify-between py-0.5"><span>{x.name}</span><span>{fmt(x.amount)}</span></div>)}</div></details>}
                <details className="mt-2 text-sm"><summary className="cursor-pointer text-dim">Show extracted text</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-panel2 p-3 text-xs">{it.text || "(nothing readable)"}</pre></details>
              </div>
            )}
          </section>
        );
      })}

      <section className="card">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div><div className="eyebrow">Library</div><h3 className="text-xl font-bold">Saved receipts</h3></div>
          <div className="flex flex-wrap gap-2">
            <button className="ghost" disabled={!saved.length} onClick={dlAll}><Download size={14} /> Data (CSV)</button>
            <button className="ghost" disabled={!saved.length} onClick={backup}><Download size={14} /> Backup with images</button>
            <button className="ghost" onClick={() => restoreRef.current.click()}><Upload size={14} /> Restore backup</button>
            <input ref={restoreRef} type="file" accept=".json,application/json" className="hidden" aria-label="Restore receipts backup" onChange={restore} />
          </div>
        </div>
        {dbErr && <p role="alert" className="mb-2 text-sm text-warn">{dbErr}</p>}
        {!saved.length && !dbErr && <p className="rounded-2xl border border-dashed border-line p-6 text-center text-dim">No saved receipts yet. Scanned images you keep will appear here.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {saved.map((r) => (
            <div key={r.id} className="overflow-hidden rounded-2xl border border-line bg-panel2/40">
              <button className="block w-full" onClick={() => setView(r)} aria-label={`View ${r.name}`}><Thumb blob={r.blob} alt={r.name} className="h-36 w-full object-cover" /></button>
              <div className="p-3">
                <div className="truncate font-semibold">{String(r.fields.note || r.name)}</div>
                <div className="text-sm text-dim">{String(r.fields.date || "")} · {String(r.fields.category || "No category")}</div>
                <div className="font-bold">{r.fields.amount ? fmt(r.fields.amount) : "–"}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button className="ghost !px-2" aria-label="View" onClick={() => setView(r)}><Eye size={13} /></button>
                  <button className="ghost !px-2" aria-label="Download image" onClick={() => downloadBlob(`${baseName(r.name)}.jpg`, r.blob)}><Download size={13} /></button>
                  <button className="ghost !px-2" onClick={() => downloadFile(`${baseName(r.name)}-data.csv`, csvRow(r.fields))}>CSV</button>
                  <button className={`ghost !px-2 ${confirmDel === r.id ? "text-danger" : ""}`} aria-label="Delete receipt" onClick={() => delSaved(r)}><Trash2 size={13} />{confirmDel === r.id ? " Confirm" : ""}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {view && (
        <Modal title={String(view.fields.note || view.name)} wide onClose={() => setView(null)}>
          <Thumb blob={view.blob} alt={view.name} className="mx-auto max-h-[60vh] rounded-xl border border-line" />
          <p className="mt-3 text-sm text-dim">{String(view.fields.date || "")} · {String(view.fields.category || "")} · {String(view.fields.method || "")} · {view.fields.amount ? fmt(view.fields.amount) : ""}</p>
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-dim">Extracted text</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-panel2 p-3 text-xs">{view.text || "(none)"}</pre></details>
          <div className="mt-3 flex gap-2"><button className="ghost" onClick={() => downloadBlob(`${baseName(view.name)}.jpg`, view.blob)}><Download size={14} /> Image</button><button className="ghost" onClick={() => downloadFile(`${baseName(view.name)}-text.txt`, view.text || "", "text/plain;charset=utf-8")}><FileText size={14} /> Text</button></div>
        </Modal>
      )}
    </div>
  );
}
