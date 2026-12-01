/*
FILE:      src/storage/oauth-store.ts
CREATED:   2026-12-01 10:06 +03
TASK:      #1569 job 192
AUTHOR:    Ethan (integration agent)
WHAT:      Stores the account's monday OAuth token record and the single-use authorize nonces (SecureStorage).
WHY:       the admin check calls the monday API with an OAuth token; sessions tokens cannot. The nonce binds the
           authorize round trip to the account and user who started it.
USAGE:     get/set/deleteOauth(accountId), createNonce / consumeNonce, purgeNonces.
DEPENDS:   storage/index (kv*). Keys: monday-oauth:<a>, monday-oauth-nonce:<a>:<nonce> (+ :__index).
NOTE:      the token record keeps what the token endpoint returned: access_token always; refresh_token and
           expires_in only when present (OAuth 2.1). The flow in use is confirmed at the live test.
*/
import { randomBytes } from 'crypto';
import { kvGet, kvSet, kvDelete, kvIndexAdd, kvIndexRemove, kvList } from './index';

export interface OauthRecord {
  token: string;
  refresh?: string;
  exp?: number; // epoch ms, only when the endpoint sent expires_in
  userId: string; // the admin who authorized
  at: number;
}
export interface NonceRecord { accountId: string; userId: string; exp: number }

export const NONCE_TTL_MS = 10 * 60 * 1000;
const MAX_NONCES = 10; // per account, oldest dropped
const KT = (a: string) => `monday-oauth:${a}`;
const NP = (a: string) => `monday-oauth-nonce:${a}`;

export async function getOauth(a: string): Promise<OauthRecord | null> {
  return kvGet<OauthRecord>(KT(a));
}
export async function setOauth(a: string, r: OauthRecord): Promise<void> {
  await kvSet(KT(a), r);
}
export async function deleteOauth(a: string): Promise<void> {
  if ((await kvGet<unknown>(KT(a))) !== null) await kvDelete(KT(a));
}

// 2026-12-01 10:06 +03: nonce = 32 hex chars; state on the wire is "<accountId>.<nonce>". #1569 job 192
export async function createNonce(accountId: string, userId: string, now: number = Date.now()): Promise<string> {
  const nonce = randomBytes(16).toString('hex');
  const existing = await kvList(NP(accountId));
  for (const k of existing.slice(0, Math.max(0, existing.length - (MAX_NONCES - 1)))) {
    const id = k.slice(NP(accountId).length + 1);
    await kvDelete(k);
    await kvIndexRemove(NP(accountId), id);
  }
  await kvSet(`${NP(accountId)}:${nonce}`, { accountId, userId, exp: now + NONCE_TTL_MS } as NonceRecord);
  await kvIndexAdd(NP(accountId), nonce);
  return `${accountId}.${nonce}`;
}

/** Returns the record and deletes it (single use). Null when unknown, replayed or expired. */
export async function consumeNonce(state: string, now: number = Date.now()): Promise<NonceRecord | null> {
  const m = /^([0-9]{1,20})\.([0-9a-f]{32})$/.exec(state);
  if (!m) return null;
  const key = `${NP(m[1])}:${m[2]}`;
  const rec = await kvGet<NonceRecord>(key);
  if (!rec) return null;
  await kvDelete(key);
  await kvIndexRemove(NP(m[1]), m[2]);
  if (rec.exp < now || rec.accountId !== m[1]) return null;
  return rec;
}
