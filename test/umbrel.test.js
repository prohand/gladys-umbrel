import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UmbrelClient } from '../src/umbrel-client.js';
import {
  APP_STATES,
  appStateOf,
  parseSnapshot,
  percentOf,
  readSnapshot,
  runningAppsOf,
} from '../src/umbrel.js';
import { BASE_URL, PASSWORD, createFakeUmbrel } from './helpers/fake-umbrel.js';

const clientFor = (umbrel) =>
  new UmbrelClient({ baseUrl: BASE_URL, password: PASSWORD, fetch: umbrel.fetch });

test('appStateOf maps the umbrelOS states to running / stopped / in between', () => {
  assert.equal(appStateOf('running'), APP_STATES.RUNNING);
  assert.equal(appStateOf('ready'), APP_STATES.RUNNING);
  assert.equal(appStateOf('stopped'), APP_STATES.STOPPED);
  for (const transitional of ['starting', 'stopping', 'restarting', 'updating', 'unknown']) {
    assert.equal(appStateOf(transitional), null, transitional);
  }
});

test('readSnapshot reads the figures and the apps', async () => {
  const umbrel = createFakeUmbrel();
  const snapshot = await readSnapshot(clientFor(umbrel), { checkUpdate: true });
  assert.equal(snapshot.version, '1.4.2');
  assert.equal(snapshot.versionName, 'umbrelOS 1.4.2');
  assert.equal(snapshot.cpuUsage, 23.46);
  assert.equal(snapshot.cpuTemperature, 52.5);
  assert.deepEqual(snapshot.memory, { size: 8e9, used: 3e9 });
  assert.deepEqual(snapshot.disk, { size: 1e12, used: 4e11, free: 6e11 });
  assert.deepEqual(snapshot.update, { available: false, version: '1.4.2' });
  assert.equal(snapshot.apps.length, 3);
  const bitcoin = snapshot.apps.find((app) => app.id === 'bitcoin');
  assert.equal(bitcoin.state, APP_STATES.RUNNING, '"ready" is running');
  assert.equal(bitcoin.memoryUsed, 2e8);
  assert.equal(bitcoin.cpuUsage, 1.25);
  assert.equal(runningAppsOf(snapshot), 2);
  // apps.list opens the session alone, before the parallel reads.
  assert.deepEqual(umbrel.procedures().slice(0, 2), ['user.login', 'apps.list']);
});

test('readSnapshot only asks for updates when told to, and keeps the last answer', async () => {
  const umbrel = createFakeUmbrel();
  const previousUpdate = { available: true, version: '1.5.0' };
  const snapshot = await readSnapshot(clientFor(umbrel), { checkUpdate: false, previousUpdate });
  assert.ok(!umbrel.procedures().includes('system.checkUpdate'));
  assert.deepEqual(snapshot.update, previousUpdate);
});

test('an update installed since the last check is no longer announced', async () => {
  const umbrel = createFakeUmbrel({ version: '1.5.0' });
  const previousUpdate = { available: true, version: '1.5.0' };
  const snapshot = await readSnapshot(clientFor(umbrel), { previousUpdate });
  assert.deepEqual(snapshot.update, { available: false, version: '1.5.0' });
});

test('a missing figure is null, never a failed read', async () => {
  const umbrel = createFakeUmbrel({ cpuTemperature: null });
  umbrel.failures['system.systemDiskUsage'] = 500;
  const snapshot = await readSnapshot(clientFor(umbrel));
  assert.equal(snapshot.cpuTemperature, null);
  assert.deepEqual(snapshot.disk, { size: null, used: null, free: null });
  assert.equal(snapshot.apps.length, 3);
});

test('readSnapshot fails when the apps cannot be read', async () => {
  const umbrel = createFakeUmbrel();
  umbrel.failures['apps.list'] = 500;
  await assert.rejects(readSnapshot(clientFor(umbrel)));
});

test('parseSnapshot copes with older releases and broken apps', () => {
  const snapshot = parseSnapshot({
    // umbrelOS 1.0: no `available` in the disk usage.
    diskUsage: { size: 500, totalUsed: 200 },
    apps: [
      { id: 'broken', error: 'manifest unreadable' },
      { id: '', name: 'no id' },
      { id: 'lnd', name: 'Lightning Node', state: 'starting' },
    ],
  });
  assert.equal(snapshot.disk.free, 300);
  assert.equal(snapshot.version, null);
  assert.equal(snapshot.update, null);
  assert.deepEqual(
    snapshot.apps.map((app) => [app.id, app.name, app.state]),
    [
      ['broken', 'broken', null],
      ['lnd', 'Lightning Node', null],
    ],
  );
});

test('percentOf rounds to one decimal and guards against a zero size', () => {
  assert.equal(percentOf(3e9, 8e9), 37.5);
  assert.equal(percentOf(1, 3), 33.3);
  assert.equal(percentOf(5, 0), null);
  assert.equal(percentOf(null, 10), null);
  assert.equal(percentOf(12, 10), 100);
});
