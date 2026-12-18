// Adds camera, microphone and fingerprint permissions and the Google sign-in return link to the generated Android project (run after `npx cap add android`).
import fs from "node:fs";
import path from "node:path";

const file = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(file)) { console.error("Android project not found. Run: npx cap add android"); process.exit(1); }
let xml = fs.readFileSync(file, "utf8");
for (const line of ['<uses-permission android:name="android.permission.CAMERA" />', '<uses-feature android:name="android.hardware.camera" android:required="false" />', '<uses-permission android:name="android.permission.RECORD_AUDIO" />', '<uses-permission android:name="android.permission.USE_BIOMETRIC" />', '<uses-permission android:name="android.permission.USE_FINGERPRINT" />']) {
  const name = line.match(/android:name="([^"]+)"/)[1];
  if (!xml.includes(name)) xml = xml.replace("<application", `${line}\n    <application`);
}

// Android 11+: the app must declare that it talks to the speech recogniser or voice input finds no engine.
if (!xml.includes("android.speech.RecognitionService")) xml = xml.replace("<application", `<queries>\n        <intent><action android:name="android.speech.RecognitionService" /></intent>\n    </queries>\n    <application`);

// Google sign-in returns to the app through a link whose scheme is derived from the client ID.
let clientId = "";
try { clientId = String(JSON.parse(fs.readFileSync("google.config.json", "utf8")).clientId || "").trim(); } catch { /* none */ }
if (/\.apps\.googleusercontent\.com$/.test(clientId)) {
  const scheme = "com.googleusercontent.apps." + clientId.replace(".apps.googleusercontent.com", "");
  if (!xml.includes(scheme)) {
    const filter = `<intent-filter>\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="${scheme}" />\n            </intent-filter>\n        </activity>`;
    xml = xml.replace("</activity>", filter);
  }
  console.log("Google sign-in link added:", scheme);
} else console.log("google.config.json has no client ID yet: Gmail sync will show a setup message.");
fs.writeFileSync(file, xml);
console.log("AndroidManifest.xml updated");
