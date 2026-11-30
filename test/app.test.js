// End-to-end tests of the handlers: the SDK's fake Gladys on one side, the
// fake Umbrel on the other.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { APP_FEATURES, appIds } from '../src/devices/app.js';
import { SERVER_FEATURES, serverIds } from '../src/devices/server.js';
import { NOT_CONFIGURED } from '../src/messages.js';
import { CONNECTION_STATUSES, SCENE_TRIGGERS } from '../src/service.js';
import { createMemoryStore } from '../src/store.js';
import { UMBREL_STATUS_WIDGET } from '../src/widgets.js';
import { createFakeUmbrel, umbrelConfig } from './helpers/fake-umbrel.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

async function start(
  t,
  { umbrel = createFakeUmbrel(), config = umbrelConfig(), store, devices } = {},
) {
  const gladys = createFakeGladys({ config, ...(devices ? { devices } : {}) });
  const { service } = registerHandlers(gladys, { fetch: umbrel.fetch, store });
  t.after(() => service.stop());
  await gladys.connect();
  return { gladys, service, umbrel };
}

const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);

test('on connection: devices, states, connection status and widget nudge', async (t) => {
  const { gladys } = await start(t);
  assert.equal(gladys.fake.discoveredDevices.length, 4);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.lastState(serverIds(gladys).feature(SERVER_FEATURES.ONLINE)), 1);
  assert.equal(gladys.fake.lastState(appIds(gladys, 'nextcloud').feature(APP_FEATURES.RUNNING)), 1);
  assert.ok(gladys.fake.widgetRefreshes.includes(UMBREL_STATUS_WIDGET));
  // Nothing happened yet: no scene event at startup.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('without an address or a password, the user is told what to fill in', async (t) => {
  const umbrel = createFakeUmbrel();
  const { gladys } = await start(t, { umbrel, config: {} });
  assert.deepEqual(gladys.fake.connectionStatus, { connected: false, message: NOT_CONFIGURED });
  assert.equal(gladys.fake.discoveredDevices.length, 1, 'the server alone');
  assert.equal(umbrel.calls.length, 0, 'nothing is sent anywhere');
  const ack = await gladys.fake.action('test_connection', {});
  assert.deepEqual(ack.data.message, NOT_CONFIGURED);
});

test('an app stopped outside Gladys fires app_state_changed', async (t) => {
  const { gladys, service, umbrel } = await start(t);
  umbrel.apps.find((app) => app.id === 'nextcloud').state = 'stopped';
  await service.refresh();
  const [event] = eventsOf(gladys, SCENE_TRIGGERS.APP_STATE_CHANGED);
  assert.deepEqual(event.data, {
    device: appIds(gladys, 'nextcloud').device,
    app_id: 'nextcloud',
    app_name: 'Nextcloud',
    state: 'stopped',
  });
  assert.equal(gladys.fake.lastState(appIds(gladys, 'nextcloud').feature(APP_FEATURES.RUNNING)), 0);

  // The data only holds keys the trigger declares: the core drops the others.
  const trigger = manifest.scene_triggers.find((entry) => entry.key === event.key);
  const declared = [...trigger.fields, ...trigger.variables].map((entry) => entry.key);
  for (const key of Object.keys(event.data)) {
    assert.ok(declared.includes(key), `data.${key} is not declared`);
  }
  const states = trigger.fields.find((field) => field.key === 'state').options;
  assert.ok(states.some((option) => option.value === event.data.state));
});

test('an app passing through a transitional state fires once it settles', async (t) => {
  const { gladys, service, umbrel } = await start(t);
  const jellyfin = umbrel.apps.find((app) => app.id === 'jellyfin');
  jellyfin.state = 'starting';
  await service.refresh();
  assert.equal(eventsOf(gladys, SCENE_TRIGGERS.APP_STATE_CHANGED).length, 0);
  jellyfin.state = 'running';
  await service.refresh();
  const events = eventsOf(gladys, SCENE_TRIGGERS.APP_STATE_CHANGED);
  assert.equal(events.length, 1);
  assert.equal(events[0].data.state, 'running');
});

