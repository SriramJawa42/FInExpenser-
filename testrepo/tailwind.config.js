const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: { app: c("app"), panel: c("panel"), panel2: c("panel2"), line: c("line"), main: c("main"), dim: c("dim"), accent: c("accent"), ok: c("ok"), warn: c("warn"), danger: c("danger") },
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
