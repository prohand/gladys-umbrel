// -----------------------------------------------------------------------------
// What the integration reads from umbrelOS, and how it reads it.
//
// One read is a "snapshot": the system figures (CPU, temperature, memory,
// disk, uptime, version, update) and the installed apps with their state. It
// is pure data, turned into Gladys states by src/devices/ and into scene
// events by src/service.js.
// -----------------------------------------------------------------------------

// Procedures of umbreld (packages/umbreld/source/modules/*/routes.ts in
// getumbrel/umbrel). `system.checkUpdate` is the name every umbrelOS release
// answers to (later releases keep it as an alias of `update.check`).
export const PROCEDURES = {
  VERSION: 'system.version',
  UPTIME: 'system.uptime',
  CPU_USAGE: 'system.cpuUsage',
  CPU_TEMPERATURE: 'system.cpuTemperature',
  MEMORY_USAGE: 'system.memoryUsage',
  DISK_USAGE: 'system.systemDiskUsage',
  CHECK_UPDATE: 'system.checkUpdate',
  RESTART: 'system.restart',
  SHUTDOWN: 'system.shutdown',
  APPS_LIST: 'apps.list',
  APP_START: 'apps.start',
  APP_STOP: 'apps.stop',
  APP_RESTART: 'apps.restart',
};

// The two stable states an app is reported in. umbrelOS also reports
// transitional ones (starting, stopping, updating...), see appStateOf.
export const APP_STATES = { RUNNING: 'running', STOPPED: 'stopped' };

// umbrelOS still reports a started app as `ready` in some places ("TODO:
// Change ready to running" in umbreld): both mean running.
const RUNNING_STATES = new Set(['running', 'ready']);

/**
 * Stable state of an app, or `null` while it is between two states (starting,
 * stopping, restarting, installing, updating, uninstalling, unknown).
 */
export function appStateOf(rawState) {
  if (RUNNING_STATES.has(rawState)) {
    return APP_STATES.RUNNING;
  }
  if (rawState === 'stopped') {
    return APP_STATES.STOPPED;
  }
  return null;
}

const finiteOrNull = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

// Per-app figure of a `{ apps: [{ id, used }] }` usage answer.
function usageByApp(usage) {
  const byApp = new Map();
  for (const entry of usage?.apps ?? []) {
    if (typeof entry?.id === 'string') {
      byApp.set(entry.id, finiteOrNull(entry.used));
    }
  }
  return byApp;
}

/**
 * Turn the raw answers of umbreld into a snapshot. Any answer can be missing
 * (`undefined`): an older release lacking a procedure, a device without a
 * temperature sensor... The figure is then `null`.
 */
export function parseSnapshot(raw) {
  const { version, uptime, cpuUsage, cpuTemperature, memoryUsage, diskUsage, apps, update } = raw;
  const cpuByApp = usageByApp(cpuUsage);
  const memoryByApp = usageByApp(memoryUsage);

  const diskSize = finiteOrNull(diskUsage?.size);
  const diskUsed = finiteOrNull(diskUsage?.totalUsed);
  // `available` appeared in later releases; before, free = size - used.
  const diskFree =
    finiteOrNull(diskUsage?.available) ??
    (diskSize !== null && diskUsed !== null ? Math.max(0, diskSize - diskUsed) : null);

  return {
    version: typeof version?.version === 'string' ? version.version : null,
    versionName: typeof version?.name === 'string' ? version.name : null,
    uptime: finiteOrNull(uptime),
    // umbreld already divides by the number of threads: a percentage of the
    // whole machine.
    cpuUsage: finiteOrNull(cpuUsage?.totalUsed),
    cpuTemperature: finiteOrNull(cpuTemperature?.temperature),
    memory: { size: finiteOrNull(memoryUsage?.size), used: finiteOrNull(memoryUsage?.totalUsed) },
    disk: { size: diskSize, used: diskUsed, free: diskFree },
    update: update
      ? {
          available: update.available === true,
          version: typeof update.version === 'string' ? update.version : null,
        }
      : null,
    apps: (Array.isArray(apps) ? apps : [])
      .filter((app) => typeof app?.id === 'string' && app.id !== '')
      .map((app) => ({
        id: app.id,
        // An app whose manifest cannot be read comes as `{ id, error }`.
        name: typeof app.name === 'string' && app.name !== '' ? app.name : app.id,
        version: typeof app.version === 'string' ? app.version : null,
        rawState: typeof app.state === 'string' ? app.state : 'unknown',
        state: appStateOf(app.state),
        cpuUsage: cpuByApp.get(app.id) ?? null,
        memoryUsed: memoryByApp.get(app.id) ?? null,
      })),
  };
}

/**
 * Read a snapshot from the Umbrel.
 *
 * `apps.list` runs first and alone: it opens the session (a single login), and
 * its failure means the Umbrel cannot be read at all. The other figures are
 * read in parallel and are optional.
 *
 * @param {import('./umbrel-client.js').UmbrelClient} client
 * @param {object} options
 * @param {boolean} options.checkUpdate ask umbrelOS whether an update exists
 *   (it asks Umbrel's update server: done every few hours only)
 * @param {object|null} options.previousUpdate answer kept from the last check
 */
export async function readSnapshot(client, { checkUpdate = false, previousUpdate = null } = {}) {
  const apps = await client.query(PROCEDURES.APPS_LIST);
  const optional = (procedure) => client.query(procedure).catch(() => undefined);
  const [version, uptime, cpuUsage, cpuTemperature, memoryUsage, diskUsage, update] =
    await Promise.all([
      optional(PROCEDURES.VERSION),
      optional(PROCEDURES.UPTIME),
      optional(PROCEDURES.CPU_USAGE),
      optional(PROCEDURES.CPU_TEMPERATURE),
      optional(PROCEDURES.MEMORY_USAGE),
      optional(PROCEDURES.DISK_USAGE),
      checkUpdate ? optional(PROCEDURES.CHECK_UPDATE) : Promise.resolve(undefined),
    ]);
  const snapshot = parseSnapshot({
    version,
    uptime,
    cpuUsage,
    cpuTemperature,
    memoryUsage,
    diskUsage,
    apps,
    update,
  });
  if (!update && previousUpdate) {
    // The announced version got installed since the last check: up to date,
    // without waiting for the next check.
    snapshot.update =
      previousUpdate.available && previousUpdate.version === snapshot.version
        ? { ...previousUpdate, available: false }
        : previousUpdate;
  }
  snapshot.updateChecked = Boolean(update);
  return snapshot;
}

/** Percentage of `used` over `size`, one decimal, or `null`. */
export function percentOf(used, size) {
  if (used === null || size === null || size <= 0) {
    return null;
  }
  return Math.round(Math.min(100, Math.max(0, (used / size) * 100)) * 10) / 10;
}

/** Number of apps in the running state. */
export function runningAppsOf(snapshot) {
  return snapshot.apps.filter((app) => app.state === APP_STATES.RUNNING).length;
}
