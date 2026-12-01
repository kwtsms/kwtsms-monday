/*
FILE:      tests/unit/admin-check.test.ts
CREATED:   2026-12-01 10:22 +03
TASK:      #1569 job 192
AUTHOR:    Ethan (integration agent)
WHAT:      Admin check on settings writes, the OAuth authorize/callback round trip, purge of the token, ungated paths.
WHY:       requireAdmin used to fail open; every branch of the new check needs a test.
USAGE:     npm test
DEPENDS:   jest, ts-jest; global fetch is mocked (no network)
*/
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import settingsRouter from '../../src/routes/api/settings';
import templatesRouter from '../../src/routes/api/templates';
import meRouter from '../../src/routes/api/me';
import oauthRouter from '../../src/routes/oauth';
import { clearAdminCache } from '../../src/core/admin-check';
import { setOauth, getOauth, createNonce } from '../../src/storage/oauth-store';
import { purgeAccount } from '../../src/storage/purge';
import { kvGet } from '../../src/storage/index';

jest.setTimeout(60000);
let server: http.Server; let port: number;
const realFetch = global.fetch;
let apiCalls: { url: string; headers: any; body: any }[] = [];
let kindFor: Record<string, string | null> = {};
let apiMode: 'ok' | '401' | '500' = 'ok';
let meAnswer: any = null;
let tokenAnswer: any = { access_token: 'tok-new' };

beforeAll((done) => {
  process.env.MONDAY_CLIENT_SECRET = 'cs-test';
  process.env.MONDAY_SIGNING_SECRET = 'sg-test';
  process.env.MONDAY_CLIENT_ID = 'cid';
  process.env.MONDAY_REDIRECT_URI = 'https://x.test/oauth/callback';
  const app = express(); app.use(express.json());
  app.use('/api/settings', settingsRouter); app.use('/api/templates', templatesRouter);
  app.use('/api/me', meRouter); app.use('/oauth', oauthRouter);
  server = app.listen(0, () => { port = (server.address() as any).port; done(); });
});
afterAll((done) => { server.close(done); });
beforeEach(() => {
  clearAdminCache(); apiCalls = []; kindFor = {}; apiMode = 'ok'; meAnswer = null; tokenAnswer = { access_token: 'tok-new' };
  global.fetch = (async (url: any, init: any) => {
    const u = String(url);
    if (u.startsWith('http://127.0.0.1')) return realFetch(url, init);
    const body = init?.body ? JSON.parse(init.body) : null;
    apiCalls.push({ url: u, headers: init?.headers, body });
    const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status });
    if (u.includes('/oauth2/token')) return json(tokenAnswer);
    if (apiMode === '401') return json({}, 401);
    if (apiMode === '500') return json({}, 500);
    if (body.query.includes('me {')) return json({ data: { me: meAnswer } });
    const id = body.variables.id[0];
    return json({ data: { users: kindFor[id] === undefined || kindFor[id] === null ? [] : [{ kind: kindFor[id] }] } });
  }) as any;
});
afterAll(() => { global.fetch = realFetch; });

function req(method: string, p: string, o: { auth?: string; body?: any } = {}): Promise<{ status: number; json: any; headers: any }> {
  return new Promise((resolve, reject) => {
    const data = o.body ? JSON.stringify(o.body) : '';
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'content-type': 'application/json', ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}) } }, (res) => {
      let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => { let j: any = null; try { j = JSON.parse(s); } catch { j = s; } resolve({ status: res.statusCode!, json: j, headers: res.headers }); });
    });
    r.on('error', reject); r.end(data);
  });
}
const sess = (a: string, u: string) => jwt.sign({ dat: { account_id: Number(a), user_id: Number(u) } }, 'cs-test');
const put = (a: string, u: string) => req('PUT', '/api/settings', { auth: sess(a, u), body: { testMode: true } });
const withToken = (a: string, extra: object = {}) => setOauth(a, { token: 'tok-' + a, userId: '1', at: Date.now(), ...extra });

