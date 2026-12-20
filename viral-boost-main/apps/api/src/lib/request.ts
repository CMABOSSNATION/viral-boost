import type { Env } from '../env';
import { sha256Hex } from './crypto';

export async function ipHash(c: { req: { header(n: string): string | undefined }; env: Env }) {
  return (await sha256Hex(`${c.req.header('CF-Connecting-IP') ?? 'unknown'}|${c.env.IP_HASH_SALT}`)).slice(0, 32);
}
