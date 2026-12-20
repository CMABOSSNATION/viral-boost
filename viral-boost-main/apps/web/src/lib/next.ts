/** Remember where a visitor was going, so after signing in or registering they land back on that song or item. */
const KEY = 'vb-next';
export const rememberNext = (path: string) => { try { sessionStorage.setItem(KEY, path); } catch { /* private mode: they just land on the dashboard */ } };
export const takeNext = (): string | null => {
  try { const v = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return v && v.startsWith('/') && !v.startsWith('//') ? v : null; } catch { return null; }
};
