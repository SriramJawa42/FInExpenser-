// Speaks answers aloud. Android app: the phone's text-to-speech through a Capacitor plugin. Browser: speechSynthesis.
import { isNative } from "../native";

const KEY = "spendsense:advisor-speak";
export const speakPref = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
export const setSpeakPref = (on) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* ignore */ } };

// Read money the way a person says it: no symbols, no markdown, no disclaimers.
const speakable = (t) => String(t).replace(/₹\s?([\d,]+(?:\.\d+)?)/g, "$1 rupees").replace(/[•*_#`>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 900);

export async function speak(text, lang = (typeof navigator !== "undefined" && navigator.language) || "en-IN") {
  const t = speakable(text);
  if (!t) return;
  try {
    if (isNative()) {
      const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
      await TextToSpeech.stop().catch(() => {});
      await TextToSpeech.speak({ text: t, lang, rate: 1.0, pitch: 1.0, volume: 1.0, category: "ambient" });
      return;
    }
    if (typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t); u.lang = lang;
    speechSynthesis.speak(u);
  } catch { /* speech is a nice-to-have */ }
}
export async function stopSpeaking() {
  try {
    if (isNative()) { const { TextToSpeech } = await import("@capacitor-community/text-to-speech"); await TextToSpeech.stop(); }
    else if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  } catch { /* ignore */ }
}
