/** Pure SMS helpers: Uganda number checking, GSM-7 / Unicode part counting, message screening. No database, no network. */

/** 0771234567, +256 771 234 567, 256771234567, 00256771234567 -> 256771234567 (the form EgoSMS wants). Only Uganda mobile numbers (07…) are accepted. */
export function normalizeMsisdn(input: string): string | null {
  let d = input.replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '256' + d.slice(1);
  return /^2567\d{8}$/.test(d) ? d : null;
}

export interface Parsed { valid: string[]; invalid: string[]; invalidCount: number; duplicateCount: number }
/** Accepts numbers separated by spaces, commas, semicolons or new lines (paste from Excel/WhatsApp/CSV). Removes duplicates and reports what was wrong. */
export function parseRecipients(text: string, maxTokens = 20_000): Parsed {
  const seen = new Set<string>(); const invalid: string[] = []; let invalidCount = 0; let duplicateCount = 0;
  const tokens = text.slice(0, 400_000).split(/[\n\r,;\t]+/).flatMap((line) => {
    const t = line.trim(); if (!t) return [];
    // a line like "0771234567 John" or "John 0771234567": take the number-looking part
    const m = t.match(/(\+?\d[\d\s\-().]{7,18}\d)/); return [m ? m[1] : t];
  }).slice(0, maxTokens);
  for (const raw of tokens) {
    const n = normalizeMsisdn(raw);
    if (!n) { invalidCount++; if (invalid.length < 15) invalid.push(raw.slice(0, 24)); continue; }
    if (seen.has(n)) { duplicateCount++; continue; }
    seen.add(n);
  }
  return { valid: [...seen], invalid, invalidCount, duplicateCount };
}

const GSM_BASIC = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u00a0ÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXT = '^{}\\[~]|€';
export interface SegInfo { encoding: 'GSM7' | 'UCS2'; length: number; segments: number; perSegment: number }
/** How many SMS parts a message costs. Plain text: 160 characters (153 per part when longer). Any emoji or special letter switches the whole message to Unicode: 70 (67 per part). */
export function segmentInfo(text: string): SegInfo {
  let septets = 0; let gsm = true;
  for (const ch of text) {
    if (GSM_BASIC.includes(ch)) septets += 1; else if (GSM_EXT.includes(ch)) septets += 2; else { gsm = false; break; }
  }
  if (gsm) return { encoding: 'GSM7', length: septets, segments: septets === 0 ? 0 : septets <= 160 ? 1 : Math.ceil(septets / 153), perSegment: septets <= 160 ? 160 : 153 };
  const units = text.length;                      // UTF-16 code units, how UCS-2 counts (an emoji is 2)
  return { encoding: 'UCS2', length: units, segments: units <= 70 ? 1 : Math.ceil(units / 67), perSegment: units <= 70 ? 70 : 67 };
}

/** Business name and contact are added to every message (industry standard: the recipient must know who is writing and how to stop). */
export function buildMessage(body: string, business: string, contact: string, optOutLine: boolean): string {
  return `${body.trim()}\n-${business} ${contact}${optOutLine ? `\nTo opt out, contact us on ${contact}` : ''}`;
}

/** Remove control and invisible characters; keep new lines. */
export const cleanBody = (s: string) => s.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\r\n?/g, '\n').trim();

/** Obvious fraud patterns only. Bulk SMS from strangers is the most abused thing a site like this can sell, so these are refused outright. */
const SCAM: RegExp[] = [
  /\b(pin|password|passcode|otp)\b[^.\n]{0,40}\b(send|share|give|reply|confirm|tell)\b/i,
  /\b(send|share|give|reply|confirm|tell)\b[^.\n]{0,40}\b(pin|password|passcode|otp)\b/i,
  /sent (you |me )?(some )?(money|ugx|cash)? ?by mistake/i,
  /(mobile ?money|momo|airtel ?money)[^.\n]{0,60}(reversal|reverse|suspended|blocked|frozen|deactivat)/i,
  /\b(you|your (number|line|sim))\b[^.\n]{0,30}\b(won|winner|selected)\b[^.\n]{0,60}(ugx|shs|million|prize|lottery|promo)/i,
  /(verify|update|confirm) your (bank|account|mobile ?money|momo)[^.\n]{0,40}(link|http|click)/i,
];
export const looksLikeScam = (text: string) => SCAM.some((r) => r.test(text));

/** Links are how phishing spreads, so people without an account cannot send them. Accounts can. */
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ug|co|me|io|app|link|ly|xyz|info|biz|site|shop|online|top|click)\b)/i;
export const hasLink = (text: string) => LINK.test(text);
