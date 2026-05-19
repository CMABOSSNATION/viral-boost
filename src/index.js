/**
 * index.js — NetShare Relay Worker  ★ AUDITED & FIXED ★
 *
 * AUDIT FINDINGS FIXED IN THIS FILE
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * BUG W-1 ► request.clone() MISSING BEFORE DO FORWARD
 *   The worker forwarded the raw `request` object directly into the DO via
 *   `getAdminStub(env).fetch(request)`.  When the DO calls `request.json()`
 *   or `request.text()` internally it drains the body stream.  If Cloudflare's
 *   runtime ever serialises the fetch across the DO boundary using the same
 *   ReadableStream reference (which it can on the same isolate), the stream is
 *   already "disturbed" and the DO receives an empty body → 0 bytes processed.
 *   FIX: clone every forwarded request so the body stream is always fresh.
 *
 * BUG W-2 ► HOP-BY-HOP HEADERS LEAKING TO CLIENT
 *   No header sanitisation existed.  Any `Transfer-Encoding`, `Connection`,
 *   or `Keep-Alive` header present on the upstream response was forwarded
 *   verbatim to the Cloudflare edge, which then terminated the connection or
 *   stripped the body because those headers are illegal in HTTP/2 and are
 *   considered "hop-by-hop" (RFC 9110 §7.6.1).
 *   FIX: sanitizeResponseHeaders() strips all hop-by-hop headers and preserves
 *   Content-Type and Content-Length correctly.
 *
 * BUG W-3 ► MISSING TELEMETRY
 *   Zero log output existed at the Worker level, making it impossible to
 *   distinguish Worker-level drops from DO-level drops during debugging.
 *   FIX: console.info/error at every handoff point with byte counts.
 *
 * Routes (unchanged):
 *   POST /register        → host registers → { code, sessionId }
 *   GET  /join/:code      → client looks up session → { sessionId }
 *   POST /deregister      → host removes session
 *   POST /ping            → host keeps session alive
 *   GET  /health          → edge health check
 *   WS   /ws/host/:code   → host WebSocket tunnel
 *   WS   /ws/client/:code → client WebSocket tunnel
 *   /admin/*              → admin routes
 */

import { ProxySession } from './relay.js';
export { ProxySession };

const ADMIN_DO_NAME = 'global-admin';

// ── Telemetry tag ──────────────────────────────────────────────────────────────
function tag(path) { return `[Worker][${path}]`; }

// ── DO stub helper ─────────────────────────────────────────────────────────────
function getAdminStub(env) {
  return env.RELAY.get(env.RELAY.idFromName(ADMIN_DO_NAME));
}

// ── CORS headers ───────────────────────────────────────────────────────────────
function cors() {
  return {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-key, x-requested-with',
  };
}

function jsonResp(data, status = 200) {
  return Response.json(data, { status, headers: cors() });
}

// ── BUG W-2 FIX: Strip hop-by-hop headers that kill data transfer ──────────────
//
// RFC 9110 §7.6.1 defines these as connection-specific and MUST NOT be
// forwarded by intermediaries.  Cloudflare's HTTP/2 edge will silently drop
// the body (or close the connection) if it sees them in a response.
//
// Additionally we:
//  • Preserve Content-Type (required so the client knows how to decode data).
//  • Preserve Content-Length (required so the client knows when the body ends).
//  • Forward Cache-Control / ETag / Last-Modified so caches work correctly.
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding', // ← THE MAIN CULPRIT: causes chunked-encoding confusion
  'upgrade',
]);

/**
 * sanitizeResponseHeaders(response) → new Response
 *
 * Strips hop-by-hop headers from a DO response before forwarding to the client.
 * Adds CORS headers.  Preserves Content-Type and Content-Length exactly.
 *
 * IMPORTANT: We must call response.clone() before reading the body in the
 * caller, then pass the clone here — never consume the body twice.
 */
function sanitizeResponseHeaders(resp) {
  const clean = new Headers();
  for (const [k, v] of resp.headers.entries()) {
    const lower = k.toLowerCase();
    if (HOP_BY_HOP.has(lower)) {
      console.info(`[Worker][sanitize] stripped hop-by-hop header: ${k}`);
      continue;
    }
    clean.set(k, v);
  }
  // Inject CORS
  for (const [k, v] of Object.entries(cors())) clean.set(k, v);

  return new Response(resp.body, {
    status:  resp.status,
    headers: clean,
  });
}

