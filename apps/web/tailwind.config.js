export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',          // theme is controlled by a class set before first paint (public/theme-init.js)
  theme: {
    extend: {
      colors: {
        // Viral Boost palette: deep indigo-black ink, electric violet, and coin gold reserved for money (UGX).
        brand: { 400: '#b79bff', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9' },
        sun: { 400: '#ffc24d', 500: '#ffb224', 600: '#e69a0c', 800: '#7a4d00' },
        // Navy-tinted neutrals so every existing slate-* class matches the new theme in light and dark.
        slate: { 50: '#f7f5fd', 100: '#efecfa', 200: '#e0dcf2', 300: '#c9c3e4', 400: '#a8a1cf', 500: '#6a6291', 600: '#4d4673', 700: '#352f57', 800: '#231d45', 900: '#171233', 950: '#0e0a24' },
        // Viral Boost Video: red primary on dark navy.
        vid: { 400: '#ff5c6c', 500: '#ef233c', 600: '#d90429', 700: '#b5001f' },
        navy: { 950: '#070b18', 900: '#0b1226', 800: '#111a35', 700: '#1a2547' },
        coral: { 500: '#ff6a3d', 600: '#ec5427' },
        ink: { DEFAULT: '#0b0720', 800: '#130d2e', 700: '#1c1542' },
        paper: { DEFAULT: '#f6f4fd', 200: '#ece8fa' },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Montserrat', '"DM Sans"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,64,.05), 0 6px 20px -12px rgba(16,24,64,.18)',
        lift: '0 18px 40px -18px rgba(124,58,237,.55)',
        glow: '0 0 0 1px rgba(139,92,246,.35), 0 12px 32px -14px rgba(124,58,237,.6)',
      },
      backgroundImage: {
        boost: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 60%, #ff8a3d 130%)',            // decorative / dark-theme text
        'boost-btn': 'linear-gradient(135deg, #6d28d9 0%, #7c3aed 55%, #9333ea 100%)',      // every stop keeps white text above 5:1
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
