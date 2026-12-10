// Copies the OCR engine into public/ocr so scanning works offline (needed for the APK).
// Never fails the build: if something is missing the app falls back to downloading the engine online.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = path.join(root, "node_modules");
const out = path.join(root, "public", "ocr");
fs.mkdirSync(path.join(out, "lang"), { recursive: true });
const status = { worker: false, core: false, eng: false };

try {
  const w = path.join(nm, "tesseract.js", "dist", "worker.min.js");
  if (fs.existsSync(w)) { fs.copyFileSync(w, path.join(out, "worker.min.js")); status.worker = true; }
} catch (e) { console.warn("OCR worker not copied:", e.message); }

try {
  const dir = path.join(nm, "tesseract.js-core");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^tesseract-core.*\.(js|wasm)$/.test(f)) : [];
  files.forEach((f) => fs.copyFileSync(path.join(dir, f), path.join(out, f)));
  status.core = files.some((f) => f.endsWith(".wasm.js")) && files.some((f) => f.endsWith(".wasm"));
} catch (e) { console.warn("OCR core not copied:", e.message); }

function find(dir, name, found = []) {
  if (!fs.existsSync(dir)) return found;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) find(p, name, found); else if (e.name === name) found.push(p);
  }
  return found;
}
try {
  const all = find(path.join(nm, "@tesseract.js-data", "eng"), "eng.traineddata.gz");
  const pick = ["4.0.0_best_int", "4.0.0_fast", "4.0.0"].map((k) => all.find((p) => p.includes(k))).find(Boolean) || all[0];
  if (pick) { fs.copyFileSync(pick, path.join(out, "lang", "eng.traineddata.gz")); status.eng = true; }
} catch (e) { console.warn("English language data not copied:", e.message); }

fs.writeFileSync(path.join(out, "status.json"), JSON.stringify(status));
console.log("OCR assets:", status, status.worker && status.core && status.eng ? "(offline scanning enabled)" : "(will download the engine online)");
