import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UmbrelClient, UmbrelError, UMBREL_ERRORS } from '../src/umbrel-client.js';
import { BASE_URL, PASSWORD, createFakeUmbrel } from './helpers/fake-umbrel.js';

const clientFor = (umbrel, password = PASSWORD) =>
  new UmbrelClient({ baseUrl: BASE_URL, password, fetch: umbrel.fetch });

test('logs in once, then sends the token and the session cookie', async () => {
  const umbrel = createFakeUmbrel();
  const client = clientFor(umbrel);
  const version = await client.query('system.version');
  assert.equal(version.version, '1.4.2');
  await client.query('apps.list');

  assert.deepEqual(umbrel.procedures(), ['user.login', 'system.version', 'apps.list']);
  const [login, call] = umbrel.calls;
  assert.equal(login.method, 'POST');
  assert.deepEqual(login.input, { password: PASSWORD });
  assert.equal(call.headers.authorization, 'Bearer token-1');
  assert.equal(call.headers.cookie, 'UMBREL_BROWSER_SESSION=session-1');
});

test('a query passes its input in the URL, a mutation in the body', async () => {
  const umbrel = createFakeUmbrel();
  const client = clientFor(umbrel);
  await client.mutation('apps.stop', { appId: 'nextcloud' });
  const stop = umbrel.calls.at(-1);
  assert.equal(stop.method, 'POST');
  assert.deepEqual(stop.input, { appId: 'nextcloud' });
  assert.equal(umbrel.apps.find((app) => app.id === 'nextcloud').state, 'stopped');
});

test('concurrent calls share a single login', async () => {
  const umbrel = createFakeUmbrel();
  const client = clientFor(umbrel);
  await Promise.all([
    client.query('system.version'),
    client.query('system.uptime'),
    client.query('apps.list'),
  ]);
  assert.equal(umbrel.logins, 1);
});

test('an expired session is renewed once, transparently', async () => {
  const umbrel = createFakeUmbrel();
  const client = clientFor(umbrel);
  await client.query('system.version');
  umbrel.sessions.clear(); // umbrelOS restarted, or the user revoked the session
  const uptime = await client.query('system.uptime');
  assert.equal(uptime, umbrel.uptime);
  assert.equal(umbrel.logins, 2);
});

test('a wrong password is an AUTH_FAILED error', async () => {
  const client = clientFor(createFakeUmbrel(), 'wrong');
  await assert.rejects(client.query('apps.list'), (err) => {
    assert.ok(err instanceof UmbrelError);
    assert.equal(err.kind, UMBREL_ERRORS.AUTH_FAILED);
    assert.equal(err.isAuthProblem, true);
    return true;
  });
});

test('two-factor authentication is reported as such', async () => {
  const client = clientFor(createFakeUmbrel({ totp: true }));
  await assert.rejects(client.query('apps.list'), { kind: UMBREL_ERRORS.TOTP_REQUIRED });
});

test('a network failure is UNREACHABLE and never leaks the password', async () => {
  const client = clientFor(createFakeUmbrel({ online: false }));
  await assert.rejects(client.query('apps.list'), (err) => {
    assert.equal(err.kind, UMBREL_ERRORS.UNREACHABLE);
    assert.equal(err.isAuthProblem, false);
    assert.ok(!err.message.includes(PASSWORD), 'the message must not hold the password');
    return true;
  });
});

test('a tRPC error is an API error, a bare 5xx (umbrelOS restarting) is unreachable', async () => {
  const umbrel = createFakeUmbrel();
  const client = clientFor(umbrel);
  await client.query('system.version');
  umbrel.failures['apps.list'] = 502;
  await assert.rejects(client.query('apps.list'), { kind: UMBREL_ERRORS.API_ERROR });

  // A non-tRPC 503 (reverse proxy, umbreld not started yet).
  const proxy = new UmbrelClient({
    baseUrl: BASE_URL,
    password: PASSWORD,
    fetch: async () => new Response('Service Unavailable', { status: 503 }),
  });
  await assert.rejects(proxy.query('apps.list'), { kind: UMBREL_ERRORS.UNREACHABLE });
});

test('a login answer without a token is refused', async () => {
  const client = new UmbrelClient({
    baseUrl: BASE_URL,
    password: PASSWORD,
    fetch: async () => new Response(JSON.stringify({ result: { data: null } }), { status: 200 }),
  });
  await assert.rejects(client.login(), { kind: UMBREL_ERRORS.API_ERROR });
});
