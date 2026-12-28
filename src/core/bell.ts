/*
FILE:      src/core/bell.ts
AUTHOR:    M Alhassoun
WHAT:      Sends a monday bell notification to the chosen users.
WHY:       monday needs a board as target and an API token. A session token from a view is not an API token.
USAGE:     await postBell(token, boardId, userIds, text)
DEPENDS:   fetch; admin-check for the API version and the stored account token.
*/
import { MONDAY_API_URL, MONDAY_API_VERSION } from './admin-check';

const TIMEOUT_MS = 5000;
const QUERY = `mutation($userId: ID!, $text: String!, $target: ID!) {
  create_notification(user_id: $userId, text: $text, target_id: $target, target_type: Project) { text }
}`;

/** Never throws. A refusal is logged with its code only, never with the text or a user. */
export async function postBell(token: string | null, boardId: string, userIds: string[], text: string): Promise<void> {
  if (!userIds.length) return;
  if (!token || !/^\d+$/.test(boardId)) {
    console.warn('bell: not sent,', token ? 'no board' : 'no monday token');
    return;
  }
  await Promise.all(userIds.map(async (userId) => {
    try {
      const r = await fetch(MONDAY_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': MONDAY_API_VERSION },
        body: JSON.stringify({ query: QUERY, variables: { userId, text, target: boardId } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const j = (await r.json().catch(() => null)) as { data?: { create_notification?: unknown } | null; errors?: { extensions?: { code?: string } }[] } | null;
      if (!r.ok || j?.errors?.length || !j?.data?.create_notification) {
        const code = String(j?.errors?.[0]?.extensions?.code ?? '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 60);
        console.warn('bell: refused by monday, HTTP', r.status, code);
      }
    } catch {
      console.warn('bell: monday not reachable');
    }
  }));
}
