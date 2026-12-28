import { Router } from 'express';
import { mondayAuth, AuthedRequest } from '../../middleware/monday-jwt';
import { send, SendTarget } from '../../core/send-pipeline';
// message and phone-list limits
import { checkMessage, checkTargets } from '../../core/limits';
import { usableToken } from '../../core/admin-check';
import { postBell } from '../../core/bell';

const router = Router();

router.post('/', mondayAuth, async (req: AuthedRequest, res) => {
  const { targets, body, senderIdOverride, source } = req.body as {
    targets: SendTarget[];
    body: string;
    senderIdOverride?: string;
    source?: 'item_view' | 'bulk';
  };
  const bad = checkTargets(targets) ?? checkMessage(body);
  if (bad) {
    res.status(400).json({ error: bad });
    return;
  }
  const mondayToken = (req.headers.authorization ?? '').replace(/^Bearer\s+/, '');
  const result = await send(targets, {
    accountId: req.monday!.accountId,
    source: source ?? 'item_view',
    body,
    senderIdOverride,
    mondayAccessToken: mondayToken,
    // a session token is not an API token, so the bell uses the account's stored token
    postBell: async (users, text) =>
      postBell(
        await usableToken(req.monday!.accountId).catch(() => null),
        String(targets.find((t) => t.boardId)?.boardId ?? ''),
        users,
        text,
      ),
  });
  res.json(result);
});

export default router;
