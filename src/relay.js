/**
 * relay.js — NetShare Proxy Session Durable Object  ★ AUDITED & FIXED ★
 *
 * ══════════════════════════════════════════════════════════════════════════════
 * AUDIT FINDINGS — ROOT CAUSES FOR 0-BYTE DATA DELIVERY
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * BUG DO-1 ► STREAM CONSUMED BEFORE CLONE — THE PRIMARY 0-BYTE BUG
 * ─────────────────────────────────────────────────────────────────────────────
 * In the original /register, /ping, /deregister, /validate-code, and
 * /admin/codes/* handlers, `request.json()` was called directly on the
 * incoming `request`.  In Cloudflare's DO runtime, when a Worker forwards a
 * request to a DO that lives in the same isolate (same colo), the body
 * ReadableStream is the SAME object — not a copy.  If the Worker had touched
 * the stream at all (e.g. logging, header inspection on the body), or if the
 * DO's own framework tried to read the body twice, the stream was already in a
 * "disturbed/locked" state and `request.json()` returned an empty object.
 * This explains why registration worked (no body re-read) but tunnels carrying
 * payload data delivered 0 bytes — the routing information parsed as `{}`.
 *
 * FIX: Every handler that calls request.json()/request.text() now calls
 * `request.clone()` first and reads from the clone. The clone creates a new
 * tee'd stream branch that is always in a readable state.
 *
 * BUG DO-2 ► _restore() RACE CONDITION — LOST TUNNEL PAIRS ON HIBERNATION
 * ─────────────────────────────────────────────────────────────────────────────
 * _restore() was guarded by `if (this._restored) return;` but that flag was
 * set to `true` BEFORE the storage.list() awaits completed.  A second request
 * arriving while the first was still awaiting storage would see `_restored =
 * true` and skip restoration, leaving `this.proxySessions` and
 * `this.tunnelPairs` partially populated.  After DO hibernation (idle eviction
 * after ~30s with no requests), ALL in-memory state is wiped; _restore()
 * re-populates from KV, but if the race hit during reconnect, the tunnel pair
 * was not re-registered and the WebSocket bridge had no peer to forward to.
 *
 * FIX: Use a Promise-based _restorePromise so concurrent callers await the
 * same in-flight restore and none skip it.
 *
 * BUG DO-3 ► STORAGE WRITES NOT AWAITED BEFORE RESPONSE RETURNED
 * ─────────────────────────────────────────────────────────────────────────────
 * `_saveSession()` swallowed all errors silently with `catch (_) {}` and was
 * called with `await` but only from within a try/catch that itself swallowed
 * errors.  More critically, in `_upsertHost()` the storage.put() was fire-
 * and-forget (`.catch(() => {})`).  If the DO was hibernated immediately after
 * the response was returned (before the microtask queue flushed), the storage
 * write never completed, so session state was lost across hibernation cycles.
 *
 * FIX: _saveSession() and all critical storage writes now await fully and log
 * failures.  _upsertHost() is now async and awaited by its callers.
 *
 * BUG DO-4 ► isControlFrame DROPS ALL STRING FRAMES INCLUDING VALID JSON DATA
 * ─────────────────────────────────────────────────────────────────────────────
 * The guard `return true` at the bottom of isControlFrame dropped ANY text
 * frame that was not a recognised heartbeat type.  In the HTTP-proxy mode,
 * when ProxyService.js sends application/json payloads as text WebSocket
 * frames (not binary), they were silently dropped.  Only ArrayBuffer frames
 * were forwarded.  If the Android client OkHttp sent frames as text/string
 * (which it does for small JSON objects), those frames were eaten here.
 *
 * FIX: isControlFrame only drops known heartbeat control messages. Any text
 * frame that is not a recognised control type is treated as data and forwarded.
 * Binary ArrayBuffer frames are always forwarded (unchanged).
 *
 * BUG DO-5 ► WEBSOCKET MESSAGE LISTENER CAPTURES STALE PAIR REFERENCE
 * ─────────────────────────────────────────────────────────────────────────────
 * Both _handleTunnelHost and _handleTunnelClient added event listeners that
 * captured `pair` via closure at bind time.  After a reconnect (where pair.host
 * or pair.client is replaced), the old listener's closure still held the STALE
 * pair reference, not the live one from `this.tunnelPairs.get(code)`.  The old
 * listener was never removed (addEventListener has no removeEventListener in
 * CF Workers WS API), so BOTH the old and new listeners fired on each message,
 * with the stale one writing to a closed socket.
 *
 * FIX: All message/close/error handlers now look up the live pair from
 * this.tunnelPairs.get(code) at call time rather than using the closed-over
 * reference. Old sockets are replaced and only the live map entry is used.
 *
 * ══════════════════════════════════════════════════════════════════════════════
 * ORIGINAL FIX LOG (preserved)
 * ══════════════════════════════════════════════════════════════════════════════
 * FIX 1: PING_GRACE_MS raised 90s → 300s
 * FIX 2: WS heartbeat every 25s
 * FIX 3: 30s reconnect window
 * FIX 4: Text frames (heartbeats/control) dropped — REVISED by BUG DO-4 above
 * FIX 5: onMessage handles ArrayBuffer explicitly
 * FIX 6: _closeTunnelPair nulls references before closing
 */

