// Adds camera permission to the generated Android project (run after `npx cap add android`).
import fs from "node:fs";
import path from "node:path";

const file = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(file)) { console.error("Android project not found. Run: npx cap add android"); process.exit(1); }
let xml = fs.readFileSync(file, "utf8");
for (const line of ['<uses-permission android:name="android.permission.CAMERA" />', '<uses-feature android:name="android.hardware.camera" android:required="false" />']) {
  const name = line.match(/android:name="([^"]+)"/)[1];
  if (!xml.includes(name)) xml = xml.replace("<application", `${line}\n    <application`);
}
fs.writeFileSync(file, xml);
console.log("AndroidManifest.xml updated");
