// Shared by the server functions: request helpers, CORS, access code, rate limits and the model call.
import { timingSafeEqual } from "node:crypto";

export const send = (res, code, body) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };

export function cors(req, res) {
  const origin = req.headers.origin;
  const allowed = new Set(["https://localhost", "http://localhost", "capacitor://localhost", ...(process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)]);
  if (origin && allowed.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "content-type, x-advisor-code");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
}

export function codeOk(given) {
  const need = process.env.ADVISOR_ACCESS_CODE;
  if (!need) return true;
  const a = Buffer.from(String(given || "")), b = Buffer.from(need);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const clientIp = (req) => String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();

// Best-effort limiter (memory resets when the function restarts).
export function limiter(perMinute, perHour) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
    list.push(now); hits.set(ip, list);
    return list.length > perHour || list.filter((t) => now - t < 60000).length > perMinute;
  };
}

export function readBody(req) {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  return b && typeof b === "object" ? b : {};
}

// `user` is text, or a list of content blocks (for images).
export async function claude({ model, system, user, max_tokens }) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens, system, messages: [{ role: "user", content: user }] }),
    signal: AbortSignal.timeout(40000),
  });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  const j = await r.json();
  return (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}
