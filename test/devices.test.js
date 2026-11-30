import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { appIdOf, buildDiscoveredDevices, buildStates } from '../src/devices/index.js';
import { APP_FEATURES, APP_ID_PARAM, appIds } from '../src/devices/app.js';
import { SERVER_FEATURES, serverExternalId, serverIds } from '../src/devices/server.js';
import { UmbrelClient } from '../src/umbrel-client.js';
import { readSnapshot } from '../src/umbrel.js';
import { BASE_URL, PASSWORD, createFakeUmbrel } from './helpers/fake-umbrel.js';

const readFake = (umbrel = createFakeUmbrel()) =>
  readSnapshot(new UmbrelClient({ baseUrl: BASE_URL, password: PASSWORD, fetch: umbrel.fetch }), {
    checkUpdate: true,
  });

test('the discovery payload holds the server, then the apps by name', async () => {
  const gladys = createFakeGladys();
  const devices = buildDiscoveredDevices(gladys, await readFake());
  assert.deepEqual(
    devices.map((device) => device.name),
    ['Umbrel', 'Bitcoin Node (Umbrel)', 'Jellyfin (Umbrel)', 'Nextcloud (Umbrel)'],
  );
  assert.equal(devices[0].external_id, serverExternalId(gladys));
});

test('without a read yet, the server alone is published', () => {
  const gladys = createFakeGladys();
  assert.deepEqual(
    buildDiscoveredDevices(gladys, null).map((device) => device.external_id),
    [serverExternalId(gladys)],
  );
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API: external_id prefix,
  // known category/type/unit, should_poll boolean, and the NOT NULL columns.
  const gladys = createFakeGladys();
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, await readFake()));
  assert.equal(gladys.fake.discoveredDevices.length, 4);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const gladys = createFakeGladys();
  for (const device of buildDiscoveredDevices(gladys, await readFake())) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('the devices refresh on the integration timer, not the Gladys poller', async () => {
  const gladys = createFakeGladys();
  for (const device of buildDiscoveredDevices(gladys, await readFake())) {
    assert.equal(device.should_poll, false, device.name);
    assert.equal(device.poll_frequency, undefined, device.name);
  }
});

test('external ids are stable: a constant for the server, the app id for an app', async () => {
  // Gladys keys history, scenes and dashboards on them: changing one orphans
  // the device. Pin their exact shape.
  const gladys = createFakeGladys({ selector: 'umbrel' });
  assert.equal(serverExternalId(gladys), 'ext:umbrel:server:umbrel');
  assert.equal(appIds(gladys, 'nextcloud').device, 'ext:umbrel:app:nextcloud');
  assert.equal(
    serverIds(gladys).feature(SERVER_FEATURES.CPU_USAGE),
    'ext:umbrel:server:umbrel:cpu-usage',
  );
  assert.equal(
    appIds(gladys, 'nextcloud').feature(APP_FEATURES.RUNNING),
    'ext:umbrel:app:nextcloud:running',
  );
  // An app renamed in the store keeps its device.
  const umbrel = createFakeUmbrel();
  umbrel.apps[0].name = 'Nextcloud Hub';
  const renamed = buildDiscoveredDevices(gladys, await readFake(umbrel));
  assert.ok(renamed.some((device) => device.external_id === 'ext:umbrel:app:nextcloud'));
});

test('the states are accepted by Gladys and carry the expected values', async () => {
  const gladys = createFakeGladys();
  const states = buildStates(gladys, await readFake(), true);
  await gladys.publishStates(states);
  const server = serverIds(gladys);
  const state = (id) => gladys.fake.lastState(id);
  assert.equal(state(server.feature(SERVER_FEATURES.ONLINE)), 1);
  assert.equal(state(server.feature(SERVER_FEATURES.CPU_USAGE)), 23.5);
  assert.equal(state(server.feature(SERVER_FEATURES.CPU_TEMPERATURE)), 52.5);
  assert.equal(state(server.feature(SERVER_FEATURES.MEMORY_USAGE)), 37.5);
  assert.equal(state(server.feature(SERVER_FEATURES.MEMORY_USED)), 3);
  assert.equal(state(server.feature(SERVER_FEATURES.DISK_USAGE)), 40);
  assert.equal(state(server.feature(SERVER_FEATURES.DISK_USED)), 400);
  assert.equal(state(server.feature(SERVER_FEATURES.DISK_FREE)), 600);
  assert.equal(state(server.feature(SERVER_FEATURES.UPTIME)), 76.1);
  assert.equal(state(server.feature(SERVER_FEATURES.UPDATE_AVAILABLE)), 0);
  assert.equal(state(server.feature(SERVER_FEATURES.APPS_RUNNING)), 2);
  const version = gladys.fake.states.find(
    (entry) => entry.device_feature_external_id === server.feature(SERVER_FEATURES.VERSION),
  );
  assert.equal(version.text, '1.4.2');

  const jellyfin = appIds(gladys, 'jellyfin');
  assert.equal(state(jellyfin.feature(APP_FEATURES.RUNNING)), 0);
  assert.equal(state(jellyfin.feature(APP_FEATURES.MEMORY_USED)), 300);
  assert.equal(state(appIds(gladys, 'bitcoin').feature(APP_FEATURES.RUNNING)), 1);
});

test('offline, only the online state is published', async () => {
  const gladys = createFakeGladys();
  const states = buildStates(gladys, await readFake(), false);
  assert.deepEqual(states, [
    { device_feature_external_id: serverIds(gladys).feature(SERVER_FEATURES.ONLINE), state: 0 },
  ]);
});

test('an app between two states keeps its switch where it was', async () => {
  const gladys = createFakeGladys();
  const umbrel = createFakeUmbrel();
  umbrel.apps[0].state = 'starting';
  const states = buildStates(gladys, await readFake(umbrel), true);
  const running = appIds(gladys, 'nextcloud').feature(APP_FEATURES.RUNNING);
  assert.ok(!states.some((entry) => entry.device_feature_external_id === running));
});

test('appIdOf finds the app behind a device, from the read or the device param', async () => {
  const gladys = createFakeGladys();
  const snapshot = await readFake();
  const nextcloud = appIds(gladys, 'nextcloud').device;
  assert.equal(appIdOf(gladys, nextcloud, snapshot), 'nextcloud');
  assert.equal(appIdOf(gladys, serverExternalId(gladys), snapshot), null);
  assert.equal(appIdOf(gladys, 'ext:test-integration:app:unknown', snapshot), null);

  // Before the first read (Umbrel unreachable at startup), the device param.
  const known = [{ external_id: nextcloud, params: [{ name: APP_ID_PARAM, value: 'nextcloud' }] }];
  assert.equal(appIdOf(gladys, nextcloud, null, known), 'nextcloud');
  // A param that does not match its device is ignored.
  const forged = [{ external_id: nextcloud, params: [{ name: APP_ID_PARAM, value: 'bitcoin' }] }];
  assert.equal(appIdOf(gladys, nextcloud, null, forged), null);
});
