let last = 0;
/** ISO timestamp that is strictly increasing within an isolate. Used as a per-call proof marker in once-only SQL guards,
 *  so two calls in the same millisecond can never share a marker. */
export function uniqueNow(): string {
  const t = Math.max(Date.now(), last + 1);
  last = t;
  return new Date(t).toISOString();
}