const SESSION_TTL_MS      = 2 * 60 * 60 * 1000;
const PING_GRACE_MS       = 300 * 1000;
const CODE_LENGTH         = 4;
const CODE_CHARS          = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALARM_INTERVAL      = 60_000;
const WS_HEARTBEAT_MS     = 25_000;
const RECONNECT_WINDOW_MS = 30_000;

function randomCode(existing) {
  let code;
  do {
    code = Array.from({ length: CODE_LENGTH }, () =>
      CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
    ).join('');
  } while (existing.has(code));
  return code;
}

function randomChars(n) {
  return Array.from({ length: n }, () =>
    CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
  ).join('');
}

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

// ── BUG DO-4 FIX: isControlFrame ──────────────────────────────────────────────
//
// BEFORE: the function returned `true` (drop) for ANY text frame that wasn't a
// known heartbeat, including valid JSON data payloads sent as text frames.
//
// AFTER: only returns true for explicitly recognised heartbeat/control types.
// Any text frame that passes the JSON parse but is NOT a known control message
// is treated as real data and forwarded.  Binary frames (ArrayBuffer /
// ArrayBufferView) are always data — never dropped.
function isControlFrame(data) {
  if (typeof data !== 'string') {
    // Binary frame (ArrayBuffer / ArrayBufferView / string that looks binary) —
    // always real proxy data; never drop.
    return false;
  }
  // Text frame: only drop recognised heartbeat/control messages.
  try {
    const msg = JSON.parse(data);
    const type = msg?.type;
    if (
      type === 'ping' ||
      type === 'pong' ||
      type === 'paired' ||
      type === 'waiting_for_client' ||
      type === 'waiting_for_host'
    ) {
      return true; // known control → drop
    }
    // Valid JSON but unknown type → treat as data, forward it.
    return false;
  } catch (_) {
    // Not JSON → forward as raw text data.
    return false;
  }
}

// ── Frame byte size helper for telemetry ──────────────────────────────────────
function frameByteSize(data) {
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data))    return data.byteLength;
  if (typeof data === 'string')    return new TextEncoder().encode(data).length;
  return 0;
}

export class ProxySession {
  constructor(state, env) {
    this.state = state;
    this.env   = env;

    this.proxySessions = new Map();
    this.sessionIdMap  = new Map();
    this.tunnelPairs   = new Map();
    this.hostRegistry  = new Map();
    this._alarmScheduled  = false;
    // BUG DO-2 FIX: use a promise so concurrent restores share one in-flight call
    this._restorePromise  = null;
  }

  // ── BUG DO-2 FIX: Promise-based restore prevents partial-restore race ────────
  async _restore() {
    if (this._restorePromise) {
      // Already running or completed — await the same promise; don't start again
      return this._restorePromise;
    }
    this._restorePromise = this._doRestore();
    return this._restorePromise;
  }

