// -----------------------------------------------------------------------------
// Small key/value memory of the integration, kept across restarts.
//
// The container rootfs is read-only: the file lives under /data, the one
// writable volume. It only holds non-secret bookkeeping (the last umbrelOS
// update announced to the scenes), never a password or a token.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'store' });

/** In-memory store: the default, and what the tests use. */
export function createMemoryStore(initial = {}) {
  const values = { ...initial };
  return {
    get: (key) => values[key],
    set: async (key, value) => {
      values[key] = value;
    },
  };
}

/**
 * Store backed by a JSON file. A missing or unreadable file starts empty; a
 * failed write is logged and the value stays in memory.
 */
export function createFileStore(path) {
  const values = readJson(path);
  return {
    get: (key) => values[key],
    set: async (key, value) => {
      values[key] = value;
      try {
        await writeFile(path, JSON.stringify(values));
      } catch (err) {
        logger.warn(`Could not save ${path}: ${err.message}`);
      }
    },
  };
}

function readJson(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
