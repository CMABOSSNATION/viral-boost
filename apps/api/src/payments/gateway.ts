// Gateway-agnostic contract. Add a new provider = implement PaymentGateway + register it below.
export type PaymentStatus = 'pending' | 'successful' | 'failed' | 'expired' | 'cancelled' | 'refunded';

export interface PaymentEnv {
  DB: D1Database;
  // Worker secrets (wrangler secret put ...)
  LIVEPAY_API_KEY: string;
  LIVEPAY_ACCOUNT_NUMBER: string;
  LIVEPAY_WEBHOOK_SECRET: string;
  // Plain vars
  LIVEPAY_WEBHOOK_URL: string;            // exact URL registered in the LivePay dashboard
  LIVEPAY_BASE_URL?: string;              // default https://livepay.me/api
  WEBHOOK_TOLERANCE_SECONDS?: string;     // default 300
  PAYMENT_EXPIRE_MINUTES?: string;        // default 30
}

export interface CollectionRequest {
  reference: string; phoneNumber: string; amount: number; currency: 'UGX'; description: string;
}
export interface CollectionResult {
  accepted: boolean;
  ambiguous: boolean;       // timeout/5xx: request may have reached provider -> keep pending, let status check decide
  httpStatus: number;
  providerRef?: string;
  network?: string;
  errorMessage?: string;
}
export interface StatusResult {
  found: boolean;
  status: PaymentStatus | 'unknown';
  providerStatus?: string;
  amount?: number;          // only set if provider returned one
  raw: unknown;
}
export interface WebhookVerification {
  valid: boolean;
  reason?: string;
  reference?: string;
  providerStatus?: string;
  eventKey?: string;
  timestamp?: string;
}
export interface CardCheckoutRequest { reference: string; amountUsd: string; description: string; returnUrl: string; path: string; email?: string; phone?: string }
export interface CardCheckoutResult { ok: boolean; url?: string; providerRef?: string; errorMessage?: string; ambiguous?: boolean; reply?: string }
export interface PaymentGateway {
  readonly name: string;
  /** Hosted card checkout (Visa / Mastercard). The customer types the card on the provider's page, never on ours. Optional: only providers that offer it. */
  createCardCheckout?(req: CardCheckoutRequest): Promise<CardCheckoutResult>;
  initiateCollection(req: CollectionRequest): Promise<CollectionResult>;
  getStatus(reference: string, currency: string): Promise<StatusResult>;
  verifyWebhook(rawBody: string, headers: Headers): Promise<WebhookVerification>;
}

import { LivePayGateway } from './livepay';
export function getGateway(env: PaymentEnv, name = 'livepay'): PaymentGateway {
  switch (name) {
    case 'livepay': return new LivePayGateway(env);
    default: throw new Error(`Unknown payment gateway: ${name}`);
  }
}
