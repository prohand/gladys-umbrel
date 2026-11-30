// -----------------------------------------------------------------------------
// A fake umbrelOS, behind an injected `fetch`: the tests never touch the
// network. It answers the tRPC procedures the integration uses, the way
// umbreld does (`{ result: { data } }` / `{ error: { message, data } }`), and
// checks the session like recent releases: a bearer token AND the session
// cookie set by `user.login`.
// -----------------------------------------------------------------------------

export const PASSWORD = 'correct horse battery staple';
export const BASE_URL = 'http://192.168.1.20';

export function defaultApps() {
  return [
    { id: 'nextcloud', name: 'Nextcloud', version: '29.0.4', state: 'running' },
    { id: 'bitcoin', name: 'Bitcoin Node', version: '27.1', state: 'ready' },
    { id: 'jellyfin', name: 'Jellyfin', version: '10.9.7', state: 'stopped' },
  ];
}

const trpcError = (status, code, message) =>
  new Response(
    JSON.stringify({ error: { message, code: -32001, data: { code, httpStatus: status } } }),
    {
      status,
      headers: { 'content-type': 'application/json' },
    },
  );

const trpcResult = (data, headers = {}) =>
  new Response(JSON.stringify({ result: { data } }), {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  });

export function createFakeUmbrel(overrides = {}) {
  const umbrel = {
    password: PASSWORD,
    online: true,
    totp: false,
    version: '1.4.2',
    uptime: 3 * 86400 + 4 * 3600 + 5 * 60,
    cpu: { threads: 4, totalUsed: 23.46 },
    cpuTemperature: 52.5,
    memory: { size: 8e9, totalUsed: 3e9 },
    disk: { size: 1e12, totalUsed: 4e11, available: 6e11 },
    update: { available: false, version: '1.4.2', name: 'umbrelOS 1.4.2', releaseNotes: '' },
    apps: defaultApps(),
    // procedure -> HTTP status to answer with, for the failure tests
    failures: {},
    calls: [],
    logins: 0,
    sessions: new Map(),
    ...overrides,
  };

  umbrel.fetch = async (url, init = {}) => {
    const parsed = new URL(url);
    const procedure = parsed.pathname.replace(/^\/trpc\//, '');
    const method = init.method ?? 'GET';
    let input;
    if (method === 'GET' && parsed.searchParams.has('input')) {
      input = JSON.parse(parsed.searchParams.get('input'));
    } else if (method === 'POST' && init.body) {
      input = JSON.parse(init.body);
    }
    umbrel.calls.push({ method, procedure, input, headers: init.headers ?? {} });

    if (!umbrel.online) {
      throw new TypeError('fetch failed');
    }
    if (umbrel.failures[procedure]) {
      return trpcError(umbrel.failures[procedure], 'INTERNAL_SERVER_ERROR', 'Boom');
    }

    if (procedure === 'user.login') {
      if (method !== 'POST') return trpcError(405, 'METHOD_NOT_SUPPORTED', 'Use POST');
      if (input?.password !== umbrel.password) {
        return trpcError(401, 'UNAUTHORIZED', 'Incorrect password');
      }
      if (umbrel.totp && !input.totpToken) {
        return trpcError(401, 'UNAUTHORIZED', 'Missing 2FA code');
      }
      umbrel.logins += 1;
      const token = `token-${umbrel.logins}`;
      const session = `session-${umbrel.logins}`;
      umbrel.sessions.set(token, session);
      return trpcResult(token, {
        'set-cookie': `UMBREL_BROWSER_SESSION=${session}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    // Every other procedure needs the token and its session cookie.
    const [scheme, token] = (init.headers?.authorization ?? '').split(' ');
    const cookie = init.headers?.cookie ?? '';
    const session = umbrel.sessions.get(token);
    if (scheme !== 'Bearer' || !session || !cookie.includes(`UMBREL_BROWSER_SESSION=${session}`)) {
      return trpcError(401, 'UNAUTHORIZED', 'Invalid token');
    }

    const appById = (id) => umbrel.apps.find((app) => app.id === id);
    const usage = (total, size) => ({
      ...(size !== undefined ? { size } : {}),
      totalUsed: total,
      apps: umbrel.apps.map((app, index) => ({ id: app.id, used: (index + 1) * 1e8 })),
    });

    switch (procedure) {
      case 'system.version':
        return trpcResult({ version: umbrel.version, name: `umbrelOS ${umbrel.version}` });
      case 'system.uptime':
        return trpcResult(umbrel.uptime);
      case 'system.cpuUsage':
        return trpcResult({
          threads: umbrel.cpu.threads,
          ...usage(umbrel.cpu.totalUsed),
          apps: umbrel.apps.map((app, index) => ({ id: app.id, used: index * 1.25 })),
        });
      case 'system.cpuTemperature':
        if (umbrel.cpuTemperature === null) {
          return trpcError(500, 'INTERNAL_SERVER_ERROR', 'Could not get CPU temperature');
        }
        return trpcResult({ warning: 'normal', temperature: umbrel.cpuTemperature });
      case 'system.memoryUsage':
        return trpcResult(usage(umbrel.memory.totalUsed, umbrel.memory.size));
      case 'system.systemDiskUsage':
        return trpcResult(umbrel.disk);
      case 'system.checkUpdate':
        return trpcResult(umbrel.update);
      case 'apps.list':
        return trpcResult(umbrel.apps.map((app) => ({ ...app })));
      case 'apps.start':
      case 'apps.stop':
      case 'apps.restart': {
        if (method !== 'POST') return trpcError(405, 'METHOD_NOT_SUPPORTED', 'Use POST');
        const app = appById(input?.appId);
        if (!app) return trpcError(500, 'INTERNAL_SERVER_ERROR', `App ${input?.appId} not found`);
        app.state = procedure === 'apps.stop' ? 'stopped' : 'running';
        return trpcResult(true);
      }
      case 'system.restart':
      case 'system.shutdown':
        if (method !== 'POST') return trpcError(405, 'METHOD_NOT_SUPPORTED', 'Use POST');
        return trpcResult(true);
      default:
        return trpcError(404, 'NOT_FOUND', `No procedure ${procedure}`);
    }
  };

  /** Procedures called, in order. */
  umbrel.procedures = () => umbrel.calls.map((call) => call.procedure);
  return umbrel;
}

/** Config pointing at the fake Umbrel. */
export function umbrelConfig(extra = {}) {
  return { host: '192.168.1.20', password: PASSWORD, poll_frequency: 60, ...extra };
}