test('the switch starts and stops an app, without firing the trigger', async (t) => {
  const { gladys, umbrel } = await start(t);
  const device = gladys.fake.discoveredDevices.find(
    (entry) => entry.external_id === appIds(gladys, 'jellyfin').device,
  );
  const running = device.features.find(
    (feature) => feature.external_id === appIds(gladys, 'jellyfin').feature(APP_FEATURES.RUNNING),
  );

  assert.deepEqual(await gladys.fake.setValue(device, running, 1), { success: true });
  assert.equal(umbrel.apps.find((app) => app.id === 'jellyfin').state, 'running');
  assert.equal(gladys.fake.lastState(running.external_id), 1, 'the real state comes back');

  assert.deepEqual(await gladys.fake.setValue(device, running, 0), { success: true });
  assert.equal(umbrel.apps.find((app) => app.id === 'jellyfin').state, 'stopped');
  assert.equal(gladys.fake.lastState(running.external_id), 0);

  // Asked through Gladys: a scene bound to the trigger must not react to it.
  assert.deepEqual(eventsOf(gladys, SCENE_TRIGGERS.APP_STATE_CHANGED), []);
});

test('a command on a read-only feature or on the server fails', async (t) => {
  const { gladys } = await start(t);
  const [server, app] = gladys.fake.discoveredDevices;
  const ack = await gladys.fake.setValue(server, server.features[0], 1);
  assert.equal(ack.success, false);
  const cpu = app.features.find((feature) => feature.external_id.endsWith(APP_FEATURES.CPU_USAGE));
  assert.equal((await gladys.fake.setValue(app, cpu, 1)).success, false);
});

test('a failed app command is acked as failed', async (t) => {
  const { gladys, umbrel } = await start(t);
  umbrel.failures['apps.start'] = 500;
  const device = gladys.fake.discoveredDevices[2];
  const running = device.features[0];
  const ack = await gladys.fake.setValue(device, running, 1);
  assert.equal(ack.success, false);
});

test('a slow app start is acked in time, and the state follows', async (t) => {
  const umbrel = createFakeUmbrel();
  const { gladys } = await start(t, { umbrel });
  // Hold apps.start until released, like a long image pull.
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const fetch = umbrel.fetch;
  umbrel.fetch = async (url, init) => {
    if (url.includes('apps.start')) await gate;
    return fetch(url, init);
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const device = gladys.fake.discoveredDevices.find(
    (entry) => entry.external_id === appIds(gladys, 'jellyfin').device,
  );
  const ackPromise = gladys.fake.setValue(device, device.features[0], 1);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(5000);
  assert.deepEqual(await ackPromise, { success: true }, 'acked before the start finished');
  t.mock.timers.reset();
  release();
  // Let the start and the read after it complete.
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gladys.fake.lastState(device.features[0].external_id), 1);
});

test('the Umbrel going offline then back fires server_connection_changed twice', async (t) => {
  const createdServer = { external_id: 'ext:test-integration:server:umbrel', features: [] };
  const { gladys, service, umbrel } = await start(t, { devices: [createdServer] });
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.LOCAL);

  umbrel.online = false;
  await service.refresh();
  assert.equal(eventsOf(gladys, SCENE_TRIGGERS.CONNECTION_CHANGED).length, 0, 'one miss is a blip');
  assert.equal(gladys.fake.connectionStatus.connected, false);
  await service.refresh();
  assert.deepEqual(
    eventsOf(gladys, SCENE_TRIGGERS.CONNECTION_CHANGED).map((event) => event.data),
    [{ status: CONNECTION_STATUSES.OFFLINE }],
  );
  assert.equal(gladys.fake.lastState(serverIds(gladys).feature(SERVER_FEATURES.ONLINE)), 0);
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.UNREACHABLE);
  await service.refresh();
  assert.equal(eventsOf(gladys, SCENE_TRIGGERS.CONNECTION_CHANGED).length, 1, 'once per change');

  umbrel.online = true;
  await service.refresh();
  assert.deepEqual(
    eventsOf(gladys, SCENE_TRIGGERS.CONNECTION_CHANGED).map((event) => event.data.status),
    [CONNECTION_STATUSES.OFFLINE, CONNECTION_STATUSES.ONLINE],
  );
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.LOCAL);
});

