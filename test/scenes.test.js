import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { appIds } from '../src/devices/app.js';
import { serverExternalId } from '../src/devices/server.js';
import { SCENE_TRIGGERS } from '../src/service.js';
import { createFakeUmbrel, umbrelConfig } from './helpers/fake-umbrel.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const outputsOf = (key) =>
  (manifest.scene_actions.find((entry) => entry.key === key).outputs ?? []).map(
    (output) => output.key,
  );

async function start(t, { umbrel = createFakeUmbrel() } = {}) {
  const gladys = createFakeGladys({ config: umbrelConfig() });
  const { service } = registerHandlers(gladys, { fetch: umbrel.fetch });
  t.after(() => service.stop());
  await gladys.connect();
  return { gladys, service, umbrel };
}

function assertDeclaredOutputs(key, data) {
  const declared = outputsOf(key);
  for (const [output, value] of Object.entries(data ?? {})) {
    assert.ok(declared.includes(output), `${key}: output "${output}" is not declared`);
    assert.ok(value === null || typeof value !== 'object', `${key}: "${output}" is a scalar`);
  }
}

test('start_app, stop_app and restart_app drive the chosen app', async (t) => {
  const { gladys, umbrel } = await start(t);
  const device = appIds(gladys, 'jellyfin').device;
  const jellyfin = () => umbrel.apps.find((app) => app.id === 'jellyfin');

  const started = await gladys.fake.sceneAction('start_app', { device });
  assert.deepEqual(started, { success: true, data: { outputs: { state: 'running' } } });
  assert.equal(jellyfin().state, 'running');
  assertDeclaredOutputs('start_app', started.data.outputs);

  const restarted = await gladys.fake.sceneAction('restart_app', { device });
  assert.deepEqual(restarted.data.outputs, { state: 'running' });
  assert.equal(umbrel.procedures().filter((p) => p === 'apps.restart').length, 1);

  const stopped = await gladys.fake.sceneAction('stop_app', { device });
  assert.deepEqual(stopped.data.outputs, { state: 'stopped' });
  assert.equal(jellyfin().state, 'stopped');

  // Never an event as a consequence of an action: no scene loop.
  assert.equal(
    gladys.fake.sceneEvents.filter((event) => event.key === SCENE_TRIGGERS.APP_STATE_CHANGED)
      .length,
    0,
  );
});

test('an app action on the server device fails that action only', async (t) => {
  const { gladys, umbrel } = await start(t);
  const ack = await gladys.fake.sceneAction('stop_app', { device: serverExternalId(gladys) });
  assert.equal(ack.success, false);
  assert.match(ack.error, /Umbrel app/);
  assert.ok(!umbrel.procedures().includes('apps.stop'));
});

test('refresh hands the figures to the next actions of the scene', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.sceneAction('refresh', {});
  assert.deepEqual(ack.data.outputs, {
    online: true,
    cpu_usage: 23.5,
    cpu_temperature: 52.5,
    memory_usage: 37.5,
    storage_usage: 40,
    running_apps: 2,
    update_available: false,
  });
  assertDeclaredOutputs('refresh', ack.data.outputs);
});

test('refresh says offline when the Umbrel does not answer', async (t) => {
  const { gladys, umbrel } = await start(t);
  umbrel.online = false;
  const ack = await gladys.fake.sceneAction('refresh', {});
  assert.deepEqual(ack.data.outputs, { online: false });
});

test('refresh leaves out a figure the Umbrel does not give', async (t) => {
  const { gladys } = await start(t, { umbrel: createFakeUmbrel({ cpuTemperature: null }) });
  const ack = await gladys.fake.sceneAction('refresh', {});
  assert.equal('cpu_temperature' in ack.data.outputs, false);
});

test('restart_server and shutdown_server reach umbrelOS, without online/offline events', async (t) => {
  const { gladys, service, umbrel } = await start(t);
  assert.deepEqual(await gladys.fake.sceneAction('restart_server', {}), { success: true });
  assert.ok(umbrel.procedures().includes('system.restart'));

  // The Umbrel reboots: a scene bound to the connection trigger must not
  // react to the restart it asked for.
  umbrel.online = false;
  await service.refresh();
  await service.refresh();
  umbrel.online = true;
  await service.refresh();
  assert.deepEqual(gladys.fake.sceneEvents, []);

  assert.deepEqual(await gladys.fake.sceneAction('shutdown_server', {}), { success: true });
  assert.ok(umbrel.procedures().includes('system.shutdown'));
});

test('every scene action is registered', async (t) => {
  const { gladys } = await start(t);
  for (const { key } of manifest.scene_actions) {
    const ack = await gladys.fake.sceneAction(key, { device: appIds(gladys, 'nextcloud').device });
    assert.doesNotMatch(ack.error ?? '', /not implemented/i, key);
  }
});
