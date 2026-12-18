import { saveFile } from "../native";

// Draw an image bitmap onto a canvas: optional rotation, downscale to `max`, upscale small images to at least `min`.
function draw(bmp, rotate, max, min) {
  let w = bmp.width, h = bmp.height;
  if (rotate % 180) [w, h] = [h, w];
  const long = Math.max(w, h);
  let scale = Math.min(1, max / long);
  if (long < min) scale = min / long;
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(bmp, (-bmp.width * scale) / 2, (-bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
  return c;
}
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));

// Colour image, rotated and capped in size. Used for storage and downloads.
export async function shrink(file, max = 2000, quality = 0.9, rotate = 0) {
  try {
    const bmp = await createImageBitmap(file);
    const c = draw(bmp, rotate, max, 0);
    if (bmp.close) bmp.close();
    return await toBlob(c, "image/jpeg", quality);
  } catch { return file; }
}

// Image prepared for reading text: grey, contrast stretched, optionally black and white (Otsu threshold).
export async function enhance(blob, mode = "gray") {
  const bmp = await createImageBitmap(blob);
  const c = draw(bmp, 0, 2400, 1400);
  if (bmp.close) bmp.close();
  const ctx = c.getContext("2d");
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data, n = c.width * c.height;
  const g = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0, j = 0; i < n; i++, j += 4) { const v = ((d[j] * 299 + d[j + 1] * 587 + d[j + 2] * 114) / 1000) | 0; g[i] = v; hist[v]++; }
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break; } }
  const span = Math.max(1, hi - lo), h2 = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const s = Math.min(255, Math.max(0, ((g[i] - lo) * 255 / span) | 0)); g[i] = s; h2[s]++; }
  let thr = 128;
  if (mode === "bw") {
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * h2[t];
    let sB = 0, wB = 0, best = 0;
    for (let t = 0; t < 256; t++) {
      wB += h2[t]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sB += t * h2[t];
      const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) { const v = mode === "bw" ? (g[i] > thr ? 255 : 0) : g[i]; d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return toBlob(c, mode === "bw" ? "image/png" : "image/jpeg", 0.92);
}

export const downloadBlob = (name, blob) => saveFile(name, blob);
export const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
