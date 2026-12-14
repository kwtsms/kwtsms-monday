import { kvGet, kvSet } from './index';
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
// One key per account keeps the action ids of the last hour, so a re-sent action is not run twice.
export const actionsKey = (a: string) => `dedup:${a}:actions`;
const ACTION_WINDOW_MS = 60 * 60 * 1000;
const ACTION_CAP = 1000;

/** True the first time this action id is seen within the window; records it before the caller sends. */
export async function claimAction(a: string, actionUuid: string, now: number = Date.now()): Promise<boolean> {
  const kept = ((await kvGet<Array<[string, number]>>(actionsKey(a))) ?? [])
    .filter(([, t]) => now - t < ACTION_WINDOW_MS);
  if (kept.some(([u]) => u === actionUuid)) return false;
  kept.push([actionUuid, now]);
  await kvSet(actionsKey(a), kept.slice(-ACTION_CAP));
  return true;
}
