// Voice input. Android app: the phone's speech recogniser through a Capacitor plugin (the WebView has none).
// Browser: the Web Speech API (Chrome, Edge, Safari; needs HTTPS and microphone permission).
import { isNative } from "./native";

const webSR = () => (typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null);

export async function speechSupported() {
  if (isNative()) {
    try { const { SpeechRecognition } = await import("@capacitor-community/speech-recognition"); return !!(await SpeechRecognition.available()).available; } catch { return false; }
  }
  return !!webSR();
}

const MSG = {
  denied: "Microphone permission is off. Allow it for SpendSense in your phone or browser settings.",
  none: "I didn't hear anything. Tap the mic and try again.",
  network: "Voice needs an internet connection on this device. You can type it instead.",
  unavailable: "Voice input isn't available here. You can type it instead.",
  fail: "Couldn't hear that. Try again or type it.",
};

// Listens once and resolves { text } or { error }.
export async function listenOnce(lang = (typeof navigator !== "undefined" && navigator.language) || "en-IN") {
  if (isNative()) {
    try {
      const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
      if (!(await SpeechRecognition.available()).available) return { error: MSG.unavailable };
      let perm = await SpeechRecognition.checkPermissions();
      if (perm.speechRecognition !== "granted") perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== "granted") return { error: MSG.denied };
      const r = await SpeechRecognition.start({ language: lang, maxResults: 1, prompt: "Say, for example: Coffee 120", partialResults: false, popup: true });
      const text = r?.matches?.[0];
      return text ? { text } : { error: MSG.none };
    } catch (e) {
      const m = String(e?.message || e || "");
      if (/cancel|dismiss/i.test(m)) return { cancelled: true };
      if (/permission|denied/i.test(m)) return { error: MSG.denied };
      if (/no match|no speech|not heard/i.test(m)) return { error: MSG.none };
      if (/network|server/i.test(m)) return { error: MSG.network };
      return { error: MSG.fail };
    }
  }
  const SR = webSR();
  if (!SR) return { error: MSG.unavailable };
  return new Promise((resolve) => {
    const r = new SR();
    let done = false;
    const end = (v) => { if (!done) { done = true; try { r.stop(); } catch { /* ignore */ } resolve(v); } };
    r.lang = lang; r.interimResults = false; r.maxAlternatives = 1; r.continuous = false;
    r.onresult = (e) => end({ text: e.results[0][0].transcript });
    r.onnomatch = () => end({ error: MSG.none });
    r.onerror = (e) => end({ error: e.error === "not-allowed" || e.error === "service-not-allowed" ? MSG.denied : e.error === "no-speech" ? MSG.none : e.error === "network" ? MSG.network : MSG.fail });
    r.onend = () => end({ error: MSG.none });
    try { r.start(); } catch { end({ error: MSG.fail }); }
  });
}
