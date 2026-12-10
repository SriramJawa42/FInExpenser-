// Saving files: a normal download in the browser, or the Android share sheet inside the APK
// (Android's WebView can't download blob files by itself).
import { Capacitor } from "@capacitor/core";

export const isNative = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };

const toBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });

export async function saveFile(name, blob) {
  if (!isNative()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const r = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: Directory.Cache });
  await Share.share({ title: name, url: r.uri, dialogTitle: "Save or share" });
}