test('an Umbrel down at startup is not an "offline" event', async (t) => {
  const { gladys, service } = await start(t, { umbrel: createFakeUmbrel({ online: false }) });
  await service.refresh();
  assert.equal(service.online, false);
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('update_available fires once per version, across restarts', async (t) => {
  const store = createMemoryStore();
  const umbrel = createFakeUmbrel({
    update: { available: true, version: '1.5.0', name: 'umbrelOS 1.5', releaseNotes: '' },
  });
  const first = await start(t, { umbrel, store });
  assert.deepEqual(eventsOf(first.gladys, SCENE_TRIGGERS.UPDATE_AVAILABLE)[0].data, {
    version: '1.5.0',
    current_version: '1.4.2',
  });
  await first.service.refresh();
  assert.equal(eventsOf(first.gladys, SCENE_TRIGGERS.UPDATE_AVAILABLE).length, 1);
  assert.equal(
    first.gladys.fake.lastState(serverIds(first.gladys).feature(SERVER_FEATURES.UPDATE_AVAILABLE)),
    1,
  );

  // The container restarts: same store (/data), same version, no new event.
  const second = await start(t, { umbrel, store });
  assert.equal(eventsOf(second.gladys, SCENE_TRIGGERS.UPDATE_AVAILABLE).length, 0);
});

test('the update server is asked once every 6 hours, not at every read', async (t) => {
  const { service, umbrel } = await start(t);
  await service.refresh();
  await service.refresh();
  assert.equal(umbrel.procedures().filter((p) => p === 'system.checkUpdate').length, 1);
});

test('a refused password is not retried until the user acts', async (t) => {
  const umbrel = createFakeUmbrel();
  const { gladys, service } = await start(t, {
    umbrel,
    config: umbrelConfig({ password: 'wrong' }),
  });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Password refused/);
  const attempts = umbrel.procedures().filter((p) => p === 'user.login').length;
  await service.refresh();
  await service.refresh();
  assert.equal(
    umbrel.procedures().filter((p) => p === 'user.login').length,
    attempts,
    'umbrelOS limits the login attempts: no retry at every interval',
  );

  // The connection test retries, and explains.
  const ack = await gladys.fake.action('test_connection', {});
  assert.match(ack.data.message.en, /Password refused/);
  assert.ok(ack.data.message.fr && ack.data.message.de && ack.data.message.es);

  // The right password unblocks it.
  await gladys.fake.configUpdated(umbrelConfig());
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.discoveredDevices.length, 4);
});

test('two-factor authentication is explained to the user', async (t) => {
  const { gladys } = await start(t, { umbrel: createFakeUmbrel({ totp: true }) });
  assert.match(gladys.fake.connectionStatus.message.en, /Two-factor/);
});

test('test_connection reports the umbrelOS version and the apps', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.en, 'Connected to umbrelOS 1.4.2: 3 app(s) installed.');
  assert.ok(ack.data.message.fr && ack.data.message.de && ack.data.message.es);
});

test('a newly installed app is published, a scan reads the Umbrel again', async (t) => {
  const { gladys, service, umbrel } = await start(t);
  umbrel.apps.push({ id: 'immich', name: 'Immich', version: '1.0', state: 'running' });
  await service.refresh();
  assert.equal(gladys.fake.discoveredDevices.length, 5);

  umbrel.apps.pop();
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 4);
});

test('the read loop follows the configured interval', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { service, umbrel } = await start(t, { config: umbrelConfig({ poll_frequency: 120 }) });
  const reads = () => umbrel.procedures().filter((p) => p === 'apps.list').length;
  const before = reads();
  t.mock.timers.tick(60_000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads(), before, 'not yet');
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads(), before + 1);
  service.stop();
});

test('a disconnection from Gladys stops the read loop', async (t) => {
  const { gladys, service } = await start(t);
  assert.equal(service.running, true);
  await gladys.disconnect();
  assert.equal(service.running, false);
});

test('the password is never sent to Gladys', async (t) => {
  const { gladys } = await start(t);
  const sent = JSON.stringify([
    gladys.fake.requests.filter((request) => request.method !== 'GET'),
    gladys.fake.wsMessages,
  ]);
  assert.ok(!sent.includes(umbrelConfig().password));
});