// ── BUG W-1 FIX: Safe DO forward with stream clone + logging ──────────────────
/**
 * forwardToDO(stub, request, path) → Response
 *
 * NEVER passes the original request body to the DO directly.
 * Clones the request so the body ReadableStream is a fresh reference.
 * Logs byte count on POST/PUT bodies where possible.
 */
async function forwardToDO(stub, request, path) {
  const t = tag(path);
  const method = request.method;

  // Clone before any body access — required by Streams spec (a disturbed stream
  // cannot be re-read and will silently return 0 bytes on a second consumer).
  const reqClone = request.clone();

  // Telemetry: log Content-Length if present so we can verify the DO receives it
  const contentLength = request.headers.get('content-length');
  const contentType   = request.headers.get('content-type');
  console.info(`${t} → DO  method=${method} content-length=${contentLength ?? 'n/a'} content-type=${contentType ?? 'n/a'}`);

  let doResp;
  try {
    doResp = await stub.fetch(reqClone);
  } catch (err) {
    console.error(`${t} DO fetch threw: ${err?.message}`);
    return jsonResp({ error: 'DO unreachable', detail: err?.message }, 502);
  }

  const doStatus = doResp.status;
  const doContentLength = doResp.headers.get('content-length');
  const doContentType   = doResp.headers.get('content-type');
  console.info(`${t} ← DO  status=${doStatus} content-length=${doContentLength ?? 'n/a'} content-type=${doContentType ?? 'n/a'}`);

  // BUG W-2 FIX: sanitize before returning to client
  const cleaned = sanitizeResponseHeaders(doResp);
  console.info(`${t} → Client  status=${cleaned.status}`);
  return cleaned;
}

// ── Main Worker fetch handler ──────────────────────────────────────────────────
export default {
  async fetch(request, env) {
    let url;
    try { url = new URL(request.url); }
    catch { return new Response('Bad Request', { status: 400 }); }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors() });
    }

    const path = url.pathname;
    const t    = tag(path);
    console.info(`${t} Incoming  method=${request.method} cf-ray=${request.headers.get('cf-ray') ?? 'local'}`);

    // ── Edge health check — no DO needed ───────────────────────────────────────
    if (path === '/health') {
      console.info(`${t} health → edge-local`);
      return jsonResp({ status: 'ok', ts: Date.now() });
    }

    const stub = getAdminStub(env);

    // ── WebSocket upgrade paths — bypass sanitizeResponseHeaders (101 response) ─
    // WebSocket handshakes must NOT have their headers rewritten; the 101
    // Switching Protocols response is special — do not pass it through
    // sanitizeResponseHeaders or the WS upgrade will be rejected.
    if (
      (path.startsWith('/ws/host/') || path.startsWith('/ws/client/')) &&
      request.headers.get('Upgrade')?.toLowerCase() === 'websocket'
    ) {
      console.info(`${t} WS upgrade → DO`);
      // Clone is still required for stream safety even on WS upgrades
      return stub.fetch(request.clone());
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      console.info(`${t} legacy WS upgrade → DO`);
      return stub.fetch(request.clone());
    }

    // ── All regular HTTP routes → DO via forwardToDO ───────────────────────────
    if (path === '/register' && request.method === 'POST') {
      return forwardToDO(stub, request, path);
    }

    if (path.startsWith('/join/') && request.method === 'GET') {
      return forwardToDO(stub, request, path);
    }

    if (path === '/deregister' && request.method === 'POST') {
      return forwardToDO(stub, request, path);
    }

    if (path === '/ping' && request.method === 'POST') {
      return forwardToDO(stub, request, path);
    }

    if (path.startsWith('/admin/') || path === '/validate-code' || path === '/stats') {
      return forwardToDO(stub, request, path);
    }

    console.info(`${t} no route matched → default response`);
    return jsonResp({ message: 'NetShare Relay — HTTP Proxy Edition' });
  },
};
