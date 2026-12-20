/**
 * Feature switches. Hidden does not mean deleted: all code, routes, database tables and admin tools stay in place,
 * so any of these can be brought back by changing `false` to `true` (and redeploying).
 * Keep this file in step with apps/api/src/lib/features.ts, which blocks the same things on the server.
 */
export const FEATURES = {
  /** TikTok / Instagram / Facebook / X / YouTube promotion campaigns, earn-from-tasks, surveys, referrals, connected social accounts, campaign analytics. */
  socialPromos: false,
  /** Members requesting a payout of their wallet to mobile money. (Admin can still see and finish old requests.) */
  withdrawals: false,
  /** The YouTube-powered Video Hub (/video) and the mini YouTube player. */
  youtubeVideo: false,
} as const;
