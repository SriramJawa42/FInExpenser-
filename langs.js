// Languages for reading receipts. `code` is the on-device OCR language pack; `name` is what the AI reader is told.
export const LANGS = [
  ["eng", "English"], ["hin", "Hindi"], ["tam", "Tamil"], ["tel", "Telugu"], ["kan", "Kannada"], ["mal", "Malayalam"], ["mar", "Marathi"],
  ["ben", "Bengali"], ["guj", "Gujarati"], ["pan", "Punjabi"], ["urd", "Urdu"], ["ara", "Arabic"], ["fra", "French"], ["deu", "German"],
  ["spa", "Spanish"], ["por", "Portuguese"], ["ita", "Italian"], ["rus", "Russian"], ["chi_sim", "Chinese (Simplified)"], ["jpn", "Japanese"],
  ["kor", "Korean"], ["tha", "Thai"], ["vie", "Vietnamese"], ["ind", "Indonesian"], ["tur", "Turkish"],
];
const KEY = "spendsense:scan-lang";
export const getScanLang = () => { try { const v = localStorage.getItem(KEY); return LANGS.some((l) => l[0] === v) ? v : "eng"; } catch { return "eng"; } };
export const setScanLang = (v) => { try { localStorage.setItem(KEY, v); } catch { /* ignore */ } };
export const langName = (code) => (LANGS.find((l) => l[0] === code) || [])[1] || "English";
// Receipts mix languages with English numbers and brand names, so English is always added.
export const ocrCode = (code) => (code === "eng" ? "eng" : `${code}+eng`);
