import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./store/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        card: "hsl(var(--card))",
        surfaceRaised: "hsl(var(--surface-raised))",
        border: "hsl(var(--border))",
        gold: "hsl(var(--gold))",
        goldText: "hsl(var(--gold-text))",
        textPrimary: "hsl(var(--text-primary))",
        textSecondary: "hsl(var(--text-secondary))",
        textMuted: "hsl(var(--text-muted))",
      },
      fontFamily: {
        sans: [
          "var(--font-jakarta)",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        jakarta: [
          "var(--font-jakarta)",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        grotesk: [
          "var(--font-grotesk)",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      boxShadow: {
        card: "0 1px 2px rgba(24, 24, 23, 0.04)",
        elevated: "0 8px 24px rgba(24, 24, 23, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
