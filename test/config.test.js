import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  MAX_POLL_FREQUENCY,
  MIN_POLL_FREQUENCY,
  baseUrlOf,
  isConfigured,
  normalizeConfig,
} from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps the user values and trims the address', () => {
  const config = normalizeConfig({ host: '  192.168.1.20 ', password: ' secret ' });
  assert.equal(config.host, '192.168.1.20');
  // A password is taken as typed: spaces can be part of it.
  assert.equal(config.password, ' secret ');
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: '120' }).poll_frequency, 120);
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, MIN_POLL_FREQUENCY);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, MAX_POLL_FREQUENCY);
  assert.equal(
    normalizeConfig({ poll_frequency: 'often' }).poll_frequency,
    DEFAULT_CONFIG.poll_frequency,
  );
});

test('baseUrlOf accepts an IP, a host name or a URL', () => {
  assert.equal(baseUrlOf('192.168.1.20'), 'http://192.168.1.20');
  assert.equal(baseUrlOf('umbrel.home:8080'), 'http://umbrel.home:8080');
  assert.equal(baseUrlOf('http://192.168.1.20/'), 'http://192.168.1.20');
  assert.equal(baseUrlOf('https://umbrel.home/login'), 'https://umbrel.home');
  assert.equal(baseUrlOf(' 10.0.0.5 '), 'http://10.0.0.5');
});

test('baseUrlOf refuses an empty or unusable address', () => {
  assert.equal(baseUrlOf(''), null);
  assert.equal(baseUrlOf(undefined), null);
  assert.equal(baseUrlOf('ftp://192.168.1.20'), null);
  assert.equal(baseUrlOf('http://'), null);
});

test('isConfigured needs both an address and a password', () => {
  assert.equal(isConfigured(normalizeConfig()), false);
  assert.equal(isConfigured(normalizeConfig({ host: '192.168.1.20' })), false);
  assert.equal(isConfigured(normalizeConfig({ password: 'x' })), false);
  assert.equal(isConfigured(normalizeConfig({ host: '192.168.1.20', password: 'x' })), true);
});
