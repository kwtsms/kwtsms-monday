import { Router } from 'express';
import { getSecret, getEnv } from '../core/monday-env';
// 2026-12-01 10:10 +03: the callback now checks state, exchanges the code, proves the authorizer is an account admin and
// stores the token for the admin check (core/admin-check). Before: the token was thrown away. #1569 job 192
import { consumeNonce, setOauth } from '../storage/oauth-store';
import { MONDAY_API_URL, MONDAY_API_VERSION, TOKEN_URL, clearAdminCache } from '../core/admin-check';

const router = Router();

router.get('/callback', async (req, res) => {
  try {
    const code = String(req.query.code ?? '');
    if (!code) {
      res.status(400).send('missing code');
      return;
    }
    const nonce = await consumeNonce(String(req.query.state ?? ''));
    if (!nonce) {
      res.status(400).send('invalid or expired state');
      return;
    }
    const tokenRes = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: getEnv('MONDAY_CLIENT_ID'),
        client_secret: getSecret('MONDAY_CLIENT_SECRET'),
        code,
        redirect_uri: getEnv('MONDAY_REDIRECT_URI'),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) {
      res.status(500).send('token exchange failed');
      return;
    }
    // 2.0 answers access_token only; 2.1 adds refresh_token and expires_in. Keep what is present.
    const tok = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (!tok.access_token) {
      res.status(502).send('token exchange failed');
      return;
    }
    // 2026-12-01 16:18 +03: was `me { id kind account { id } }`, which needs me:read + account:read; live v21 grants only
    // boards:read/write, notifications:write, users:read (Developer Center, scopes locked). users(ids) needs users:read only.
    // The new token sees only its own account's users, so a token from another account returns no user (403). #1569 job 192
    const uRes = await fetch(MONDAY_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: tok.access_token, 'API-Version': MONDAY_API_VERSION },
      body: JSON.stringify({ query: 'query($id:[ID!]){ users(ids:$id){ id kind } }', variables: { id: [nonce.userId] } }),
      signal: AbortSignal.timeout(8000),
    });
    const uj = (await uRes.json().catch(() => null)) as { data?: { users?: { id?: unknown; kind?: string }[] } } | null;
    if (!uRes.ok || !Array.isArray(uj?.data?.users)) {
      res.status(502).send('could not verify the account');
      return;
    }
    const me = uj!.data!.users![0];
    if (!me || String(me.id) !== nonce.userId || me.kind !== 'admin') {
      res.status(403).send('only an account admin can authorize kwtSMS');
      return;
    }
    await setOauth(nonce.accountId, {
      token: tok.access_token,
      refresh: tok.refresh_token,
      exp: typeof tok.expires_in === 'number' ? Date.now() + tok.expires_in * 1000 : undefined,
      userId: nonce.userId,
      at: Date.now(),
    });
    clearAdminCache(nonce.accountId);
    res.redirect('/views/account-settings');
  } catch {
    res.status(500).send('authorization failed');
  }
});

export default router;
