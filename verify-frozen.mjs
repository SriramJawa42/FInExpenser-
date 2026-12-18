import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(path.join(root, "frozen-modules.json"), "utf8"));
let changed = 0;
for (const [file, hash] of Object.entries(manifest.files)) {
  let now;
  try { now = createHash("sha256").update(readFileSync(path.join(root, file))).digest("hex"); } catch { now = "MISSING"; }
  if (now !== hash) { changed++; console.log("CHANGED:", file); }
}
console.log(changed ? `${changed} frozen module(s) changed.` : `All ${Object.keys(manifest.files).length} frozen modules are unchanged.`);
process.exit(changed ? 1 : 0);
