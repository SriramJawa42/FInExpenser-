// Used by `npm run dev:phone` and `npm run preview:phone`.
// HTTPS is required on a phone: the login uses the browser's crypto API, which only works on HTTPS or localhost.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import basicSsl from "@vitejs/plugin-basic-ssl";
import advisorDev from "./scripts/advisor-dev-plugin.mjs";

export default defineConfig({
  plugins: [react(), basicSsl(), advisorDev()],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
});
