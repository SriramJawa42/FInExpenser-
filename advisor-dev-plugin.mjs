// Runs api/advisor.js inside `npm run dev` so the advisor works locally (reads ANTHROPIC_API_KEY from .env.local).
import { loadEnv } from "vite";

export default function advisorDev() {
  return {
    name: "advisor-dev",
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), "");
      for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;
      server.middlewares.use("/api/advisor", async (req, res) => {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
        const mod = await server.ssrLoadModule("/api/advisor.js");
        await mod.default(req, res);
      });
    },
  };
}
