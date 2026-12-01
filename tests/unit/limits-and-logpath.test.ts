/*
FILE:      tests/unit/limits-and-logpath.test.ts
CREATED:   2026-11-24 18:37 +03
TASK:      job 120 monday review board
AUTHOR:    integration agent
WHAT:      F7 input limits and admin check, F5 log path without query, F3 cron route removed.
WHY:       Server must reject bad input and non-admin writes; OAuth code must not reach logs; no unauthenticated cron route.
USAGE:     npm test
DEPENDS:   jest, ts-jest
*/

import { existsSync } from 'fs';
import { join } from 'path';
import { checkMessage, checkTemplate, checkTargets, requireAdmin, MAX_MESSAGE_CHARS, MAX_TARGETS, MAX_TEMPLATE_NAME_CHARS } from '../../src/core/limits';
import { logPath } from '../../src/core/log-path';

describe('F7 limits', () => {
  it('message', () => {
    expect(checkMessage('hi')).toBeNull();
    expect(checkMessage('')).toBe('message-required');
    expect(checkMessage(5)).toBe('message-required');
    expect(checkMessage('a'.repeat(MAX_MESSAGE_CHARS))).toBeNull();
    expect(checkMessage('a'.repeat(MAX_MESSAGE_CHARS + 1))).toBe('message-too-long');
  });
  it('template', () => {
    expect(checkTemplate('n', 'b')).toBeNull();
    expect(checkTemplate('', 'b')).toBe('template-name-required');
    expect(checkTemplate('n'.repeat(MAX_TEMPLATE_NAME_CHARS + 1), 'b')).toBe('template-name-too-long');
    expect(checkTemplate('n', 'b'.repeat(MAX_MESSAGE_CHARS + 1))).toBe('template-body-too-long');
  });
  it('targets', () => {
    expect(checkTargets([])).toBe('targets-required');
    expect(checkTargets(new Array(MAX_TARGETS).fill({}))).toBeNull();
    expect(checkTargets(new Array(MAX_TARGETS + 1).fill({}))).toBe('too-many-targets');
  });
  // 2026-12-01 10:20 +03: requireAdmin is now async and checks monday; the claim-deny part stays here, the rest in admin-check.test.ts. #1569 job 192
  it('requireAdmin still denies tokens whose claims say non-admin', async () => {
    const run = (monday: any) => new Promise<{ code: number; next: boolean }>((resolve) => {
      const res: any = { setHeader: () => undefined, status: (c: number) => ({ json: () => resolve({ code: c, next: false }) }) };
      requireAdmin({ monday } as any, res, () => resolve({ code: 0, next: true }));
    });
    expect(await run({ accountId: '1', userId: '2', isAdmin: false })).toEqual({ code: 403, next: false });
    expect(await run({ accountId: '1', userId: '2', isViewOnly: true })).toEqual({ code: 403, next: false });
    expect(await run({ accountId: '1', userId: '2', isGuest: true })).toEqual({ code: 403, next: false });
  });
});

describe('F5 logPath', () => {
  it('drops the query string', () => {
    expect(logPath({ originalUrl: '/oauth/callback?code=SECRET&state=x' })).toBe('/oauth/callback');
    expect(logPath({ originalUrl: '/api/logs' })).toBe('/api/logs');
  });
});

describe('F3/F4 removed routes', () => {
  it('cron sync route file is gone and index no longer mounts it', () => {
    expect(existsSync(join(__dirname, '../../src/routes/cron/sync.ts'))).toBe(false);
    const idx = require('fs').readFileSync(join(__dirname, '../../src/index.ts'), 'utf8');
    expect(idx).not.toMatch(/app\.use\('\/cron'/);
    expect(idx).not.toMatch(/app\.post\('\/api\/debug/);
  });
});
