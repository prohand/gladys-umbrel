// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys, from the `config_schema` of
// `gladys-assistant-integration.json`. This module provides the defaults and
// normalizes the received object, so the rest of the code never has to deal
// with `undefined` or with numbers typed as strings.
// -----------------------------------------------------------------------------

// Bounds of the refresh interval, in seconds (mirrors the manifest min/max).
export const MIN_POLL_FREQUENCY = 30;
export const MAX_POLL_FREQUENCY = 3600;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // Address of the Umbrel on the home network: an IP, a host name or a URL.
  // No default: `umbrel.local` is an mDNS name, which the integration
  // container cannot resolve (see docs/en.md).
  host: '',
  // Password of the umbrelOS owner account (the one typed on the login page).
  password: '',
  // Seconds between two reads of the Umbrel.
  poll_frequency: 60,
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    host: typeof raw.host === 'string' ? raw.host.trim() : DEFAULT_CONFIG.host,
    password: typeof raw.password === 'string' ? raw.password : DEFAULT_CONFIG.password,
    poll_frequency: Number.isFinite(pollFrequency)
      ? Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, pollFrequency))
      : DEFAULT_CONFIG.poll_frequency,
  };
}

/**
 * Base URL of the umbrelOS web server, built from what the user typed:
 * `192.168.1.20`, `umbrel.home:8080`, `http://192.168.1.20/` all work. Plain
 * HTTP by default: it is what umbrelOS serves on the home network, while its
 * HTTPS certificate is signed by the device's own authority.
 * Resolves `null` when the address is missing or invalid.
 * @param {string} host
 */
export function baseUrlOf(host) {
  if (typeof host !== 'string' || host.trim() === '') {
    return null;
  }
  const trimmed = host.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Whether the configuration holds what is needed to reach the Umbrel.
 */
export function isConfigured(config) {
  return baseUrlOf(config.host) !== null && config.password !== '';
}
