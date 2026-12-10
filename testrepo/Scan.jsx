import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createWorker } from "tesseract.js";
import { Camera, CheckCircle2, Download, FileText, ImagePlus, Loader2, Trash2, UploadCloud, Upload, Eye, RefreshCw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import Modal from "../components/Modal";
import { downloadFile, line } from "../reports";
import { downloadBlob, shrink, toDataUrl } from "../scan/image";
import { parseReceipt } from "../scan/parse";
import { deleteReceipt, listReceipts, putReceipt } from "../scan/receiptStore";
import { today, uid } from "../utils";

const MAX_MB = 15;
const HEAD = ["date", "type", "category", "amount", "method", "note"];
const csvRow = (f) => [line(...HEAD), line(f.date, f.type, f.category, f.amount, f.method, f.note)].join("\n");
const baseName = (n) => (n || "receipt").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").slice(0, 40) || "receipt";
const withCurrent = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);

function Thumb({ blob, url, alt, className }) {
  const src = useMemo(() => url || (blob ? URL.createObjectURL(blob) : ""), [blob, url]);
  useEffect(() => () => { if (!url && src) URL.revokeObjectURL(src); }, [src, url]);
  return src ? <img src={src} alt={alt} className={className} /> : null;
}

export default function Scan() {
  const { user, log } = useAuth();
  const { update, fmt } = useData();
  const { opts } = useOptions();
  const [queue, setQueue] = useState([]);
  const [lang, setLang] = useState("eng");
  const [saved, setSaved] = useState([]);
  const [dbErr, setDbErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState(null);
  const [view, setView] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const worker = useRef(null), progressFn = useRef(() => {}), running = useRef(false);
  const fileRef = useRef(), camRef = useRef(), restoreRef = useRef();
  const patch = useCallback((id, p) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...p } : i))), []);
  const setField = (id, k, v) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, formErr: "", fields: { ...i.fields, [k]: v, ...(k === "type" ? { category: "" } : {}) } } : i)));

  const refresh = useCallback(async () => {
    try { const l = await listReceipts(user.id); setSaved(l.sort((a, b) => b.createdAt.localeCompare(a.createdAt))); setDbErr(""); }
    catch { setDbErr("Saved receipts can't be stored in this browser mode (private browsing blocks it). Scanning still works."); }
  }, [user.id]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => () => { worker.current?.w.terminate(); }, []);

  async function getWorker(l) {
    if (worker.current?.lang === l) return worker.current.w;
    if (worker.current) await worker.current.w.terminate();
    const w = await createWorker(l, 1, { logger: (m) => { if (m.status === "recognizing text") progressFn.current(m.progress); } });
    worker.current = { lang: l, w };
    return w;
  }

  // Reads queued images one at a time.
  useEffect(() => {
    if (running.current) return;
    const next = queue.find((i) => i.status === "queued");
    if (!next) return;
    running.current = true;
    (async () => {
      try {
        patch(next.id, { status: "reading", progress: 0 });
        progressFn.current = (p) => patch(next.id, { progress: p });
        const w = await getWorker(lang);
        const blob = await shrink(next.file);
        const { data } = await w.recognize(blob);
        const p = parseReceipt(data.text, { expense: opts.expense, methods: opts.methods });
        patch(next.id, { status: "done", progress: 1, blob, text: data.text.trim(), confidence: Math.round(data.confidence), fields: { type: p.type, amount: p.amount === "" ? "" : String(p.amount), category: p.category, method: p.method, date: p.date || today(), note: p.merchant } });
        log("scan.extract", next.file.name);
      } catch {
        patch(next.id, { status: "error", error: "Couldn't read this image. Check your internet connection (the reading engine downloads on first use) and that the file is a JPG, PNG or WebP photo." });
      } finally { running.current = false; setQueue((q) => [...q]); }
    })();
  }, [queue, lang, opts, patch, log]);

  const addFiles = useCallback((files) => {
    const items = [], errs = [];
    [...files].forEach((f) => {
      if (!f.type.startsWith("image/")) return errs.push(`${f.name}: not an image`);
      if (f.size > MAX_MB * 1048576) return errs.push(`${f.name}: larger than ${MAX_MB} MB`);
      items.push({ id: uid(), file: f, url: URL.createObjectURL(f), status: "queued", progress: 0, keep: true });
    });
    setMsg(errs.length ? { ok: false, text: errs.join(" · ") } : null);
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  useEffect(() => {
    const onPaste = (e) => { const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/")); if (files.length) addFiles(files); };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const removeItem = (it) => { URL.revokeObjectURL(it.url); setQueue((q) => q.filter((i) => i.id !== it.id)); };

  const saveItem = async (it) => {
    const f = it.fields, amount = parseFloat(f.amount);
    if (!(amount > 0)) return patch(it.id, { formErr: "Enter an amount greater than zero." });
    if (!f.category || !f.method) return patch(it.id, { formErr: "Choose a category and payment method." });
    const txId = uid(), receiptId = it.keep ? uid() : null;
    update((d) => ({ ...d, tx: [...d.tx, { id: txId, type: f.type, amount, category: f.category, method: f.method, date: f.date, note: f.note.trim().slice(0, 60), ...(receiptId ? { receiptId } : {}) }] }));
    log("scan.save", `${f.type} ${f.category} ${fmt(amount)} on ${f.date}`);
    patch(it.id, { status: "saved", formErr: "" });
    if (receiptId) {
      try { await putReceipt({ id: receiptId, userId: user.id, name: it.file.name, type: it.blob.type || "image/jpeg", blob: it.blob, createdAt: new Date().toISOString(), text: it.text, confidence: it.confidence, fields: { ...f, amount }, txId }); await refresh(); }
      catch { patch(it.id, { formErr: "The transaction was saved, but the image couldn't be stored in this browser." }); }
    }
  };

  const delSaved = async (r) => {
    if (confirmDel !== r.id) { setConfirmDel(r.id); setTimeout(() => setConfirmDel(null), 4000); return; }
    await deleteReceipt(r.id); log("scan.delete", r.name); setConfirmDel(null); refresh();
  };

  const dlAll = () => { downloadFile(`finexpenser-receipts-${today()}.csv`, [line("receipt", ...HEAD, "confidence"), ...saved.map((r) => line(r.name, r.fields.date, r.fields.type, r.fields.category, r.fields.amount, r.fields.method, r.fields.note, r.confidence))].join("\n")); log("scan.export", `${saved.length} receipts as CSV`); };
  const backup = async () => {
    const receipts = await Promise.all(saved.map(async (r) => ({ id: r.id, name: r.name, type: r.type, createdAt: r.createdAt, text: r.text, confidence: r.confidence, fields: r.fields, txId: r.txId, image: await toDataUrl(r.blob) })));
    downloadFile(`finexpenser-receipts-backup-${today()}.json`, JSON.stringify({ app: "finexpenser-receipts", version: 1, exportedAt: new Date().toISOString(), receipts }), "application/json");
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
        <p className="text-sm text-dim">Upload a photo of a bill or a UPI payment screenshot. FinExpenser reads the amount, date, merchant, category and payment method. Review, then save it as a transaction.</p></div>

      <section className="card">
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
          className={`grid place-items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${drag ? "border-accent bg-accent/10" : "border-line bg-panel2/40"}`}>
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-accent"><UploadCloud size={26} /></span>
          <div><div className="font-bold">Drop images here</div><div className="text-sm text-dim">or paste a screenshot with Ctrl+V · JPG, PNG, WebP · up to {MAX_MB} MB each</div></div>
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn inline-flex items-center gap-1.5" onClick={() => fileRef.current.click()}><ImagePlus size={15} /> Upload images</button>
            <button className="ghost" onClick={() => camRef.current.click()}><Camera size={15} /> Take photo</button>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-label="Upload images" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Take photo" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-dim">
          <label className="flex items-center gap-2">Language<select value={lang} onChange={(e) => setLang(e.target.value)} className="!w-auto !py-1.5"><option value="eng">English</option><option value="eng+hin">English + Hindi</option></select></label>
          <span>Images are read in your browser and are not sent to any server. The reading engine downloads once from a CDN, so an internet connection is needed the first time.</span>
        </div>
        {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
      </section>

      {queue.map((it) => (
        <section key={it.id} className="card">
          <div className="flex gap-4">
            <Thumb url={it.url} alt={`Preview of ${it.file.name}`} className="h-32 w-24 shrink-0 rounded-xl border border-line object-cover sm:w-32" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2"><div className="truncate font-semibold">{it.file.name}</div><button className="rounded-lg p-1 text-dim hover:text-danger" aria-label="Remove" onClick={() => removeItem(it)}><Trash2 size={15} /></button></div>
              {it.status === "queued" && <p className="mt-2 text-sm text-dim">Waiting…</p>}
              {it.status === "reading" && (<div className="mt-2"><div className="flex items-center gap-2 text-sm text-dim"><Loader2 size={15} className="animate-spin" /> Reading text… {Math.round(it.progress * 100)}%</div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${it.progress * 100}%` }} /></div></div>)}
              {it.status === "error" && (<div className="mt-2"><p role="alert" className="text-sm text-danger">{it.error}</p><button className="ghost mt-2" onClick={() => patch(it.id, { status: "queued", error: "" })}><RefreshCw size={14} /> Try again</button></div>)}
              {it.status === "saved" && (<p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-ok"><CheckCircle2 size={16} /> Saved as a transaction{it.keep ? " with the image" : ""}.</p>)}
              {it.formErr && it.status === "saved" && <p role="alert" className="mt-1 text-sm text-warn">{it.formErr}</p>}
            </div>
          </div>

          {it.status === "done" && (
            <div className="mt-4 border-t border-line pt-4">
              {it.confidence < 60 && <p role="alert" className="mb-3 rounded-xl bg-warn/10 p-2.5 text-sm text-warn">Low confidence ({it.confidence}%). Please check every field against the image.</p>}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="lbl">Type<select value={it.fields.type} onChange={(e) => setField(it.id, "type", e.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
                <label className="lbl">Amount<input type="number" min="0.01" step="0.01" value={it.fields.amount} onChange={(e) => setField(it.id, "amount", e.target.value)} /></label>
                <label className="lbl">Date<input type="date" value={it.fields.date} onChange={(e) => setField(it.id, "date", e.target.value)} /></label>
                <label className="lbl">Category<select value={it.fields.category} onChange={(e) => setField(it.id, "category", e.target.value)}><option value="">Select…</option>{withCurrent(opts[it.fields.type === "income" ? "income" : "expense"], it.fields.category).map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="lbl">Payment method<select value={it.fields.method} onChange={(e) => setField(it.id, "method", e.target.value)}><option value="">Select…</option>{withCurrent(opts.methods, it.fields.method).map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="lbl">Merchant / note<input maxLength={60} value={it.fields.note} onChange={(e) => setField(it.id, "note", e.target.value)} /></label>
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={it.keep} onChange={(e) => patch(it.id, { keep: e.target.checked })} /> Keep the image in Saved receipts</label>
              {it.formErr && <p role="alert" className="mt-2 text-sm text-danger">{it.formErr}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn" onClick={() => saveItem(it)}>Save as transaction</button>
                <button className="ghost" onClick={() => downloadBlob(`${baseName(it.file.name)}.jpg`, it.blob)}><Download size={14} /> Image</button>
                <button className="ghost" onClick={() => downloadFile(`${baseName(it.file.name)}-data.csv`, csvRow(it.fields))}><Download size={14} /> Data (CSV)</button>
                <button className="ghost" onClick={() => downloadFile(`${baseName(it.file.name)}-text.txt`, it.text, "text/plain;charset=utf-8")}><FileText size={14} /> Text</button>
              </div>
              <details className="mt-3 text-sm"><summary className="cursor-pointer text-dim">Show extracted text</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-panel2 p-3 text-xs">{it.text || "(nothing readable)"}</pre></details>
            </div>
          )}
        </section>
      ))}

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
                  <button className="ghost !px-2" onClick={() => setView(r)}><Eye size={13} /></button>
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
