// -----------------------------------------------------------------------------
// Local client of umbrelOS.
//
// umbrelOS (1.x and later) serves its own dashboard API on the home network:
// `umbreld` exposes tRPC procedures under `/trpc` on the web port of the
// device (80 by default). No cloud, no account other than the device's own.
//
//   - a query is `GET /trpc/<procedure>?input=<JSON>`, a mutation is
//     `POST /trpc/<procedure>` with the input as the JSON body;
//   - the answer is `{ result: { data } }`, or `{ error: { message, data:
//     { code, httpStatus } } }` (no superjson transformer on umbreld);
//   - `user.login` takes `{ password, totpToken? }` and returns a token. Recent
//     umbrelOS releases also set session cookies the token is bound to: they
//     are kept and sent back with the token, which older releases ignore.
//
// The token and the cookies live in memory only and are NEVER logged.
// -----------------------------------------------------------------------------

// Answer time allowed to one request. A mutation that starts or stops an app
// can take longer: the callers pass their own timeout.
export const DEFAULT_TIMEOUT_MS = 10_000;

// Error kinds, so the callers can tell "the Umbrel is unreachable" from "the
// password is wrong" without parsing messages.
export const UMBREL_ERRORS = {
  UNREACHABLE: 'UNREACHABLE',
  AUTH_FAILED: 'AUTH_FAILED',
  TOTP_REQUIRED: 'TOTP_REQUIRED',
  RATE_LIMITED: 'RATE_LIMITED',
  FORBIDDEN: 'FORBIDDEN',
  API_ERROR: 'API_ERROR',
};

export class UmbrelError extends Error {
  constructor(kind, message, { status, cause } = {}) {
    super(message, { cause });
    this.name = 'UmbrelError';
    this.kind = kind;
    this.status = status;
  }

  /** The password, the 2FA or the login rate limit stop the integration. */
  get isAuthProblem() {
    return [
      UMBREL_ERRORS.AUTH_FAILED,
      UMBREL_ERRORS.TOTP_REQUIRED,
      UMBREL_ERRORS.RATE_LIMITED,
      UMBREL_ERRORS.FORBIDDEN,
    ].includes(this.kind);
  }
}

function errorKindOf(trpcCode, message) {
  if (trpcCode === 'UNAUTHORIZED') {
    return /2FA/i.test(message ?? '') ? UMBREL_ERRORS.TOTP_REQUIRED : UMBREL_ERRORS.AUTH_FAILED;
  }
  if (trpcCode === 'TOO_MANY_REQUESTS') {
    return UMBREL_ERRORS.RATE_LIMITED;
  }
  if (trpcCode === 'FORBIDDEN') {
    return UMBREL_ERRORS.FORBIDDEN;
  }
  return UMBREL_ERRORS.API_ERROR;
}

// `name=value` of every Set-Cookie header, attributes dropped.
function cookiesOf(response) {
  const headers = response.headers;
  const lines =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : [headers.get('set-cookie')].filter(Boolean);
  const cookies = new Map();
  for (const line of lines) {
    const [pair] = line.split(';');
    const separator = pair.indexOf('=');
    if (separator > 0) {
      cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }
  return cookies;
}

export class UmbrelClient {
  /**
   * @param {object} options
   * @param {string} options.baseUrl  e.g. `http://192.168.1.20`
   * @param {string} options.password password of the umbrelOS owner account
   * @param {typeof fetch} [options.fetch] injected in the tests
   * @param {number} [options.timeoutMs]
   */
  constructor({ baseUrl, password, fetch = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    this.baseUrl = baseUrl;
    this.password = password;
    this.fetch = fetch;
    this.timeoutMs = timeoutMs;
    this.token = null;
    this.cookies = new Map();
    this.pendingLogin = null;
  }

  /**
   * Open a session. Concurrent callers share the same attempt: umbrelOS
   * counts the logins against its attempt limiter, and every login opens a
   * session listed in the user's settings.
   */
  login() {
    if (!this.pendingLogin) {
      this.pendingLogin = this.#login().finally(() => {
        this.pendingLogin = null;
      });
    }
    return this.pendingLogin;
  }

  async #login() {
    this.token = null;
    this.cookies = new Map();
    const { data, response } = await this.#request('POST', 'user.login', {
      input: { password: this.password },
      authenticated: false,
    });
    // umbrelOS 1.x returns the JWT itself; later releases return the
    // dashboard token. Both are sent back as a bearer token.
    if (typeof data !== 'string' || data === '') {
      throw new UmbrelError(UMBREL_ERRORS.API_ERROR, 'The Umbrel returned no session token');
    }
    this.token = data;
    this.cookies = cookiesOf(response);
  }

  /** Run a tRPC query (read). */
  query(procedure, input, options) {
    return this.#call('GET', procedure, input, options);
  }

  /** Run a tRPC mutation (write). */
  mutation(procedure, input, options) {
    return this.#call('POST', procedure, input, options);
  }

  async #call(method, procedure, input, { timeoutMs } = {}) {
    if (!this.token) {
      await this.login();
    }
    const usedToken = this.token;
    try {
      return (await this.#request(method, procedure, { input, timeoutMs })).data;
    } catch (err) {
      // An expired or revoked session: log in once more, then retry once.
      if (err instanceof UmbrelError && err.kind === UMBREL_ERRORS.AUTH_FAILED) {
        // A concurrent call may already have renewed the session.
        if (this.token === usedToken) {
          await this.login();
        }
        return (await this.#request(method, procedure, { input, timeoutMs })).data;
      }
      throw err;
    }
  }

  async #request(method, procedure, { input, authenticated = true, timeoutMs = this.timeoutMs }) {
    let url = `${this.baseUrl}/trpc/${procedure}`;
    const headers = { accept: 'application/json' };
    let body;
    if (method === 'GET' && input !== undefined) {
      url += `?input=${encodeURIComponent(JSON.stringify(input))}`;
    }
    if (method === 'POST') {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(input ?? {});
    }
    if (authenticated) {
      headers.authorization = `Bearer ${this.token}`;
      if (this.cookies.size > 0) {
        headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
      }
    }

    let response;
    try {
      response = await this.fetch(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      // Never put the URL with its input in the message: a login body holds
      // the password. The procedure name is enough to diagnose.
      throw new UmbrelError(
        UMBREL_ERRORS.UNREACHABLE,
        `Umbrel unreachable (${procedure}): ${err.name === 'TimeoutError' ? 'timeout' : err.message}`,
        { cause: err },
      );
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }

    if (payload?.error) {
      const trpcCode = payload.error.data?.code;
      const message = payload.error.message ?? trpcCode ?? `HTTP ${response.status}`;
      throw new UmbrelError(errorKindOf(trpcCode, message), message, { status: response.status });
    }
    if (!response.ok || payload?.result === undefined) {
      // A 502/503 while umbrelOS restarts, or a web server that is not umbreld.
      const kind = response.status >= 500 ? UMBREL_ERRORS.UNREACHABLE : UMBREL_ERRORS.API_ERROR;
      throw new UmbrelError(kind, `Unexpected answer from the Umbrel (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    return { data: payload.result.data, response };
  }
}
