import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileStore, createMemoryStore } from '../src/store.js';

test('the memory store keeps values', async () => {
  const store = createMemoryStore({ a: 1 });
  assert.equal(store.get('a'), 1);
  await store.set('b', 'two');
  assert.equal(store.get('b'), 'two');
});

test('the file store survives a restart', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'umbrel-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'state.json');
  await createFileStore(path).set('notified_update_version', '1.5.0');
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), {
    notified_update_version: '1.5.0',
  });
  assert.equal(createFileStore(path).get('notified_update_version'), '1.5.0');
});

test('a missing, corrupt or unwritable file never breaks the integration', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'umbrel-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const corrupt = join(dir, 'corrupt.json');
  await writeFile(corrupt, '{ not json');
  assert.equal(createFileStore(corrupt).get('x'), undefined);
  assert.equal(createFileStore(join(dir, 'missing.json')).get('x'), undefined);

  // A directory that does not exist: the write fails, the value stays in memory.
  const store = createFileStore(join(dir, 'nope', 'state.json'));
  await store.set('x', 1);
  assert.equal(store.get('x'), 1);
});
