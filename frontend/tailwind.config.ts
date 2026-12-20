import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        blush: "#E6C5C7",
        blushSoft: "#FAF3F3",
        charcoal: "#1C1B1B",
        champagne: "#B89F8D",
        champagneDark: "#9A806E",
        roseMuted: "#C8989B",
        waGreen: "#25D366",
        waDark: "#128C7E",
      },
      fontFamily: {
        serif: ["var(--font-playfair)", "Georgia", "serif"],
        script: ["var(--font-great-vibes)", "cursive"],
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