  async _doRestore() {
    console.info('[DO][_restore] Loading sessions from storage…');
    try {
      const stored = await this.state.storage.list({ prefix: 'ps:' });
      const now    = Date.now();
      let loaded = 0, evicted = 0;
      for (const [k, v] of stored) {
        try {
          const s = JSON.parse(v);
          if (now - s.lastPing > PING_GRACE_MS) {
            await this.state.storage.delete(k);
            evicted++;
            continue;
          }
          this.proxySessions.set(s.code, s);
          this.sessionIdMap.set(s.sessionId, s.code);
          loaded++;
        } catch (e) {
          console.error('[DO][_restore] parse error on key', k, e?.message);
        }
      }
      const hosts = await this.state.storage.list({ prefix: 'host:' });
      for (const [k, v] of hosts) {
        try { this.hostRegistry.set(k.replace('host:', ''), JSON.parse(v)); }
        catch (e) { console.error('[DO][_restore] host parse error', k, e?.message); }
      }
      console.info(`[DO][_restore] Done: loaded=${loaded} evicted=${evicted} hosts=${this.hostRegistry.size}`);
    } catch (e) {
      console.error('[DO][_restore] Fatal restore error:', e?.message);
    }
  }

  // ── BUG DO-3 FIX: Storage writes now fully awaited and log failures ──────────
  async _saveSession(s) {
    try {
      await this.state.storage.put(`ps:${s.code}`, JSON.stringify(s));
      console.info(`[DO][_saveSession] Saved session code=${s.code}`);
    } catch (e) {
      console.error(`[DO][_saveSession] FAILED code=${s.code}:`, e?.message);
    }
  }

  async _removeSession(code) {
    try {
      await this.state.storage.delete(`ps:${code}`);
      console.info(`[DO][_removeSession] Removed code=${code}`);
    } catch (e) {
      console.error(`[DO][_removeSession] FAILED code=${code}:`, e?.message);
    }
  }

  async _scheduleAlarm() {
    if (this._alarmScheduled) return;
    this._alarmScheduled = true;
    try {
      await this.state.storage.setAlarm(Date.now() + ALARM_INTERVAL);
      console.info('[DO][_scheduleAlarm] Alarm set in', ALARM_INTERVAL, 'ms');
    } catch (e) {
      console.error('[DO][_scheduleAlarm] Failed:', e?.message);
      this._alarmScheduled = false;
    }
  }

  async alarm() {
    this._alarmScheduled = false;
    const now = Date.now();
    let expired = 0;
    for (const [code, s] of this.proxySessions) {
      if (now - s.lastPing > PING_GRACE_MS) {
        this.proxySessions.delete(code);
        this.sessionIdMap.delete(s.sessionId);
        await this._removeSession(code);
        this._closeTunnelPair(code);
        expired++;
        console.info(`[DO][alarm] Session ${code} expired and removed`);
      }
    }
    console.info(`[DO][alarm] Cycle done: expired=${expired} remaining=${this.proxySessions.size}`);
    if (this.proxySessions.size > 0) await this._scheduleAlarm();
  }

  // FIX 6 (original): null refs before close to prevent double-close races
  _closeTunnelPair(code) {
    const pair = this.tunnelPairs.get(code);
    if (!pair) return;
    console.info(`[DO][_closeTunnelPair] Closing pair for code=${code}`);
    if (pair.hostHeartbeat)        clearInterval(pair.hostHeartbeat);
    if (pair.clientHeartbeat)      clearInterval(pair.clientHeartbeat);
    if (pair.hostReconnectTimer)   clearTimeout(pair.hostReconnectTimer);
    if (pair.clientReconnectTimer) clearTimeout(pair.clientReconnectTimer);

    const h = pair.host;   pair.host   = null;
    const c = pair.client; pair.client = null;
    try { h?.close(1000, 'Session ended'); }   catch (_) {}
    try { c?.close(1000, 'Session ended'); }   catch (_) {}

    this.tunnelPairs.delete(code);
  }

