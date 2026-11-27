/** @type {import('tailwindcss').Config} */
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
// Couleurs pilotées par la DA active (variables CSS posées par src/theme.tsx)
const scale = (name) => Object.fromEntries(steps.map((s) => [s, `rgb(var(--${name}-${s}) / <alpha-value>)`]));

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-body)"],
        head: ["var(--font-head)"],
      },
      colors: {
        slate: scale("slate"),
        brand: scale("brand"),
        surface: "rgb(var(--surface) / <alpha-value>)",
        onbrand: "rgb(var(--onbrand) / <alpha-value>)",
      },
      boxShadow: { card: "0 1px 2px rgb(15 23 42 / 0.05), 0 10px 30px -14px rgb(15 23 42 / 0.18)" },
    },
  },
  plugins: [],
};
