export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',          // theme is controlled by a class set before first paint (public/theme-init.js)
  theme: {
    extend: {
      colors: {
        // Viral Boost palette: deep navy ink, a confident violet, and coin gold reserved for money (SC).
        brand: { 400: '#a094ff', 500: '#7565fb', 600: '#5b49ee', 700: '#4637cf' },
        sun: { 400: '#ffc24d', 500: '#ffb224', 600: '#e69a0c', 800: '#7a4d00' },
        // Navy-tinted neutrals so every existing slate-* class matches the new theme in light and dark.
        slate: { 50: '#f6f7fc', 100: '#eceef8', 200: '#dde0f0', 300: '#c5cae2', 400: '#98a0c4', 500: '#566080', 600: '#424b6b', 700: '#2f3757', 800: '#1e2542', 900: '#141a33', 950: '#0c1024' },
        // Viral Boost Video: red primary on dark navy.
        vid: { 400: '#ff5c6c', 500: '#ef233c', 600: '#d90429', 700: '#b5001f' },
        navy: { 950: '#070b18', 900: '#0b1226', 800: '#111a35', 700: '#1a2547' },
        coral: { 500: '#ff6a3d', 600: '#ec5427' },
        ink: { DEFAULT: '#0a0e1f', 800: '#111733', 700: '#1a2145' },
        paper: { DEFAULT: '#f5f6fb', 200: '#eceef8' },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Montserrat', '"DM Sans"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,64,.05), 0 6px 20px -12px rgba(16,24,64,.18)',
        lift: '0 18px 40px -18px rgba(70,55,207,.45)',
      },
      backgroundImage: {
        boost: 'linear-gradient(135deg, #5b49ee 0%, #8b4dff 50%, #ff6a3d 115%)',            // decorative / dark-theme text
        'boost-btn': 'linear-gradient(135deg, #4637cf 0%, #7a3bd0 60%, #c4411f 120%)',      // every stop keeps white text above 5:1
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