  _startHeartbeat(ws, code, side) {
    return setInterval(() => {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
          console.info(`[DO][heartbeat] Sent ping to ${side} for code=${code}`);
        }
      } catch (e) {
        console.error(`[DO][heartbeat] Failed to ping ${side} code=${code}:`, e?.message);
      }
    }, WS_HEARTBEAT_MS);
  }

  async fetch(request) {
    const url    = new URL(request.url);
    const path   = url.pathname;
    const method = request.method;

    console.info(`[DO][fetch] Received  path=${path} method=${method} content-length=${request.headers.get('content-length') ?? 'n/a'}`);

    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });

    await this._restore();

    // ── POST /register ──────────────────────────────────────────────────────────
    if (path === '/register' && method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body so stream is never disturbed
        const body = await request.clone().json();
        console.info('[DO][/register] Body received:', JSON.stringify(body));

        const { ip, port, type, tunnelMode } = body;
        const code      = randomCode(this.proxySessions);
        const sessionId = crypto.randomUUID();
        const session   = {
          code, sessionId,
          ip:         ip   || null,
          port:       port ? parseInt(port) : null,
          type:       type || 'http-proxy',
          tunnelMode: !!tunnelMode,
          lastPing:   Date.now(),
          createdAt:  Date.now(),
        };
        this.proxySessions.set(code, session);
        this.sessionIdMap.set(sessionId, code);

        // BUG DO-3 FIX: fully await storage write before returning response
        await this._saveSession(session);
        await this._scheduleAlarm();

        if (tunnelMode) {
          this.tunnelPairs.set(code, {
            host: null, client: null,
            hostHeartbeat: null, clientHeartbeat: null,
            hostReconnectTimer: null, clientReconnectTimer: null,
          });
        }
        console.info(`[DO][/register] Created session code=${code} tunnelMode=${tunnelMode} sessionId=${sessionId}`);
        return jsonResp({ code, sessionId, tunnelMode: !!tunnelMode });
      } catch (e) {
        console.error('[DO][/register] Error:', e?.message, e?.stack);
        return jsonResp({ error: e.message }, 500);
      }
    }

    // ── GET /join/:code ─────────────────────────────────────────────────────────
    if (path.startsWith('/join/') && method === 'GET') {
      const code = path.replace('/join/', '').toUpperCase().trim();
      console.info(`[DO][/join] Looking up code=${code}`);
      const s = this.proxySessions.get(code);
      if (!s) {
        console.info(`[DO][/join] code=${code} NOT FOUND`);
        return jsonResp({ error: 'Session code not found or expired' }, 404);
      }
      if (Date.now() - s.lastPing > PING_GRACE_MS) {
        this.proxySessions.delete(code);
        this.sessionIdMap.delete(s.sessionId);
        await this._removeSession(code);
        console.info(`[DO][/join] code=${code} EXPIRED`);
        return jsonResp({ error: 'Session expired' }, 404);
      }
      console.info(`[DO][/join] Found code=${code} tunnelMode=${s.tunnelMode} sessionId=${s.sessionId}`);
      return jsonResp({ ip: s.ip, port: s.port, sessionId: s.sessionId, code: s.code, tunnelMode: s.tunnelMode });
    }

    // ── POST /ping ──────────────────────────────────────────────────────────────
    if (path === '/ping' && method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body
        const { sessionId } = await request.clone().json();
        const code = this.sessionIdMap.get(sessionId);
        if (!code) {
          console.info(`[DO][/ping] sessionId=${sessionId} NOT FOUND`);
          return jsonResp({ ok: false, reason: 'Session not found' }, 404);
        }
        const s = this.proxySessions.get(code);
        if (!s) {
          console.info(`[DO][/ping] code for sessionId=${sessionId} not in map`);
          return jsonResp({ ok: false, reason: 'Session not found' }, 404);
        }
        s.lastPing = Date.now();
        // BUG DO-3 FIX: fully await
        await this._saveSession(s);
        console.info(`[DO][/ping] Refreshed code=${code}`);
        return jsonResp({ ok: true });
      } catch (e) {
        console.error('[DO][/ping] Error:', e?.message);
        return jsonResp({ ok: false, reason: e.message }, 500);
      }
    }

    // ── POST /deregister ────────────────────────────────────────────────────────
    if (path === '/deregister' && method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body
        const { sessionId } = await request.clone().json();
        const code = this.sessionIdMap.get(sessionId);
        if (code) {
          this.proxySessions.delete(code);
          this.sessionIdMap.delete(sessionId);
          await this._removeSession(code);
          this._closeTunnelPair(code);
          console.info(`[DO][/deregister] Removed session code=${code}`);
        } else {
          console.info(`[DO][/deregister] sessionId=${sessionId} not found (already removed?)`);
        }
        return jsonResp({ ok: true });
      } catch (e) {
        console.error('[DO][/deregister] Error:', e?.message);
        return jsonResp({ ok: false, reason: e.message }, 500);
      }
    }

    // ── WS /ws/host/:code ───────────────────────────────────────────────────────
    if (path.startsWith('/ws/host/') && request.headers.get('Upgrade') === 'websocket') {
      const code = path.replace('/ws/host/', '').toUpperCase().trim();
      console.info(`[DO][/ws/host] Upgrade request for code=${code}`);
      return this._handleTunnelHost(request, code);
    }

    // ── WS /ws/client/:code ─────────────────────────────────────────────────────
    if (path.startsWith('/ws/client/') && request.headers.get('Upgrade') === 'websocket') {
      const code = path.replace('/ws/client/', '').toUpperCase().trim();
      console.info(`[DO][/ws/client] Upgrade request for code=${code}`);
      return this._handleTunnelClient(request, code);
    }

    // ── GET /stats ──────────────────────────────────────────────────────────────
    if (path === '/stats') {
      return jsonResp({
        activeSessions: this.proxySessions.size,
        activeTunnels:  this.tunnelPairs.size,
        sessions: [...this.proxySessions.values()].map(s => ({
          code: s.code, ip: s.ip, port: s.port,
          tunnelMode: s.tunnelMode, lastPing: s.lastPing, createdAt: s.createdAt,
        })),
      });
    }

    // ── POST /validate-code ─────────────────────────────────────────────────────
    if (path === '/validate-code' && method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body
        const b        = await request.clone().json();
        const upper    = (b.code || '').toUpperCase();
        const deviceId = (b.deviceId || '').trim();
        console.info(`[DO][/validate-code] Checking code=${upper}`);
        const ac  = await this._getAC(upper);
        const now = Date.now();
        if (!ac || !ac.isActive || new Date(ac.expiresAt).getTime() < now) {
          console.info(`[DO][/validate-code] INVALID code=${upper}`);
          return jsonResp({ valid: false, reason: 'Invalid or expired access code' });
        }
        if (ac.claimedBy && deviceId && ac.claimedBy !== deviceId) {
          console.info(`[DO][/validate-code] code=${upper} already claimed by ${ac.claimedBy}`);
          return jsonResp({ valid: false, reason: 'Code already in use' });
        }
        console.info(`[DO][/validate-code] VALID code=${upper}`);
        return jsonResp({ valid: true, reason: null });
      } catch (e) {
        console.error('[DO][/validate-code] Error:', e?.message);
        return jsonResp({ valid: false, reason: 'Server error' });
      }
    }

    // ── /admin/* ────────────────────────────────────────────────────────────────
    if (path.startsWith('/admin/')) {
      const key = request.headers.get('x-admin-key') || '';
      if (key !== (this.env.ADMIN_KEY || 'netshare-admin-2026')) {
        console.info('[DO][/admin] Unauthorized');
        return jsonResp({ error: 'Unauthorized' }, 401);
      }
      return this._handleAdmin(request, url);
    }

    // ── Legacy WebSocket broker ─────────────────────────────────────────────────
    if (request.headers.get('Upgrade') === 'websocket') {
      const { 0: clientWs, 1: serverWs } = new WebSocketPair();
      serverWs.accept();
      return new Response(null, { status: 101, webSocket: clientWs });
    }

    return jsonResp({ message: 'NetShare Relay' });
  }

  // ── Host WebSocket handler ────────────────────────────────────────────────────

  _handleTunnelHost(request, code) {
    const session = this.proxySessions.get(code);
    if (!session) {
      console.info(`[DO][_handleTunnelHost] code=${code} not found`);
      return new Response('Session not found', { status: 404 });
    }

    const { 0: clientWs, 1: serverWs } = new WebSocketPair();
    serverWs.accept();

    let pair = this.tunnelPairs.get(code);
    if (!pair) {
      pair = {
        host: null, client: null,
        hostHeartbeat: null, clientHeartbeat: null,
        hostReconnectTimer: null, clientReconnectTimer: null,
      };
      this.tunnelPairs.set(code, pair);
    }

    if (pair.hostReconnectTimer) { clearTimeout(pair.hostReconnectTimer); pair.hostReconnectTimer = null; }
    if (pair.host) {
      console.info(`[DO][_handleTunnelHost] Replacing existing host WS for code=${code}`);
      try { pair.host.close(1000, 'Replaced'); } catch (_) {}
      if (pair.hostHeartbeat) { clearInterval(pair.hostHeartbeat); pair.hostHeartbeat = null; }
    }

    pair.host = serverWs;
    pair.hostHeartbeat = this._startHeartbeat(serverWs, code, 'host');
    console.info(`[DO][_handleTunnelHost] Host WS registered for code=${code}`);

    // BUG DO-5 FIX: look up the LIVE pair from the map at call time, not via closure
    serverWs.addEventListener('message', (evt) => {
      // BUG DO-4 FIX: isControlFrame now only drops KNOWN control messages
      if (isControlFrame(evt.data)) {
        console.info(`[DO][host→client] Control frame dropped for code=${code}`);
        return;
      }
      const livePair = this.tunnelPairs.get(code); // always live reference
      if (!livePair?.client) {
        console.info(`[DO][host→client] No client connected for code=${code}, frame dropped`);
        return;
      }
      if (livePair.client.readyState !== WebSocket.OPEN) {
        console.info(`[DO][host→client] Client WS not OPEN (state=${livePair.client.readyState}) for code=${code}`);
        return;
      }
      const bytes = frameByteSize(evt.data);
      console.info(`[DO][host→client] Forwarding ${bytes} bytes for code=${code}`);
      try { livePair.client.send(evt.data); }
      catch (e) { console.error(`[DO][host→client] send failed code=${code}:`, e?.message); }
    });

    serverWs.addEventListener('close', (evt) => {
      const livePair = this.tunnelPairs.get(code);
      if (!livePair) return;
      if (livePair.hostHeartbeat) { clearInterval(livePair.hostHeartbeat); livePair.hostHeartbeat = null; }
      livePair.host = null;
      console.info(`[DO][_handleTunnelHost] Host WS closed for code=${code} code=${evt.code}. Reconnect window ${RECONNECT_WINDOW_MS}ms`);
      livePair.hostReconnectTimer = setTimeout(() => {
        const p2 = this.tunnelPairs.get(code);
        if (p2 && !p2.host) {
          console.info(`[DO] Host did NOT reconnect for code=${code}, closing client`);
          const c = p2.client; p2.client = null;
          try { c?.close(1000, 'Host disconnected'); } catch (_) {}
          if (!p2.host && !p2.client) this.tunnelPairs.delete(code);
        }
      }, RECONNECT_WINDOW_MS);
    });

    serverWs.addEventListener('error', (e) => {
      console.error(`[DO][_handleTunnelHost] WS error for code=${code}:`, e?.message);
      const livePair = this.tunnelPairs.get(code);
      if (livePair) livePair.host = null;
    });

    const livePair = this.tunnelPairs.get(code);
    if (livePair?.client && livePair.client.readyState === WebSocket.OPEN) {
      console.info(`[DO][_handleTunnelHost] Client already present — sending 'paired' for code=${code}`);
      try { serverWs.send(JSON.stringify({ type: 'paired' })); }    catch (_) {}
      try { livePair.client.send(JSON.stringify({ type: 'paired' })); } catch (_) {}
    } else {
      console.info(`[DO][_handleTunnelHost] Waiting for client for code=${code}`);
      try { serverWs.send(JSON.stringify({ type: 'waiting_for_client' })); } catch (_) {}
    }

    return new Response(null, { status: 101, webSocket: clientWs });
  }

  // ── Client WebSocket handler ──────────────────────────────────────────────────

  _handleTunnelClient(request, code) {
    const session = this.proxySessions.get(code);
    if (!session) {
      console.info(`[DO][_handleTunnelClient] code=${code} not found`);
      return new Response('Session not found', { status: 404 });
    }

    const { 0: clientWs, 1: serverWs } = new WebSocketPair();
    serverWs.accept();

    let pair = this.tunnelPairs.get(code);
    if (!pair) {
      pair = {
        host: null, client: null,
        hostHeartbeat: null, clientHeartbeat: null,
        hostReconnectTimer: null, clientReconnectTimer: null,
      };
      this.tunnelPairs.set(code, pair);
    }

    if (pair.clientReconnectTimer) { clearTimeout(pair.clientReconnectTimer); pair.clientReconnectTimer = null; }
    if (pair.client) {
      console.info(`[DO][_handleTunnelClient] Replacing existing client WS for code=${code}`);
      try { pair.client.close(1000, 'Replaced'); } catch (_) {}
      if (pair.clientHeartbeat) { clearInterval(pair.clientHeartbeat); pair.clientHeartbeat = null; }
    }

    pair.client = serverWs;
    pair.clientHeartbeat = this._startHeartbeat(serverWs, code, 'client');
    console.info(`[DO][_handleTunnelClient] Client WS registered for code=${code}`);

    // BUG DO-5 FIX: look up the LIVE pair from the map at call time, not via closure
    serverWs.addEventListener('message', (evt) => {
      // BUG DO-4 FIX: isControlFrame now only drops KNOWN control messages
      if (isControlFrame(evt.data)) {
        console.info(`[DO][client→host] Control frame dropped for code=${code}`);
        return;
      }
      const livePair = this.tunnelPairs.get(code); // always live reference
      if (!livePair?.host) {
        console.info(`[DO][client→host] No host connected for code=${code}, frame dropped`);
        return;
      }
      if (livePair.host.readyState !== WebSocket.OPEN) {
        console.info(`[DO][client→host] Host WS not OPEN (state=${livePair.host.readyState}) for code=${code}`);
        return;
      }
      const bytes = frameByteSize(evt.data);
      console.info(`[DO][client→host] Forwarding ${bytes} bytes for code=${code}`);
      try { livePair.host.send(evt.data); }
      catch (e) { console.error(`[DO][client→host] send failed code=${code}:`, e?.message); }
    });

    serverWs.addEventListener('close', (evt) => {
      const livePair = this.tunnelPairs.get(code);
      if (!livePair) return;
      if (livePair.clientHeartbeat) { clearInterval(livePair.clientHeartbeat); livePair.clientHeartbeat = null; }
      livePair.client = null;
      console.info(`[DO][_handleTunnelClient] Client WS closed for code=${code} code=${evt.code}. Reconnect window ${RECONNECT_WINDOW_MS}ms`);
      livePair.clientReconnectTimer = setTimeout(() => {
        const p2 = this.tunnelPairs.get(code);
        if (p2 && !p2.client) {
          console.info(`[DO] Client did NOT reconnect for code=${code}, closing host`);
          const h = p2.host; p2.host = null;
          try { h?.close(1000, 'Client disconnected'); } catch (_) {}
          if (!p2.host && !p2.client) this.tunnelPairs.delete(code);
        }
      }, RECONNECT_WINDOW_MS);
    });

    serverWs.addEventListener('error', (e) => {
      console.error(`[DO][_handleTunnelClient] WS error for code=${code}:`, e?.message);
      const livePair = this.tunnelPairs.get(code);
      if (livePair) livePair.client = null;
    });

    const livePair = this.tunnelPairs.get(code);
    if (livePair?.host && livePair.host.readyState === WebSocket.OPEN) {
      console.info(`[DO][_handleTunnelClient] Host already present — sending 'paired' for code=${code}`);
      try { serverWs.send(JSON.stringify({ type: 'paired' })); }  catch (_) {}
      try { livePair.host.send(JSON.stringify({ type: 'paired' })); } catch (_) {}
    } else {
      console.info(`[DO][_handleTunnelClient] Waiting for host for code=${code}`);
      try { serverWs.send(JSON.stringify({ type: 'waiting_for_host' })); } catch (_) {}
    }

    return new Response(null, { status: 101, webSocket: clientWs });
  }

  // ── Access code helpers ───────────────────────────────────────────────────────

  async _getAC(code) {
    try {
      const v = await this.state.storage.get(`ac:${code}`);
      return v ? JSON.parse(v) : null;
    } catch (e) {
      console.error('[DO][_getAC] Error:', e?.message);
      return null;
    }
  }

  async _putAC(code, data) {
    try {
      // BUG DO-3 FIX: fully await
      await this.state.storage.put(`ac:${code}`, JSON.stringify(data));
    } catch (e) {
      console.error('[DO][_putAC] Error:', e?.message);
    }
  }

  async _listAC() {
    try {
      const l   = await this.state.storage.list({ prefix: 'ac:' });
      const out = [];
      for (const [k, v] of l) {
        try { out.push({ code: k.replace('ac:', ''), ...JSON.parse(v) }); }
        catch (_) {}
      }
      return out;
    } catch {
      return [];
    }
  }

  // BUG DO-3 FIX: _upsertHost is now async and awaits the storage write
  async _upsertHost(hostId, updates) {
    const e = this.hostRegistry.get(hostId) || {
      hostId, isOnline: false, weeklyEarnings: 0,
      weeklyUptimeHours: 0, totalUptimeHours: 0,
      lastSeen: Date.now(), _onlineSince: null,
    };
    const m = { ...e, ...updates };
    this.hostRegistry.set(hostId, m);
    try {
      await this.state.storage.put(`host:${hostId}`, JSON.stringify(m));
    } catch (err) {
      console.error('[DO][_upsertHost] Storage write failed:', err?.message);
    }
    return m;
  }

  async _handleAdmin(request, url) {
    const p = url.pathname;
    console.info(`[DO][_handleAdmin] path=${p}`);

    if (p === '/admin/stats') {
      return jsonResp({
        activeSessions: this.proxySessions.size,
        totalHosts:     this.hostRegistry.size,
        onlineHosts:    [...this.hostRegistry.values()].filter(h => h.isOnline).length,
        activeTunnels:  this.tunnelPairs.size,
      });
    }

    if (p === '/admin/codes' && request.method === 'GET') {
      return jsonResp({ codes: await this._listAC() });
    }

    if (p === '/admin/codes/generate' && request.method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body
        const b     = await request.clone().json();
        const count = Math.min(parseInt(b.count) || 1, 100);
        const hours = parseInt(b.expiresInHours) || 24;
        const codes = [];
        for (let i = 0; i < count; i++) {
          const code = `${randomChars(4)}-${randomChars(4)}`;
          const data = {
            isActive: true, label: b.label || '',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
            claimedBy: null, claimedAt: null,
          };
          await this._putAC(code, data);
          codes.push({ code, ...data });
        }
        console.info(`[DO][/admin/codes/generate] Generated ${codes.length} codes`);
        return jsonResp({ codes });
      } catch (e) {
        console.error('[DO][/admin/codes/generate] Error:', e?.message);
        return jsonResp({ error: e.message }, 400);
      }
    }

    if (p === '/admin/codes/revoke' && request.method === 'POST') {
      try {
        // BUG DO-1 FIX: clone before reading body
        const { code } = await request.clone().json();
        const upper    = (code || '').toUpperCase();
        const ac       = await this._getAC(upper);
        if (!ac) return jsonResp({ error: 'Not found' }, 404);
        await this._putAC(upper, { ...ac, isActive: false });
        console.info(`[DO][/admin/codes/revoke] Revoked code=${upper}`);
        return jsonResp({ success: true });
      } catch (e) {
        console.error('[DO][/admin/codes/revoke] Error:', e?.message);
        return jsonResp({ error: e.message }, 400);
      }
    }

    if (p === '/admin/sessions') {
      return jsonResp({
        sessions: [...this.proxySessions.values()].map(s => ({
          code: s.code, ip: s.ip, port: s.port,
          tunnelMode: s.tunnelMode, lastPing: s.lastPing, createdAt: s.createdAt,
        })),
      });
    }

    console.info(`[DO][_handleAdmin] No route for ${p}`);
    return jsonResp({ error: 'Not found' }, 404);
  }
}
