// -----------------------------------------------------------------------------
// Device type: an app installed on the Umbrel (Nextcloud, Bitcoin Node, Home
// Assistant...), one device per app.
//
// The on/off switch starts and stops the app; CPU and memory show what it
// uses. The device is keyed by the umbrelOS app id (`nextcloud`,
// `bitcoin`...), the stable identifier of the app store, never by its name.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { APP_STATES } from '../umbrel.js';

const DEVICE_TYPE = 'app';

// Device param holding the umbrelOS app id, read back on a command.
export const APP_ID_PARAM = 'UMBREL_APP_ID';

// Feature keys: they are part of the external ids, so they never change.
export const APP_FEATURES = {
  RUNNING: 'running',
  CPU_USAGE: 'cpu-usage',
  MEMORY_USED: 'memory-used',
};

const BYTES_PER_MB = 1e6;
const MAX_MEMORY_MB = 4_096_000;

export function appIds(gladys, appId) {
  return gladys.externalIds(DEVICE_TYPE, appId);
}

export function appExternalId(gladys, appId) {
  return appIds(gladys, appId).device;
}

/** Discovery payload of one app. */
export function buildAppDevice(gladys, app) {
  const ids = appIds(gladys, app.id);
  return {
    name: `${app.name} (Umbrel)`,
    external_id: ids.device,
    should_poll: false,
    params: [{ name: APP_ID_PARAM, value: app.id }],
    features: [
      {
        name: 'Running',
        external_id: ids.feature(APP_FEATURES.RUNNING),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        // The real state comes back from the Umbrel after the command.
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'CPU usage',
        external_id: ids.feature(APP_FEATURES.CPU_USAGE),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Memory used',
        external_id: ids.feature(APP_FEATURES.MEMORY_USED),
        category: DEVICE_FEATURE_CATEGORIES.DATA,
        type: DEVICE_FEATURE_TYPES.DATA.SIZE,
        unit: DEVICE_FEATURE_UNITS.MEGABYTE,
        min: 0,
        max: MAX_MEMORY_MB,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ],
  };
}

/** States of one app device, from its snapshot entry. */
export function appStates(gladys, app) {
  const ids = appIds(gladys, app.id);
  const states = [];
  // A transitional state (starting, stopping...) publishes nothing: the
  // switch keeps its last stable position until the app settles.
  if (app.state !== null) {
    states.push({
      device_feature_external_id: ids.feature(APP_FEATURES.RUNNING),
      state: app.state === APP_STATES.RUNNING ? 1 : 0,
    });
  }
  if (app.cpuUsage !== null) {
    states.push({
      device_feature_external_id: ids.feature(APP_FEATURES.CPU_USAGE),
      state: Math.round(Math.min(100, Math.max(0, app.cpuUsage)) * 10) / 10,
    });
  }
  if (app.memoryUsed !== null) {
    states.push({
      device_feature_external_id: ids.feature(APP_FEATURES.MEMORY_USED),
      state: Math.round((app.memoryUsed / BYTES_PER_MB) * 10) / 10,
    });
  }
  return states;
}
