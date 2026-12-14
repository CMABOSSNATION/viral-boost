import type { PaymentEnv } from './payments/gateway';
import type { EgoEnv } from './sms/egosms';

export interface Env extends PaymentEnv, EgoEnv {   // EGOSMS_USERNAME / EGOSMS_PASSWORD are Worker secrets: bulk SMS stays closed until both exist
  // vars
  APP_URL: string;               // public origin of the app, e.g. https://socialboost.<you>.workers.dev
  APP_ORIGIN: string;            // comma-separated allowed Origin values for state-changing requests
  ENVIRONMENT?: string;          // 'production' | 'dev'
  EMAIL_FROM?: string;           // e.g. "VIRAL BOOST <no-reply@yourdomain>"
  ADMIN_EMAILS?: string;         // comma-separated; granted admin on email verification
  // secrets
  IP_HASH_SALT: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  ASSETS?: Fetcher;              // the built website files (wrangler.toml [assets] binding = "ASSETS")        // alternative to Resend that needs no domain (verified single sender)
  SAFE_BROWSING_KEY?: string;     // optional Google Safe Browsing key: checks ordinary-website campaign links
  TURNSTILE_SECRET?: string;      // optional anti-bot; if set, task start/complete require a Turnstile token
  // Social connections: each platform stays OFF until its credentials exist AND an admin enables it.
  SOCIAL_TOKEN_KEY?: string;                   // base64 of 32 random bytes; encrypts stored OAuth tokens (AES-GCM)
  META_GRAPH_VERSION?: string;                 // default v25.0 (Meta versions change; set when upgrading)
  YOUTUBE_CLIENT_ID?: string; YOUTUBE_CLIENT_SECRET?: string;
  X_CLIENT_ID?: string; X_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string; FACEBOOK_APP_SECRET?: string;
  INSTAGRAM_APP_ID?: string; INSTAGRAM_APP_SECRET?: string;
  TIKTOK_CLIENT_KEY?: string; TIKTOK_CLIENT_SECRET?: string; TIKTOK_SCOPES?: string;
  YOUTUBE_API_KEY?: string;                    // YouTube Data API v3 key (Worker secret). Video Hub stays closed until it exists.
  YT_SEARCH_DAILY_BUDGET?: string;             // optional: live YouTube searches per day (each costs ~101 of the 10,000 daily units). Default 60.
  SUPPORT_EMAIL?: string;                      // where contact-form messages are emailed (also stored in the admin inbox)
  FILES?: R2Bucket;
}
