export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',          // theme is controlled by a class set before first paint (public/theme-init.js)
  theme: {
    extend: {
      colors: {
        // One accent (green). Gold is reserved for money (UGX). Neutral greys come from Tailwind's default slate.
        brand: { 400: '#5fd39b', 500: '#1a9c63', 600: '#0f7f4e', 700: '#0b6a41' },
        sun: { 400: '#ffc24d', 500: '#ffb224', 600: '#e69a0c', 800: '#7a4d00' },
        // Viral Boost Video: red primary on dark navy.
        vid: { 400: '#ff5c6c', 500: '#ef233c', 600: '#d90429', 700: '#b5001f' },
        navy: { 950: '#070b18', 900: '#0b1226', 800: '#111a35', 700: '#1a2547' },
        coral: { 500: '#ff6a3d', 600: '#ec5427' },
        ink: { DEFAULT: '#0f1114', 800: '#171a1f', 700: '#21252c' },
        paper: { DEFAULT: '#f6f6f4', 200: '#ebebe7' },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,17,20,.06)',
        lift: '0 4px 16px -6px rgba(15,17,20,.25)',
        glow: '0 0 0 1px rgba(15,127,78,.35)',
      },
      backgroundImage: {
        boost: 'linear-gradient(#0f7f4e, #0f7f4e)',
        'boost-btn': 'linear-gradient(#0f7f4e, #0f7f4e)',
      },
      keyframes: {
        orbit: { to: { transform: 'rotate(360deg)' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        eq: { '0%,100%': { transform: 'scaleY(.45)' }, '50%': { transform: 'scaleY(1.25)' } },
        sheet: { from: { transform: 'translateY(24px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
      },
      animation: { orbit: 'orbit 60s linear infinite', floaty: 'floaty 6s ease-in-out infinite', sheet: 'sheet .22s ease-out', eq: 'eq 1s ease-in-out infinite' },
    },
  },
};
