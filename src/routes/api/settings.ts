import { Router } from 'express';
import { mondayAuth, AuthedRequest } from '../../middleware/monday-jwt';
import { getConfig, setConfig } from '../../storage/config-store';
import { getKwtCreds, setKwtCreds, deleteKwtCreds } from '../../storage/secret-store';
import { KwtSmsClient } from '../../core/kwtsms-client';
// 2026-11-24 18:37 +03: F1 uninstall reuses the full purge; F7 admin-only writes and input limits. Job 120 monday review board.
import { purgeAccount } from '../../storage/purge';
import { requireAdmin, requireAdminFresh, MAX_NOTIF_RECIPIENTS } from '../../core/limits';
// 2026-12-01 10:10 +03: authorize round trip, disconnect drops the OAuth token. #1569 job 192
import { createNonce, deleteOauth } from '../../storage/oauth-store';
import { getEnv } from '../../core/monday-env';

const router = Router();
const client = new KwtSmsClient();

// 2026-12-01 10:10 +03: start the OAuth round trip. Not admin-gated (no token exists yet); the callback refuses non-admins. #1569 job 192
router.post('/authorize-url', mondayAuth, async (req: AuthedRequest, res) => {
  const m = req.monday!;
  if (m.viaSigningSecret || !/^[0-9]+$/.test(m.accountId) || !/^[0-9]+$/.test(m.userId)) {
    res.status(403).json({ error: 'admin-required' });
    return;
  }
  const state = await createNonce(m.accountId, m.userId);
  const q = new URLSearchParams({
    client_id: getEnv('MONDAY_CLIENT_ID'),
    redirect_uri: getEnv('MONDAY_REDIRECT_URI'),
    state,
  });
  res.json({ url: `https://auth.monday.com/oauth2/authorize?${q.toString()}` });
});

router.get('/', mondayAuth, async (req: AuthedRequest, res) => {
  const cfg = await getConfig(req.monday!.accountId);
  const creds = await getKwtCreds(req.monday!.accountId);
  res.json({
    ...cfg,
    username: creds ? creds.username : null,
  });
});

router.put('/', mondayAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const cfg = await getConfig(req.monday!.accountId);
  // 2026-11-24 18:37 +03: F7 bound the free-form fields. Job 120.
  if (Array.isArray(req.body?.notifRecipients) && req.body.notifRecipients.length > MAX_NOTIF_RECIPIENTS) {
    res.status(400).json({ error: 'too-many-recipients' });
    return;
  }
  if ('defaultSenderId' in (req.body ?? {}) && (typeof req.body.defaultSenderId !== 'string' || req.body.defaultSenderId.length > 32)) {
    res.status(400).json({ error: 'invalid-sender-id' });
    return;
  }
  const allowed: (keyof typeof cfg)[] = [
    'defaultSenderId',
    'defaultCountryPrefix',
    'testMode',
    'globalEnabled',
    'notifRecipients',
    'notifEvents',
  ];
  for (const k of allowed) {
    if (k in req.body) (cfg as any)[k] = req.body[k];
  }
  await setConfig(req.monday!.accountId, cfg);
  res.json({ ok: true });
});

router.post('/connect', mondayAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const { username, password } = req.body as { username: string; password: string };
  if (!username || !password) {
    res.status(400).json({ error: 'generic' });
    return;
  }
  try {
    const bal = await client.balance({ username, password });
    const [sids, cov] = await Promise.all([
      client.senderIds({ username, password }),
      client.coverage({ username, password }),
    ]);
    await setKwtCreds(req.monday!.accountId, { username, password });
    const cfg = await getConfig(req.monday!.accountId);
    cfg.connected = true;
    cfg.balance = { amount: bal.amount, syncedAt: Date.now() };
    cfg.senderIds = sids;
    cfg.coverage = cov;
    if (!sids.find((s) => s.id === 'KWT-SMS' || s.name === 'KWT-SMS')) {
      cfg.defaultSenderId = sids[0]?.id ?? 'KWT-SMS';
    }
    cfg.lastSyncAt = Date.now();
    await setConfig(req.monday!.accountId, cfg);
    res.json({ ok: true });
  } catch {
    res.status(401).json({ error: 'generic' });
  }
});

// Re-sync balance / sender IDs / coverage using stored credentials. Called
// by the Reload button on the Connect card so the user can refresh gateway
// state without re-entering their password.
router.post('/reload', mondayAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const creds = await getKwtCreds(req.monday!.accountId);
  if (!creds) {
    res.status(400).json({ error: 'not-connected' });
    return;
  }
  try {
    const [bal, sids, cov] = await Promise.all([
      client.balance(creds),
      client.senderIds(creds),
      client.coverage(creds),
    ]);
    const cfg = await getConfig(req.monday!.accountId);
    cfg.balance = { amount: bal.amount, syncedAt: Date.now() };
    cfg.senderIds = sids;
    cfg.coverage = cov;
    cfg.lastSyncAt = Date.now();
    await setConfig(req.monday!.accountId, cfg);
    res.json({ ok: true, balance: cfg.balance, senderIds: sids, coverage: cov });
  } catch {
    res.status(502).json({ error: 'gateway' });
  }
});

router.post('/disconnect', mondayAuth, requireAdminFresh, async (req: AuthedRequest, res) => {
  await deleteKwtCreds(req.monday!.accountId);
  await deleteOauth(req.monday!.accountId); // 2026-12-01 10:10 +03: drop the stored monday token too. #1569 job 192
  const cfg = await getConfig(req.monday!.accountId);
  cfg.connected = false;
  await setConfig(req.monday!.accountId, cfg);
  res.json({ ok: true });
});

router.post('/uninstall', mondayAuth, requireAdminFresh, async (req: AuthedRequest, res) => {
  // 2026-11-24 18:37 +03: F1 purge every key, not just creds and config. Job 120.
  await purgeAccount(req.monday!.accountId);
  res.json({ ok: true });
});

export default router;
