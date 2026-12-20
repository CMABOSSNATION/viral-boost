/** EgoSMS (Pahappa Comms) JSON API. One endpoint. It answers HTTP 200 even when it fails, so only the Status field in the body counts. */
export interface EgoEnv { EGOSMS_USERNAME?: string; EGOSMS_PASSWORD?: string; EGOSMS_URL?: string }
export const egoConfigured = (env: EgoEnv) => !!env.EGOSMS_USERNAME && !!env.EGOSMS_PASSWORD;

export type EgoResult =
  | { ok: true; cost: number; code: string }
  | { ok: false; sent: false; message: string }       // EgoSMS said Failed: nothing was sent, safe to refund
  | { ok: false; sent: 'unknown'; message: string };  // timeout / network / unreadable answer: the messages MAY have gone out, so never send again

export async function egoSend(env: EgoEnv, msgs: { number: string; message: string; senderid: string }[]): Promise<EgoResult> {
  if (!egoConfigured(env)) return { ok: false, sent: false, message: 'SMS gateway is not configured' };
  if (msgs.length === 0 || msgs.length > 1000) return { ok: false, sent: false, message: 'A request must hold 1 to 1000 messages' };
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    const res = await fetch(env.EGOSMS_URL ?? 'https://comms.egosms.co/api/v1/json/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ method: 'SendSms', userdata: { username: env.EGOSMS_USERNAME, password: env.EGOSMS_PASSWORD }, msgdata: msgs.map((m) => ({ ...m, priority: 1 })) }),
    });
    const j = (await res.json().catch(() => null)) as { Status?: string; Message?: string; Cost?: number; MsgFollowUpUniqueCode?: string } | null;
    if (!j || typeof j.Status !== 'string') return { ok: false, sent: 'unknown', message: `unreadable answer (HTTP ${res.status})` };
    if (j.Status === 'OK') return { ok: true, cost: Number(j.Cost) || 0, code: String(j.MsgFollowUpUniqueCode ?? '') };
    return { ok: false, sent: false, message: String(j.Message ?? 'Failed').slice(0, 200) };
  } catch (e: any) {
    return { ok: false, sent: 'unknown', message: e?.name === 'AbortError' ? 'timed out' : 'network error' };
  } finally { clearTimeout(timer); }
}
