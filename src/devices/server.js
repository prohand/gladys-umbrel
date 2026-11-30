// -----------------------------------------------------------------------------
// Device type: the Umbrel server itself.
//
// Read-only sensors filled from each snapshot: reachability, CPU load and
// temperature, memory, disk, uptime, umbrelOS version, update available and
// number of running apps.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { percentOf, runningAppsOf } from '../umbrel.js';

const DEVICE_TYPE = 'server';

// One integration instance reads ONE Umbrel (address + password in the
// configuration), and umbrelOS gives no identifier that every release
// exposes: the server is keyed by this constant. It never changes, so a new
// IP address (DHCP) or an umbrelOS update keeps the device, its history and
// the scenes using it. The ids are scoped to the integration by the SDK.
export const SERVER_PLATFORM_ID = 'umbrel';

// Feature keys: they are part of the external ids, so they never change.
export const SERVER_FEATURES = {
  ONLINE: 'online',
  CPU_USAGE: 'cpu-usage',
  CPU_TEMPERATURE: 'cpu-temperature',
  MEMORY_USAGE: 'memory-usage',
  MEMORY_USED: 'memory-used',
  DISK_USAGE: 'disk-usage',
  DISK_USED: 'disk-used',
  DISK_FREE: 'disk-free',
  UPTIME: 'uptime',
  UPDATE_AVAILABLE: 'update-available',
  VERSION: 'version',
  APPS_RUNNING: 'apps-running',
};

const BYTES_PER_GB = 1e9;
const toGigabytes = (bytes) =>
  bytes === null ? null : Math.round((bytes / BYTES_PER_GB) * 100) / 100;
const toHours = (seconds) => (seconds === null ? null : Math.round((seconds / 3600) * 10) / 10);

// Fixed generous ranges: a range that followed the hardware would change the
// feature structure, and Gladys would then ask the user to update the device.
const MAX_MEMORY_GB = 4096;
const MAX_DISK_GB = 1_000_000;
const MAX_UPTIME_HOURS = 1_000_000;
const MAX_APPS = 1000;

const readOnly = { read_only: true, has_feedback: false, keep_history: true };

export function serverIds(gladys) {
  return gladys.externalIds(DEVICE_TYPE, SERVER_PLATFORM_ID);
}

export function serverExternalId(gladys) {
  return serverIds(gladys).device;
}

/** Discovery payload of the server device. */
export function buildServerDevice(gladys) {
  const ids = serverIds(gladys);
  const percent = (key, name) => ({
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.PERCENT,
    min: 0,
    max: 100,
    ...readOnly,
  });
  const gigabytes = (key, name, max) => ({
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.DATA,
    type: DEVICE_FEATURE_TYPES.DATA.SIZE,
    unit: DEVICE_FEATURE_UNITS.GIGABYTE,
    min: 0,
    max,
    ...readOnly,
  });
  return {
    name: 'Umbrel',
    external_id: ids.device,
    // Refreshed by the integration's own timer (the configured interval can
    // be slower than the 1-minute ceiling of the Gladys poller).
    should_poll: false,
    features: [
      {
        name: 'Online',
        external_id: ids.feature(SERVER_FEATURES.ONLINE),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        min: 0,
        max: 1,
        ...readOnly,
      },
      percent(SERVER_FEATURES.CPU_USAGE, 'CPU usage'),
      {
        name: 'CPU temperature',
        external_id: ids.feature(SERVER_FEATURES.CPU_TEMPERATURE),
        // The device's own temperature, kept out of the room averages.
        category: DEVICE_FEATURE_CATEGORIES.DEVICE_TEMPERATURE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.CELSIUS,
        min: -20,
        max: 150,
        ...readOnly,
      },
      percent(SERVER_FEATURES.MEMORY_USAGE, 'Memory usage'),
      gigabytes(SERVER_FEATURES.MEMORY_USED, 'Memory used', MAX_MEMORY_GB),
      percent(SERVER_FEATURES.DISK_USAGE, 'Storage usage'),
      gigabytes(SERVER_FEATURES.DISK_USED, 'Storage used', MAX_DISK_GB),
      gigabytes(SERVER_FEATURES.DISK_FREE, 'Storage free', MAX_DISK_GB),
      {
        name: 'Uptime',
        external_id: ids.feature(SERVER_FEATURES.UPTIME),
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.HOURS,
        min: 0,
        max: MAX_UPTIME_HOURS,
        read_only: true,
        has_feedback: false,
        // A counter that only grows: its history says nothing useful.
        keep_history: false,
      },
      {
        name: 'Update available',
        external_id: ids.feature(SERVER_FEATURES.UPDATE_AVAILABLE),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        min: 0,
        max: 1,
        ...readOnly,
      },
      {
        name: 'umbrelOS version',
        external_id: ids.feature(SERVER_FEATURES.VERSION),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        // A text feature has no range.
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
      {
        name: 'Running apps',
        external_id: ids.feature(SERVER_FEATURES.APPS_RUNNING),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
        min: 0,
        max: MAX_APPS,
        ...readOnly,
      },
    ],
  };
}

/**
 * States of the server device. `snapshot` is `null` when the Umbrel cannot be
 * read: only the `online` state is published then, the last figures stay.
 */
export function serverStates(gladys, snapshot, online) {
  const ids = serverIds(gladys);
  const states = [];
  const push = (key, state) => {
    if (state !== null && state !== undefined) {
      states.push({ device_feature_external_id: ids.feature(key), state });
    }
  };
  push(SERVER_FEATURES.ONLINE, online ? 1 : 0);
  if (!snapshot || !online) {
    return states;
  }
  const cpuUsage = snapshot.cpuUsage === null ? null : Math.round(snapshot.cpuUsage * 10) / 10;
  push(SERVER_FEATURES.CPU_USAGE, cpuUsage === null ? null : Math.min(100, Math.max(0, cpuUsage)));
  push(SERVER_FEATURES.CPU_TEMPERATURE, snapshot.cpuTemperature);
  push(SERVER_FEATURES.MEMORY_USAGE, percentOf(snapshot.memory.used, snapshot.memory.size));
  push(SERVER_FEATURES.MEMORY_USED, toGigabytes(snapshot.memory.used));
  push(SERVER_FEATURES.DISK_USAGE, percentOf(snapshot.disk.used, snapshot.disk.size));
  push(SERVER_FEATURES.DISK_USED, toGigabytes(snapshot.disk.used));
  push(SERVER_FEATURES.DISK_FREE, toGigabytes(snapshot.disk.free));
  push(SERVER_FEATURES.UPTIME, toHours(snapshot.uptime));
  if (snapshot.update) {
    push(SERVER_FEATURES.UPDATE_AVAILABLE, snapshot.update.available ? 1 : 0);
  }
  if (snapshot.version) {
    states.push({
      device_feature_external_id: ids.feature(SERVER_FEATURES.VERSION),
      text: snapshot.version,
    });
  }
  push(SERVER_FEATURES.APPS_RUNNING, runningAppsOf(snapshot));
  return states;
}
