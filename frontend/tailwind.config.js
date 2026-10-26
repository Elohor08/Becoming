/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "sans-serif"],
        display: ["Playfair Display", "Georgia", "serif"],
      },
      colors: {
        cream: "#f8f6f0",
        ink: "#171715",
        muted: "#65645f",
      },
      boxShadow: {
        soft: "0 20px 60px rgba(36, 31, 24, 0.10)",
      },
    },
  },
  plugins: [],
};