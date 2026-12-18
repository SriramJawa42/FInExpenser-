// Fingerprint / face unlock. Android app: the system BiometricPrompt. Browser: WebAuthn platform authenticator.
// Enrolment is per user and per device. Nothing secret is stored: the fingerprint only gates the sign-in on this device.
import { isNative } from "../native";

const KEY = "finexpenser:bio";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };

export const bioEnabledFor = (uid) => !!uid && !!read().users?.[uid];
export const bioLastUser = () => { const r = read(); return r.last && r.users?.[r.last] ? r.last : Object.keys(r.users || {})[0] || null; };
export const bioAnyEnrolled = () => !!bioLastUser();

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function bioAvailable() {
  try {
    if (isNative()) {
      const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
      const r = await BiometricAuth.checkBiometry();
      return !!r.isAvailable;
    }
    return !!(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  } catch { return false; }
}

const nativeError = (e) => {
  const c = String(e?.code || "");
  if (/userCancel|systemCancel|appCancel/i.test(c)) return "cancelled";
  if (/lockout/i.test(c)) return "Too many wrong attempts. Wait a moment, or sign in with your password.";
  if (/notEnrolled|biometryNotEnrolled/i.test(c)) return "No fingerprint is set up on this phone. Add one in Android Settings > Security.";
  if (/notAvailable|noDevice/i.test(c)) return "Fingerprint is not available on this device.";
  return "Fingerprint was not recognised.";
};

// Ask the person to prove who they are. Resolves { ok } or { ok:false, error } (error "cancelled" means they backed out).
export async function bioVerify(uid, reason = "Unlock SpendSense") {
  try {
    if (isNative()) {
      const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
      await BiometricAuth.authenticate({ reason, cancelTitle: "Cancel", allowDeviceCredential: false, androidTitle: "SpendSense", androidSubtitle: reason, androidConfirmationRequired: false });
      return { ok: true };
    }
    const cred = read().users?.[uid]?.cred;
    if (!cred) return { ok: false, error: "Fingerprint is not set up for this account." };
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id: unb64(cred) }], userVerification: "required", timeout: 60000 } });
    return { ok: true };
  } catch (e) {
    if (isNative()) return { ok: false, error: nativeError(e) };
    return { ok: false, error: e?.name === "NotAllowedError" ? "cancelled" : "Fingerprint was not recognised." };
  }
}

export async function bioEnable(user) {
  if (!(await bioAvailable())) return { ok: false, error: isNative() ? "No fingerprint is set up on this phone. Add one in Android Settings > Security first." : "This browser or device has no fingerprint or screen-lock sign-in." };
  let cred = null;
  if (!isNative()) {
    try {
      const c = await navigator.credentials.create({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "SpendSense" },
        user: { id: new TextEncoder().encode(user.id), name: user.username, displayName: user.name },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000 } });
      cred = b64(c.rawId);
    } catch (e) { return { ok: false, error: e?.name === "NotAllowedError" ? "cancelled" : "Could not set up fingerprint." }; }
  } else {
    const v = await bioVerify(user.id, "Confirm your fingerprint to turn this on");
    if (!v.ok) return v;
  }
  const r = read();
  write({ ...r, last: user.id, users: { ...(r.users || {}), [user.id]: { cred, at: Date.now() } } });
  return { ok: true };
}

export function bioDisable(uid) {
  const r = read(); const users = { ...(r.users || {}) }; delete users[uid];
  write({ ...r, users, last: r.last === uid ? Object.keys(users)[0] || null : r.last });
}
export const bioRemember = (uid) => { const r = read(); if (r.users?.[uid]) write({ ...r, last: uid }); };
