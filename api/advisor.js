// Server function for the Finance Advisor (Vercel). The API key lives only here, as an environment variable.
// Layers: access code, rate limit, rule-based guard, AI gatekeeper, scoped answer, output check.
import { GUARD_PROMPT, REFUSALS, SYSTEM_PROMPT, checkInput, checkOutput, sanitizeSummary } from "../shared/guardrail.js";
import { claude, clientIp, codeOk, cors, limiter, readBody, send } from "./_lib/common.js";

const tooMany = limiter(5, 20);

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") return send(res, 405, { ok: false, error: "method" });
  if (!codeOk(req.headers["x-advisor-code"])) return send(res, 401, { ok: false, error: "bad_code" });
  if (tooMany(clientIp(req))) return send(res, 429, { ok: false, error: "rate_limited" });

  const body = readBody(req);
  if (JSON.stringify(body).length > 6000) return send(res, 413, { ok: false, error: "too_large" });

  // 1. Rules (same as the app, repeated here because the app can be bypassed)
  const g = checkInput(body.question);
  if (!g.ok) return send(res, 200, { ok: false, blocked: true, category: g.category, message: g.message });
  if (g.intent === "greeting") return send(res, 200, { ok: true, source: "ai", reply: "Hi! Ask me about math, finance, calculations or any SpendSense feature." });
  if (!process.env.ANTHROPIC_API_KEY) return send(res, 503, { ok: false, error: "not_configured" });

  const model = process.env.ADVISOR_MODEL || "claude-sonnet-5-5";
  const guardModel = process.env.GUARD_MODEL || "claude-haiku-5-5";
  const prev = checkInput(body.previousQuestion || "");
  const previous = prev.ok && prev.intent !== "greeting" ? `<previous_question>\n${prev.text}\n</previous_question>\n` : "";
  try {
    // 2. AI gatekeeper (fails closed)
    const raw = await claude({ model: guardModel, system: GUARD_PROMPT, user: `${previous}<user_message>\n${g.text}\n</user_message>`, max_tokens: 60 });
    let verdict = null;
    try { verdict = JSON.parse((raw.match(/\{[\s\S]*\}/) || [""])[0]); } catch { verdict = null; }
    if (!verdict || verdict.verdict !== "allow" || verdict.category !== "finance_improvement") {
      const category = ["off_topic", "injection", "harmful", "action"].includes(verdict?.category) ? verdict.category : "off_topic";
      return send(res, 200, { ok: false, blocked: true, category, message: REFUSALS[category] });
    }
    // 3. Scoped answer
    const summary = sanitizeSummary(body.summary);
    const page = /^[a-z]{3,12}$/.test(String(body.page || "")) ? body.page : "app";
    const user = `<context>\npage: ${page}\nsummary: ${summary ? JSON.stringify(summary) : "not shared"}\n</context>\n${previous}<user_message>\n${g.text}\n</user_message>`;
    const reply = await claude({ model, system: SYSTEM_PROMPT, user, max_tokens: 850 });
    // 4. Output check
    const out = checkOutput(reply);
    if (!out.ok) return send(res, 200, { ok: false, blocked: true, category: out.category, message: out.message });
    return send(res, 200, { ok: true, source: "ai", reply: out.text });
  } catch {
    return send(res, 502, { ok: false, error: "upstream" });
  }
}
