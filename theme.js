import { useEffect, useState } from "react";

const TK = "finexpenser:theme", AK = "finexpenser:accent";
export const ACCENTS = {
  teal: { label: "Teal", dark: "45 212 191", light: "13 148 136" },
  indigo: { label: "Indigo", dark: "129 140 248", light: "79 70 229" },
  rose: { label: "Rose", dark: "251 113 133", light: "225 29 72" },
  amber: { label: "Amber", dark: "251 191 36", light: "217 119 6" },
  emerald: { label: "Emerald", dark: "52 211 153", light: "5 150 105" },
};
const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
export const getTheme = () => read(TK, "dark");
export const getAccent = () => (ACCENTS[read(AK, "teal")] ? read(AK, "teal") : "teal");

export function applyTheme() {
  if (typeof document === "undefined") return;
  const t = getTheme(), a = ACCENTS[getAccent()];
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.style.setProperty("--accent", a[t]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0f172a" : "#f1f5f9");
}
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } applyTheme(); window.dispatchEvent(new Event("spendsense:theme")); };
export const setTheme = (t) => save(TK, t);
export const setAccent = (a) => save(AK, a);

export function useTheme() {
  const [, tick] = useState(0);
  useEffect(() => { const h = () => tick((n) => n + 1); window.addEventListener("spendsense:theme", h); return () => window.removeEventListener("spendsense:theme", h); }, []);
  return { theme: getTheme(), accent: getAccent(), setTheme, setAccent };
}
applyTheme();
