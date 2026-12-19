import { limiter, clientIp } from "./_lib/common.js";
import { handleGroup, GroupError } from "./_lib/groupSync.js";

// All database credentials remain on the server.
const CAS = "local v=redis.call('GET',KEYS[1]); if (ARGV[1]=='0' and not v) or (ARGV[1]=='1' and v==ARGV[2]) then redis.call('SET',KEYS[1],ARGV[3]); return 1 end; return 0";
export function redisStore(env = process.env, request = fetch) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (!url || !token) throw new GroupError(503, "Shared groups server is not configured.");
  async function command(args) {
    const response = await request(url.replace(/\/$/, ""), { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new GroupError(503, "Shared database unavailable.");
    const data = await response.json();
    if (data.error) throw new GroupError(503, "Shared database unavailable.");
    return data.result;
  }
  const key = id => `spendsense:group:v1:${id}`;
  return { get: id => command(["GET", key(id)]), cas: async (id, before, after) => (await command(["EVAL", CAS, 1, key(id), before === null ? "0" : "1", before || "", after])) === 1 };
}
const tooManyCreates = limiter(6, 30);
export default async function groups(req, res) {
  // Bearer capabilities are in JSON bodies, never cookies or query strings.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") return send(405, { ok: false, error: "Method not allowed." });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (JSON.stringify(body || {}).length > 2000000) return send(413, { ok: false, error: "Request too large." });
    if (body?.type === "create" && tooManyCreates(clientIp(req))) return send(429, {ok:false,error:"Too many group creation requests. Try again later."});
    send(200, await handleGroup(redisStore(), body));
  } catch (e) {
    send(e instanceof GroupError ? e.status : 503, { ok: false, error: e instanceof GroupError ? e.message : "Shared groups server unavailable." });
  }
}
