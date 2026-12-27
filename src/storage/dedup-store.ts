import { kvGet, kvSet, kvDelete } from './index';
import { createHash } from 'crypto';

export function dedupKey(to: string, body: string, senderId: string): string {
  return createHash('sha256').update(`${to}|${body}|${senderId}`).digest('hex');
}

const K = (a: string, hash: string) => `dedup:${a}:${hash}`;

export async function seen(a: string, hash: string): Promise<boolean> {
  const r = await kvGet<number>(K(a, hash));
  return r !== null;
}
export async function mark(a: string, hash: string): Promise<void> {
  await kvSet(K(a, hash), Date.now(), 60);
}

// monday re-sends an automation action for 30 minutes when it gets no 200 within a minute.
// One key per action id holds its claim time (storage has no TTL, so the time is the expiry);
// a per-account list only serves clean-up of old keys and the uninstall purge.
export const actionKey = (a: string, uuid: string) => `dedup:${a}:action:${uuid}`;
export const actionsKey = (a: string) => `dedup:${a}:actions`;
const ACTION_WINDOW_MS = 60 * 60 * 1000;
const ACTION_CAP = 1000;

/** True the first time this action id is seen within the window; records it before the caller sends. */
export async function claimAction(a: string, uuid: string, now: number = Date.now()): Promise<boolean> {
  const t = await kvGet<number>(actionKey(a, uuid));
  if (t !== null && now - t < ACTION_WINDOW_MS) return false;
  await kvSet(actionKey(a, uuid), now);
  await trackAction(a, uuid, now).catch(() => void 0);
  return true;
}

// Best effort: a lost update here only leaves an old key behind, it never allows a second send.
async function trackAction(a: string, uuid: string, now: number): Promise<void> {
  const list = (await kvGet<Array<[string, number]>>(actionsKey(a))) ?? [];
  const keep: Array<[string, number]> = [];
  for (const [id, t] of list) {
    if (now - t < ACTION_WINDOW_MS) keep.push([id, t]);
    else await kvDelete(actionKey(a, id));
  }
  keep.push([uuid, now]);
  await kvSet(actionsKey(a), keep.slice(-ACTION_CAP));
}

/** Uninstall: delete every tracked action key and the list. */
export async function purgeActions(a: string): Promise<void> {
  const list = (await kvGet<Array<[string, number]>>(actionsKey(a))) ?? [];
  for (const [id] of list) await kvDelete(actionKey(a, id));
  await kvDelete(actionsKey(a));
}
