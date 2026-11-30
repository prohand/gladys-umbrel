import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { NOT_CONFIGURED } from '../src/messages.js';
import { UMBREL_STATUS_WIDGET, WIDGET_KEYS, refreshWidgets } from '../src/widgets.js';
import { createFakeUmbrel, umbrelConfig } from './helpers/fake-umbrel.js';

async function start(t, { umbrel = createFakeUmbrel(), config = umbrelConfig() } = {}) {
  const gladys = createFakeGladys({ config });
  const { service } = registerHandlers(gladys, { fetch: umbrel.fetch });
  t.after(() => service.stop());
  await gladys.connect();
  return { gladys, service, umbrel };
}

async function contentOf(gladys, options = { language: 'en', units: 'metric' }) {
  const ack = await gladys.fake.widgetGet(UMBREL_STATUS_WIDGET, options);
  assert.equal(ack.success, true);
  return ack.data.content;
}

const ofType = (content, type) => content.components.filter((c) => c.type === type);

test('the full content is rendered exactly as sent', async (t) => {
  const { gladys } = await start(t);
  const content = await contentOf(gladys);
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(content), []);
  assert.deepEqual(
    ofType(content, 'gauge').map((gauge) => gauge.value),
    [23, 38, 40],
  );
  assert.equal(ofType(content, 'value')[0].unit, '°C');
  const [apps] = ofType(content, 'card-list');
  assert.deepEqual(
    apps.items.map((item) => [item.title, item.badge.text.en]),
    [
      ['Nextcloud', 'Running'],
      ['Bitcoin Node', 'Running'],
      ['Jellyfin', 'Stopped'],
    ],
  );
  const [status] = ofType(content, 'status');
  assert.deepEqual(
    status.items.map((item) => item.label.en),
    ['Connection', 'umbrelOS', 'Update', 'Running apps', 'Uptime'],
  );
  assert.equal(status.items[3].value, '2 / 3');
  assert.deepEqual(status.items[4].value.en, '3d 4h');
});

test('every text of the content exists in the four languages', async (t) => {
  const { gladys } = await start(t);
  const texts = [];
  const collect = (value) => {
    if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        texts.push(value);
      } else {
        Object.values(value).forEach(collect);
      }
    }
  };
  collect(await contentOf(gladys));
  assert.ok(texts.length > 0);
  for (const text of texts) {
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.equal(typeof text[lang], 'string', `${text.en}: missing ${lang}`);
    }
  }
});

test('a US dashboard reads the temperature in Fahrenheit', async (t) => {
  const { gladys } = await start(t);
  const content = await contentOf(gladys, { language: 'en', units: 'us' });
  const [temperature] = ofType(content, 'value');
  assert.equal(temperature.unit, '°F');
  assert.equal(temperature.value, 127);
});

test('a busy, crowded Umbrel still fits the content budget', async (t) => {
  const umbrel = createFakeUmbrel({
    cpu: { threads: 4, totalUsed: 97 },
    update: { available: true, version: '1.5.0', name: 'umbrelOS 1.5.0', releaseNotes: '' },
  });
  umbrel.apps = Array.from({ length: 20 }, (_, index) => ({
    id: `app-${index}`,
    name: `A very long application name number ${index} that goes on`,
    version: '1.0.0',
    state: index % 3 === 0 ? 'updating' : 'running',
  }));
  const { gladys } = await start(t, { umbrel });
  const content = await contentOf(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(ofType(content, 'card-list')[0].items.length, 8);
  assert.equal(ofType(content, 'gauge')[0].color, 'danger');
});

test('an Umbrel without apps says so', async (t) => {
  const umbrel = createFakeUmbrel({ apps: [] });
  const { gladys } = await start(t, { umbrel });
  const content = await contentOf(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(ofType(content, 'card-list').length, 0);
  assert.match(ofType(content, 'text')[0].text.en, /No app/);
});

test('not configured: the card says what to do, without a button', async (t) => {
  const { gladys } = await start(t, { config: {} });
  const content = await contentOf(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.deepEqual(ofType(content, 'text')[0].text, NOT_CONFIGURED);
  assert.equal(ofType(content, 'button').length, 0);
});

test('unreachable from the start: the card explains, the button retries', async (t) => {
  const { gladys } = await start(t, { umbrel: createFakeUmbrel({ online: false }) });
  const content = await contentOf(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(ofType(content, 'text')[0].text.en, /unreachable/);
  assert.equal(ofType(content, 'button').length, 1);
});

test('offline after a good read: the last figures stay, the connection turns red', async (t) => {
  const { gladys, service, umbrel } = await start(t);
  umbrel.online = false;
  await service.refresh();
  await service.refresh();
  const content = await contentOf(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  const [status] = ofType(content, 'status');
  assert.equal(status.items[0].value.en, 'Offline');
  assert.equal(status.items[0].color, 'danger');
  assert.ok(!status.items.some((item) => item.label.en === 'Uptime'), 'no stale uptime');
});

test('the refresh button reads the Umbrel and answers a short toast', async (t) => {
  const { gladys, umbrel } = await start(t);
  const content = await contentOf(gladys);
  const [button] = ofType(content, 'button');
  const reads = umbrel.procedures().filter((p) => p === 'apps.list').length;
  const ack = await gladys.fake.widgetAction(UMBREL_STATUS_WIDGET, button.action.key, {});
  assert.equal(ack.success, true);
  assert.equal(umbrel.procedures().filter((p) => p === 'apps.list').length, reads + 1);
  const { message } = ack.data;
  assert.ok(message.en.length <= 200);

  umbrel.online = false;
  const failed = await gladys.fake.widgetAction(UMBREL_STATUS_WIDGET, button.action.key, {});
  assert.match(failed.data.message.en, /unreachable/);
});

test('an unknown widget action fails, so the user sees the error', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.widgetAction(UMBREL_STATUS_WIDGET, 'unknown', {});
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, WIDGET_KEYS);
});
