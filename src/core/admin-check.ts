/*
FILE:      src/core/admin-check.ts
CREATED:   2026-12-01 10:10 +03
TASK:      #1569 job 192
AUTHOR:    Ethan (integration agent)
WHAT:      Real account-admin check for settings writes: asks monday (users { kind }) with the account's stored OAuth token.
WHY:       the session token carries only account_id and user_id, so the old requireAdmin failed open.
USAGE:     router.put('/', mondayAuth, requireAdmin, ...); requireAdminFresh skips the cache (disconnect, uninstall);
           checkAdmin(...) returns the verdict for GET /api/me/role.
DEPENDS:   storage/oauth-store, monday GraphQL API (API-Version pinned), token endpoint auth.monday.com/oauth2/token.
NOTE:      the OAuth flow our app gets (2.0 access_token only, or 2.1 with refresh_token and expires_in) is
           confirmed at the live test; both responses are handled by storing what is present.
Failure rules: no token -> 403 monday-authorize-required; definitive 401 -> token deleted, same 403; 5xx, 429,
timeout -> 503 admin-check-unavailable with Retry-After, token kept, never fail open (a positive verdict up to 1 h
old is still honoured). Cache per account+user: admin 60 s, not admin 30 s, one in-flight lookup per key.
*/
import type { Request, Response, NextFunction } from 'express';
import type { AuthedRequest } from '../middleware/monday-jwt';
import { getOauth, setOauth, deleteOauth } from '../storage/oauth-store';
import { getSecret, getEnv } from './monday-env';

export const MONDAY_API_URL = 'https://api.monday.com/v2';
export const MONDAY_API_VERSION = '2026-10'; // 2026-12-01 10:10 +03: pinned; users { kind } replaces deprecated is_admin. #1569 job 192
export const TOKEN_URL = 'https://auth.monday.com/oauth2/token';
const TIMEOUT_MS = 5000;
const POS_TTL = 60_000;
const NEG_TTL = 30_000;
const STALE_MAX = 60 * 60_000;

export type Verdict =
  | { ok: true }
  | { ok: false; status: 403; error: 'admin-required' | 'monday-authorize-required' }
  | { ok: false; status: 503; error: 'admin-check-unavailable' };

class Unavailable extends Error {}

interface Cached { admin: boolean; at: number }
const cache = new Map<string, Cached>();
const inflight = new Map<string, Promise<Verdict>>();

export function clearAdminCache(accountId?: string): void {
  if (!accountId) { cache.clear(); return; }
  for (const k of cache.keys()) if (k.startsWith(`${accountId}:`)) cache.delete(k);
}

function withTimeout(): AbortSignal {
  return AbortSignal.timeout(TIMEOUT_MS);
}

/** Returns a usable access token, refreshing when expired. Null = no usable token. Throws Unavailable on outage. */
async function usableToken(a: string): Promise<string | null> {
  const rec = await getOauth(a);
  if (!rec || !rec.token) return null;
  if (!rec.exp || rec.exp - 30_000 > Date.now()) return rec.token;
  if (!rec.refresh) return null;
  let r: globalThis.Response;
  try {
    r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: rec.refresh,
        client_id: getEnv('MONDAY_CLIENT_ID'),
        client_secret: getSecret('MONDAY_CLIENT_SECRET'),
      }),
      signal: withTimeout(),
    });
  } catch { throw new Unavailable(); }
  if (r.status >= 500 || r.status === 429) throw new Unavailable();
  if (!r.ok) { await deleteOauth(a); return null; }
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!j.access_token) { await deleteOauth(a); return null; }
  await setOauth(a, {
    ...rec,
    token: j.access_token,
    refresh: j.refresh_token ?? rec.refresh,
    exp: typeof j.expires_in === 'number' ? Date.now() + j.expires_in * 1000 : undefined,
    at: Date.now(),
  });
  return j.access_token;
}

/** One users { kind } lookup. Returns the kind, null when the user is unknown, 'invalid' on a definitive 401. */
async function lookupKind(token: string, userId: string): Promise<string | null | 'invalid'> {
  let r: globalThis.Response;
  try {
    r = await fetch(MONDAY_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': MONDAY_API_VERSION },
      body: JSON.stringify({ query: 'query($id:[ID!]){ users(ids:$id){ kind } }', variables: { id: [userId] } }),
      signal: withTimeout(),
    });
  } catch { throw new Unavailable(); }
  if (r.status === 401) return 'invalid';
  if (r.status >= 500 || r.status === 429 || !r.ok) throw new Unavailable();
  const j = (await r.json().catch(() => null)) as { data?: { users?: { kind?: string }[] }; errors?: unknown[] } | null;
  if (!j || j.errors || !j.data) throw new Unavailable();
  return j.data.users?.[0]?.kind ?? null;
}

async function verify(a: string, u: string, key: string): Promise<Verdict> {
  try {
    const token = await usableToken(a);
    if (!token) return { ok: false, status: 403, error: 'monday-authorize-required' };
    const kind = await lookupKind(token, u);
    if (kind === 'invalid') {
      await deleteOauth(a);
      return { ok: false, status: 403, error: 'monday-authorize-required' };
    }
    const admin = kind === 'admin';
    cache.set(key, { admin, at: Date.now() });
    return admin ? { ok: true } : { ok: false, status: 403, error: 'admin-required' };
  } catch (e) {
    if (!(e instanceof Unavailable)) throw e;
    const c = cache.get(key);
    if (c && c.admin && Date.now() - c.at <= STALE_MAX) return { ok: true };
    return { ok: false, status: 503, error: 'admin-check-unavailable' };
  }
}

export async function checkAdmin(m: AuthedRequest['monday'], opts: { fresh?: boolean } = {}): Promise<Verdict> {
  const denied: Verdict = { ok: false, status: 403, error: 'admin-required' };
  if (!m || !m.accountId || m.viaSigningSecret) return denied;
  if (m.isAdmin === false || m.isViewOnly === true || m.isGuest === true) return denied; // existing claim deny
  if (!/^[0-9]+$/.test(m.userId) || !/^[0-9]+$/.test(m.accountId)) return denied;
  const key = `${m.accountId}:${m.userId}`;
  if (!opts.fresh) {
    const c = cache.get(key);
    if (c && Date.now() - c.at < (c.admin ? POS_TTL : NEG_TTL)) return c.admin ? { ok: true } : denied;
    const p = inflight.get(key);
    if (p) return p;
  } else {
    cache.delete(key);
  }
  const p = verify(m.accountId, m.userId, key).finally(() => inflight.delete(key));
  if (!opts.fresh) inflight.set(key, p);
  return p;
}

function middleware(fresh: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    checkAdmin((req as AuthedRequest).monday, { fresh }).then(
      (v) => {
        if (v.ok) { next(); return; }
        if (v.status === 503) res.setHeader('Retry-After', '5');
        res.status(v.status).json({ error: v.error });
      },
      () => { res.setHeader('Retry-After', '5'); res.status(503).json({ error: 'admin-check-unavailable' }); },
    );
  };
}

export const requireAdmin = middleware(false);
export const requireAdminFresh = middleware(true);
