import type {
  CardCheckoutRequest, CardCheckoutResult, PaymentEnv, PaymentGateway, CollectionRequest, CollectionResult, StatusResult, WebhookVerification, PaymentStatus,
} from './gateway';

/**
 * LivePay adapter. ALL provider-specific assumptions live in this file.
 *
 * Confirmed from docs.livepay.me (Authentication, Collect Money pages):
 *  - Base https://livepay.me/api, header `Authorization: Bearer <key>`
 *  - POST /collect-money {accountNumber, phoneNumber, amount, currency, reference, description}
 *    reference: unique per account, no spaces, max 30 chars. `network` only required for non-UGX.
 *    200 -> {success, message, reference, internal_reference, network}; errors -> {error}
 *  - Collect rate limit 429: 50 per 15 minutes
 *  - 403 "IP X not allowed" exists (IP whitelisting)
 *
 * UNCONFIRMED (docs Webhooks / Transaction Status pages could not be retrieved) — marked [UNCONFIRMED]:
 *  - exact webhook signed-string serialisation, signature encoding, timestamp unit
 *  - transaction-status response shape and status vocabulary
 * Both fail CLOSED: a wrong guess rejects webhooks / never credits; the status-poll path is unaffected by webhook guesses.
 */

const DEFAULT_BASE = 'https://livepay.me/api';
const enc = new TextEncoder();

export class LivePayGateway implements PaymentGateway {
  readonly name = 'livepay';
  constructor(private env: PaymentEnv) {}

  private base() { return (this.env.LIVEPAY_BASE_URL ?? DEFAULT_BASE).replace(/\/+$/, ''); }
  private auth() { return { Authorization: `Bearer ${this.env.LIVEPAY_API_KEY}` }; }

