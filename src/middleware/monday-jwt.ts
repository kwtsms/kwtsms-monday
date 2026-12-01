import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getSecret } from '../core/monday-env';
import { runWithToken } from '../core/request-token';

// monday session tokens (from monday.get('sessionToken')) are signed with the
// app's Client Secret. Recipe webhook signatures use the Signing Secret. We
// try Client Secret first and fall back to Signing Secret so both paths work
// through this single middleware. Secrets come from monday-code's SecretsManager
// (NOT process.env) when running on monday-code, with process.env fallback for
// local dev.

export interface MondayContext {
  accountId: string;
  userId: string;
  backToUrl?: string;
  // 2026-11-24 18:37 +03: F7 role flags, only set when the token carries them. Job 120.
  isAdmin?: boolean;
  isViewOnly?: boolean;
  isGuest?: boolean;
  // 2026-12-01 10:07 +03: set when the token was signed with the Signing Secret (recipe calls); never admin-capable. #1569 job 192
  viaSigningSecret?: boolean;
  // 2026-11-19 22:17 +03: recipe JWTs carry the monday API token here (docs: integration-authorization); it was dropped, so runRecipe fell back to the signature JWT and every item lookup failed, #1569
  shortLivedToken?: string;
}

export interface AuthedRequest extends Request {
  monday?: MondayContext;
}

// 2026-11-24 18:37 +03: F7 read optional role claims (dat.is_admin etc., or camelCase). Job 120.
function roles(p: Record<string, any>): { isAdmin?: boolean; isViewOnly?: boolean; isGuest?: boolean } {
  const d = p.dat ?? {};
  const pick = (a: string, b: string) => {
    const v = d[a] ?? p[a] ?? p[b];
    return typeof v === 'boolean' ? v : undefined;
  };
  return { isAdmin: pick('is_admin', 'isAdmin'), isViewOnly: pick('is_view_only', 'isViewOnly'), isGuest: pick('is_guest', 'isGuest') };
}

function verifyWith(token: string, secret: string): { payload: Record<string, unknown> | null; err: string | null } {
  if (!secret) return { payload: null, err: 'secret-empty' };
  try {
    const payload = jwt.verify(token, secret) as Record<string, unknown>;
    return { payload, err: null };
  } catch (e) {
    return { payload: null, err: (e as Error).message };
  }
}

export function mondayAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/, '');
  if (!token) {
    res.status(401).json({ error: 'missing-token' });
    return;
  }
  const CLIENT_SECRET = getSecret('MONDAY_CLIENT_SECRET');
  const SIGNING_SECRET = getSecret('MONDAY_SIGNING_SECRET');
  const clientTry = verifyWith(token, CLIENT_SECRET);
  if (clientTry.payload) {
    const payload = clientTry.payload;
    const dat = (payload as { dat?: { account_id?: unknown; user_id?: unknown } }).dat ?? {};
    req.monday = {
      accountId: String((payload as any).accountId ?? dat.account_id ?? ''),
      userId: String((payload as any).userId ?? dat.user_id ?? ''),
      backToUrl: (payload as any).backToUrl,
      ...roles(payload),
    };
    runWithToken(token, () => next());
    return;
  }
  const signingTry = verifyWith(token, SIGNING_SECRET);
  if (signingTry.payload) {
    const payload = signingTry.payload;
    const dat = (payload as { dat?: { account_id?: unknown; user_id?: unknown } }).dat ?? {};
    req.monday = {
      accountId: String((payload as any).accountId ?? dat.account_id ?? ''),
      userId: String((payload as any).userId ?? dat.user_id ?? ''),
      backToUrl: (payload as any).backToUrl,
      ...roles(payload),
      viaSigningSecret: true,
      shortLivedToken: (payload as { shortLivedToken?: string }).shortLivedToken, // 2026-11-19 22:17 +03: keep the recipe API token, #1569
    };
    runWithToken(token, () => next());
    return;
  }
  res.status(401).json({ error: 'invalid-token' });
}
