import { Router } from 'express';
import { getSecret, getEnv } from '../core/monday-env';
// 2026-12-01 10:10 +03: the callback now checks state, exchanges the code, proves the authorizer is an account admin and
// stores the token for the admin check (core/admin-check). Before: the token was thrown away. #1569 job 192
import { consumeNonce, setOauth } from '../storage/oauth-store';
import { MONDAY_API_URL, MONDAY_API_VERSION, TOKEN_URL, clearAdminCache } from '../core/admin-check';

const router = Router();

// 2026-12-01 21:05 +03: page shown after a good authorization (English and Arabic, no outside assets). #1569 c22796
const DONE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>kwtSMS authorized</title></head>
<body style="font-family:system-ui,sans-serif;background:#fff;color:#1b2330;max-width:520px;margin:60px auto;padding:0 20px;line-height:1.6">
<h1 style="font-size:20px">Done. kwtSMS is authorized.</h1>
<p>Close this tab, go back to kwtSMS in monday.com and press <b>Check again</b>.</p>
<p dir="rtl" lang="ar">تم تفويض kwtSMS. أغلق هذه الصفحة وارجع إلى kwtSMS في monday.com واضغط <b>تحقق مرة أخرى</b>.</p>
<script>setTimeout(function(){window.close()},1500)</script>
</body></html>`;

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
    // 2026-12-01 21:05 +03: was res.redirect('/views/account-settings'); outside monday that view has no session token and
    // showed "invalid-token". Now a plain done page that closes itself; the settings tab's "Check again" picks up the change.
    // Manager #968 c22796, tasks.json monday-callback-page. #1569
    res.set('Cache-Control', 'no-store').type('html').send(DONE_PAGE);
  } catch {
    res.status(500).send('authorization failed');
  }
});

export default router;