describe('requireAdmin (real check)', () => {
  it('admin passes, with a pinned API-Version and the stored token', async () => {
    await withToken('100'); kindFor['7'] = 'admin';
    expect((await put('100', '7')).status).toBe(200);
    expect(apiCalls[0].headers['API-Version']).toBe('2026-10');
    expect(apiCalls[0].headers.Authorization).toBe('tok-100');
  });
  it.each(['member', 'guest', 'view_only'])('%s gets 403 admin-required', async (kind) => {
    await withToken('101'); kindFor['8'] = kind;
    const r = await put('101', '8');
    expect(r.status).toBe(403); expect(r.json.error).toBe('admin-required');
  });
  it('unknown user gets 403 admin-required', async () => {
    await withToken('102');
    expect((await put('102', '9')).json.error).toBe('admin-required');
  });
  it('no token: 403 monday-authorize-required, and no monday API call', async () => {
    const r = await put('103', '7');
    expect(r.status).toBe(403); expect(r.json.error).toBe('monday-authorize-required');
    expect(apiCalls.length).toBe(0);
  });
  it('signing-secret token is never admin', async () => {
    await withToken('104'); kindFor['7'] = 'admin';
    const t = jwt.sign({ accountId: '104', userId: '7' }, 'sg-test');
    const r = await req('PUT', '/api/settings', { auth: t, body: {} });
    expect(r.status).toBe(403); expect(apiCalls.length).toBe(0);
  });
  it('non-numeric user id is refused without a lookup', async () => {
    await withToken('105');
    const t = jwt.sign({ dat: { account_id: 105, user_id: '1]){x' } }, 'cs-test');
    expect((await req('PUT', '/api/settings', { auth: t, body: {} })).status).toBe(403);
    expect(apiCalls.length).toBe(0);
  });
  it('definitive 401 deletes the token and asks to authorize again', async () => {
    await withToken('106'); apiMode = '401';
    const r = await put('106', '7');
    expect(r.json.error).toBe('monday-authorize-required');
    expect(await getOauth('106')).toBeNull();
  });
  it('outage: 503 + Retry-After, token kept, never fail open', async () => {
    await withToken('107'); apiMode = '500';
    const r = await put('107', '7');
    expect(r.status).toBe(503); expect(r.json.error).toBe('admin-check-unavailable'); expect(r.headers['retry-after']).toBeDefined();
    expect(await getOauth('107')).not.toBeNull();
  });
  it('outage after a positive verdict: stale admin is still honoured', async () => {
    await withToken('108'); kindFor['7'] = 'admin';
    expect((await put('108', '7')).status).toBe(200);
    // age the cache entry past 60 s by faking the clock
    const now = Date.now(); const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 120_000);
    apiMode = '500';
    expect((await put('108', '7')).status).toBe(200);
    spy.mockRestore();
  });
  it('caches: second write inside 60 s makes no second lookup; disconnect skips the cache', async () => {
    await withToken('109'); kindFor['7'] = 'admin';
    await put('109', '7'); await put('109', '7');
    expect(apiCalls.length).toBe(1);
    await req('POST', '/api/settings/disconnect', { auth: sess('109', '7') });
    expect(apiCalls.length).toBe(2);
    expect(await getOauth('109')).toBeNull(); // disconnect drops the token
  });
  it('refreshes an expired token when a refresh token exists', async () => {
    await withToken('110', { exp: Date.now() - 1000, refresh: 'r1' }); kindFor['7'] = 'admin';
    tokenAnswer = { access_token: 'tok-r', refresh_token: 'r2', expires_in: 3600 };
    expect((await put('110', '7')).status).toBe(200);
    expect((await getOauth('110'))!.token).toBe('tok-r');
    expect((await getOauth('110'))!.refresh).toBe('r2');
  });
  it('expired token without refresh counts as no token', async () => {
    await withToken('111', { exp: Date.now() - 1000 });
    expect((await put('111', '7')).json.error).toBe('monday-authorize-required');
  });
});

describe('GET /api/me/role', () => {
  it('reports admin, member, unauthorized', async () => {
    await withToken('120'); kindFor['7'] = 'admin'; kindFor['8'] = 'member';
    expect((await req('GET', '/api/me/role', { auth: sess('120', '7') })).json.role).toBe('admin');
    expect((await req('GET', '/api/me/role', { auth: sess('120', '8') })).json.role).toBe('member');
    expect((await req('GET', '/api/me/role', { auth: sess('121', '7') })).json.role).toBe('unauthorized');
  });
});

