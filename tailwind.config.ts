import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      boxShadow: {
        glow: "0 0 0 1px rgba(16,185,129,0.2), 0 20px 80px rgba(15,23,42,0.45)",
      },
      backgroundImage: {
        "mesh-grid":
          "radial-gradient(circle at top, rgba(34,197,94,0.18), transparent 32%), linear-gradient(180deg, rgba(15,23,42,1), rgba(2,6,23,1))",
      },
    },
  },
  plugins: [],
};

export default config;
