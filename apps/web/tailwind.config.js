/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx}",
    "./src/components/**/*.{js,ts,jsx,tsx}",
    "./src/lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // subtle extras for the neon/portal look
      dropShadow: {
        neon: "0 0 24px rgba(80,160,255,0.35)",
      },
      boxShadow: {
        // used for the glowing door frames
        "neon-cyan":
          "0 0 24px 4px rgba(0,212,255,0.45), inset 0 0 32px rgba(98,230,255,0.35)",
        "neon-pink":
          "0 0 24px 4px rgba(255,45,111,0.45), inset 0 0 32px rgba(255,131,173,0.30)",
      },
      keyframes: {
        // optional floating effect if you want to use it on shards/cards via `animate-float`
        float: {
          "0%, 100%": { transform: "translateY(-6px)" },
          "50%": { transform: "translateY(6px)" },
        },
        // optional slow spin if you decide to spin any accents
        "spin-slow": {
          to: { transform: "rotate(360deg)" },
        },
      },
      animation: {
        float: "float 6s ease-in-out infinite",
        "spin-slow": "spin-slow 18s linear infinite",
      },
    },
  },
  plugins: [],
};