  async initiateCollection(req: CollectionRequest): Promise<CollectionResult> {
    let res: Response;
    try {
      res = await fetch(`${this.base()}/collect-money`, {
        method: 'POST',
        headers: { ...this.auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber: this.env.LIVEPAY_ACCOUNT_NUMBER,
          phoneNumber: req.phoneNumber,
          amount: req.amount,
          currency: req.currency,
          reference: req.reference,
          description: req.description,
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      return { accepted: false, ambiguous: true, httpStatus: 0, errorMessage: 'network error or timeout' };
    }
    const body: any = await res.json().catch(() => ({}));
    if (res.ok && body?.success === true) {
      return { accepted: true, ambiguous: false, httpStatus: res.status, providerRef: body.internal_reference, network: body.network };
    }
    return {
      accepted: false,
      ambiguous: res.status >= 500,     // 500/504: provider may have processed it
      httpStatus: res.status,
      errorMessage: String(body?.error ?? `HTTP ${res.status}`),
    };
  }

  /**
   * Card payment through the SAME LivePay API as mobile money: POST /collect-money with currency USD, same Bearer key, same account number, same reference
   * rules, and the same transaction-status and webhook for the result. [UNCONFIRMED] LivePay's docs show mobile money for UGX and a network for other
   * currencies; how a USD request answers with a card page is not documented, so the reply must carry an https checkout URL (common field names are
   * accepted). Anything else fails CLOSED: no URL means no card payment is started and nobody is charged. An admin can point it at another path with
   * the setting card_checkout_path if LivePay says so; empty means /collect-money.
   */
  async createCardCheckout(req: CardCheckoutRequest): Promise<CardCheckoutResult> {
    let res: Response;
    try {
      res = await fetch(`${this.base()}${req.path}`, {
        method: 'POST', headers: { ...this.auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber: this.env.LIVEPAY_ACCOUNT_NUMBER, amount: Number(req.amountUsd), currency: 'USD', reference: req.reference, description: req.description,
          ...(req.phone ? { phoneNumber: req.phone } : {}), ...(req.email ? { email: req.email, customerEmail: req.email } : {}),
          method: 'card', paymentMethod: 'card', return_url: req.returnUrl, redirect_url: req.returnUrl, callback_url: this.env.LIVEPAY_WEBHOOK_URL,
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch { return { ok: false, ambiguous: true, errorMessage: 'network error or timeout', reply: 'network error or timeout' }; }
    const text = await res.text().catch(() => ''); const reply = `HTTP ${res.status} ${text}`.slice(0, 400);     // what LivePay said, kept for the admin (it never contains our key)
    let body: any = {}; try { body = JSON.parse(text); } catch { /* not JSON */ }
    const url = body?.checkout_url ?? body?.payment_url ?? body?.payment_link ?? body?.redirect_url ?? body?.link ?? body?.url ?? body?.data?.checkout_url ?? body?.data?.payment_url ?? body?.data?.redirect_url ?? body?.data?.url;
    if (res.ok && typeof url === 'string' && /^https:\/\//.test(url)) return { ok: true, url, reply, providerRef: String(body?.internal_reference ?? body?.data?.internal_reference ?? '') || undefined };
    return { ok: false, reply, ambiguous: res.status >= 500, errorMessage: String(body?.error ?? body?.message ?? `HTTP ${res.status}`) };
  }

  async getStatus(reference: string, currency: string): Promise<StatusResult> {
    const qs = new URLSearchParams({ accountNumber: this.env.LIVEPAY_ACCOUNT_NUMBER, currency, reference });
    const res = await fetch(`${this.base()}/transaction-status?${qs}`, {
      headers: this.auth(), signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) return { found: false, status: 'unknown', raw: null };
    if (!res.ok) throw new Error(`LivePay status HTTP ${res.status}`);   // transient -> caller keeps pending
    const raw: any = await res.json().catch(() => null);
    return normalizeStatus(raw);
  }

  async verifyWebhook(rawBody: string, headers: Headers): Promise<WebhookVerification> {
    const header = headers.get('X-Webhook-Signature');
    if (!header) return { valid: false, reason: 'missing signature header' };

    // Header format: t=TIMESTAMP,v=SIGNATURE
    const parts = Object.fromEntries(
      header.split(',').map((kv) => { const i = kv.indexOf('='); return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()]; }),
    );
    const t = parts['t']; const v = parts['v'];
    if (!t || !v || !/^\d+$/.test(t)) return { valid: false, reason: 'malformed signature header' };

    // Replay window. [UNCONFIRMED] unit: values > 1e12 are treated as milliseconds.
    const tsMs = Number(t) > 1e12 ? Number(t) : Number(t) * 1000;
    const tolerance = Number(this.env.WEBHOOK_TOLERANCE_SECONDS ?? 300) * 1000;
    if (Math.abs(Date.now() - tsMs) > tolerance) return { valid: false, reason: 'timestamp outside tolerance' };

    let payload: any;
    try { payload = JSON.parse(rawBody); } catch { return { valid: false, reason: 'invalid JSON' }; }
    const p = payload?.data ?? payload;
    const reference = p?.customer_reference; const status = p?.status;
    if (typeof reference !== 'string' || typeof status !== 'string') return { valid: false, reason: 'missing fields' };

    const signed = buildSignedString(this.env.LIVEPAY_WEBHOOK_URL, t, {
      status, customer_reference: reference, internal_reference: p?.internal_reference,
    });
    const ok = await hmacVerifyHex(this.env.LIVEPAY_WEBHOOK_SECRET, signed, v);
    if (!ok) return { valid: false, reason: 'signature mismatch' };

    const eventKey = await sha256Hex(`livepay:${t}:${v}`);
    return { valid: true, reference, providerStatus: status, eventKey, timestamp: t };
  }
}

/** [UNCONFIRMED] Spec text: "webhook URL + timestamp + sorted webhook parameters" over
 *  status, customer_reference, internal_reference. Serialisation guess: Twilio-style key+value
 *  concatenation in key order. Change ONLY this function once the official page is confirmed. */
export function buildSignedString(url: string, timestamp: string, params: Record<string, unknown>): string {
  const body = Object.keys(params).sort()
    .filter((k) => params[k] !== undefined && params[k] !== null)
    .map((k) => `${k}${params[k]}`).join('');
  return `${url}${timestamp}${body}`;
}

/** [UNCONFIRMED] vocabulary. Only an explicit success word can ever credit coins. */
export function normalizeStatus(raw: any): StatusResult {
  const node = raw?.data ?? raw?.transaction ?? raw;
  const s = String(node?.status ?? raw?.status ?? '').toLowerCase();
  const map: Record<string, PaymentStatus> = {
    success: 'successful', successful: 'successful', succeeded: 'successful', completed: 'successful', paid: 'successful',
    failed: 'failed', failure: 'failed', rejected: 'failed', declined: 'failed',
    cancelled: 'cancelled', canceled: 'cancelled',
    expired: 'expired', timeout: 'expired', timed_out: 'expired',
    pending: 'pending', processing: 'pending', initiated: 'pending', queued: 'pending',
  };
  const amount = Number(node?.amount);
  return {
    found: true, status: map[s] ?? 'unknown', providerStatus: s || undefined,
    amount: Number.isFinite(amount) && node?.amount != null ? amount : undefined, raw,
  };
}

async function hmacVerifyHex(secret: string, data: string, sigHex: string): Promise<boolean> {
  if (!/^[0-9a-fA-F]{64}$/.test(sigHex)) return false;   // [UNCONFIRMED] hex encoding
  const sig = new Uint8Array(32);
  for (let i = 0; i < 32; i++) sig[i] = parseInt(sigHex.slice(i * 2, i * 2 + 2), 16);
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(data));   // constant-time compare
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
