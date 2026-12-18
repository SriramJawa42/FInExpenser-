import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import advisorDev from "./scripts/advisor-dev-plugin.mjs";

export default defineConfig({ plugins: [react(), advisorDev()] });