describe('OAuth authorize and callback', () => {
  const start = async (a: string, u: string) => new URL((await req('POST', '/api/settings/authorize-url', { auth: sess(a, u) })).json.url).searchParams.get('state')!;
  const cb = (state: string) => req('GET', `/oauth/callback?code=c1&state=${encodeURIComponent(state)}`);

  it('authorize-url returns the monday URL with a bound state', async () => {
    const r = await req('POST', '/api/settings/authorize-url', { auth: sess('130', '7') });
    const u = new URL(r.json.url);
    expect(u.origin + u.pathname).toBe('https://auth.monday.com/oauth2/authorize');
    expect(u.searchParams.get('state')).toMatch(/^130\.[0-9a-f]{32}$/);
  });
  it('signing-secret session cannot start authorization', async () => {
    const t = jwt.sign({ accountId: '130', userId: '7' }, 'sg-test');
    expect((await req('POST', '/api/settings/authorize-url', { auth: t })).status).toBe(403);
  });
  it('admin authorizer: token stored (2.0 answer: access_token only)', async () => {
    const s = await start('131', '7'); meAnswer = { id: '7', kind: 'admin', account: { id: '131' } };
    const r = await cb(s);
    expect(r.status).toBe(302);
    const rec = (await getOauth('131'))!;
    expect(rec.token).toBe('tok-new'); expect(rec.refresh).toBeUndefined(); expect(rec.exp).toBeUndefined(); expect(rec.userId).toBe('7');
  });
  it('2.1 answer: refresh token and expiry stored', async () => {
    const s = await start('132', '7'); meAnswer = { id: '7', kind: 'admin', account: { id: '132' } };
    tokenAnswer = { access_token: 'a', refresh_token: 'r', expires_in: 100 };
    await cb(s);
    const rec = (await getOauth('132'))!;
    expect(rec.refresh).toBe('r'); expect(rec.exp!).toBeGreaterThan(Date.now());
  });
  it('replayed state is refused (400)', async () => {
    const s = await start('133', '7'); meAnswer = { id: '7', kind: 'admin', account: { id: '133' } };
    expect((await cb(s)).status).toBe(302);
    expect((await cb(s)).status).toBe(400);
  });
  it('bad, foreign or expired state is refused (400), nothing stored', async () => {
    expect((await cb('nonsense')).status).toBe(400);
    expect((await cb('134.' + 'a'.repeat(32))).status).toBe(400);
    const s = await createNonce('135', '7', Date.now() - 11 * 60_000);
    expect((await cb(s)).status).toBe(400);
    expect(await getOauth('135')).toBeNull();
  });
  it('non-admin authorizer is refused (403), nothing stored', async () => {
    const s = await start('136', '8'); meAnswer = { id: '8', kind: 'member', account: { id: '136' } };
    expect((await cb(s)).status).toBe(403);
    expect(await getOauth('136')).toBeNull();
  });
  it('a different monday user or account than the nonce is refused', async () => {
    let s = await start('137', '7'); meAnswer = { id: '99', kind: 'admin', account: { id: '137' } };
    expect((await cb(s)).status).toBe(403);
    s = await start('138', '7'); meAnswer = { id: '7', kind: 'admin', account: { id: '555' } };
    expect((await cb(s)).status).toBe(403);
    expect(await getOauth('138')).toBeNull();
  });
});

describe('purge and ungated paths', () => {
  it('purgeAccount removes the token and the nonces, leaves other accounts', async () => {
    await withToken('140'); await withToken('141'); await createNonce('140', '7');
    await purgeAccount('140');
    expect(await getOauth('140')).toBeNull();
    expect(await kvGet('monday-oauth-nonce:140:__index')).toBeNull();
    expect(await getOauth('141')).not.toBeNull();
  });
  it('GET settings and templates work with no token and no admin', async () => {
    expect((await req('GET', '/api/settings', { auth: sess('150', '8') })).status).toBe(200);
    expect((await req('GET', '/api/templates', { auth: sess('150', '8') })).status).toBe(200);
    expect(apiCalls.length).toBe(0);
  });
  it('recipes, send and the lifecycle webhook do not use requireAdmin', () => {
    const root = path.join(__dirname, '../../src/routes');
    const files = ['api/send.ts', 'webhooks/lifecycle.ts', ...fs.readdirSync(path.join(root, 'recipes')).map((f) => 'recipes/' + f)];
    for (const f of files) expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toMatch(/requireAdmin/);
  });
});
