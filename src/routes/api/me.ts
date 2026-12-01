/*
FILE:      src/routes/api/me.ts
CREATED:   2026-12-01 10:16 +03
TASK:      #1569 job 192
AUTHOR:    Ethan (integration agent)
WHAT:      GET /api/me/role: tells the settings screen if this user is an account admin, or the app needs authorizing.
WHY:       the UI shows read-only mode and the Authorize banner from this answer; the server still enforces on every write.
USAGE:     GET /api/me/role with the session token -> { role: 'admin' | 'member' | 'unauthorized' }.
DEPENDS:   core/admin-check
*/
import { Router } from 'express';
import { mondayAuth, AuthedRequest } from '../../middleware/monday-jwt';
import { checkAdmin } from '../../core/admin-check';

const router = Router();

router.get('/role', mondayAuth, async (req: AuthedRequest, res) => {
  const v = await checkAdmin(req.monday).catch(() => null);
  if (!v) { res.setHeader('Retry-After', '5'); res.status(503).json({ error: 'admin-check-unavailable' }); return; }
  if (v.ok) { res.json({ role: 'admin' }); return; }
  if (v.status === 503) { res.setHeader('Retry-After', '5'); res.status(503).json({ error: v.error }); return; }
  res.json({ role: v.error === 'monday-authorize-required' ? 'unauthorized' : 'member' });
});

export default router;
