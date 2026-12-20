/**
 * Feature switches (server side). Hidden does not mean deleted: nothing is removed from the code or the database,
 * and admin tools keep working. Set a switch to `true` and redeploy to bring a feature back.
 * Keep this file in step with apps/web/src/lib/features.ts.
 */
export const FEATURES = {
  socialPromos: false,
  withdrawals: false,
  youtubeVideo: false,
} as const;

/** Member-facing API paths that belong to social promotions. Admin routes (/api/admin/...) are never blocked. */
export const SOCIAL_PROMO_PREFIXES = [
  '/api/campaign-config', '/api/campaigns', '/api/participations', '/api/submissions',
  '/api/social', '/api/surveys', '/api/referrals', '/api/business', '/api/pay/campaign',
] as const;

export const hiddenPath = (path: string): string | null => {
  if (!FEATURES.socialPromos && SOCIAL_PROMO_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))) return 'Not found';
  if (!FEATURES.youtubeVideo && (path === '/api/video' || path.startsWith('/api/video/'))) return 'Not found';
  return null;
};
