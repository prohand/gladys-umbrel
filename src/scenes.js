// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, SDK v0.14+, Gladys 5.1+).
//
// What a scene can ask the Umbrel: start, stop or restart an app, read the
// Umbrel now, restart or shut down the server. index.js registers each entry
// with `gladys.onSceneAction(key, ...)`.
//
//   - `fields` arrive RESOLVED; a `"source": "devices"` field is the chosen
//     device external_id;
//   - the resolved object holds the declared `outputs` (scalars only);
//   - throwing fails THIS action only, the scene continues.
//
// The scene TRIGGERS are fired by src/service.js after each read.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { appIdOf } from './devices/index.js';
import { APP_COMMANDS, POWER_COMMANDS } from './service.js';
import { percentOf, runningAppsOf } from './umbrel.js';

const logger = createLogger({ name: 'scenes' });

/** umbrelOS app id of the device chosen in the scene, or an error. */
export function resolveAppId(gladys, service, externalId) {
  const appId = appIdOf(gladys, externalId, service.snapshot, gladys.devices ?? []);
  if (!appId) {
    throw new Error('Choose an Umbrel app device (the server cannot be started or stopped).');
  }
  return appId;
}

function appCommandAction(command) {
  return async (gladys, { fields, service }) => {
    const appId = resolveAppId(gladys, service, fields.device);
    logger.info(`Scene action ${command}_app <- ${appId}`);
    const state = await service.runAppCommand(appId, command);
    return { state };
  };
}

const round1 = (value) => (value === null ? null : Math.round(value * 10) / 10);

// An unknown figure (no temperature sensor...) is left out of the outputs:
// the scene sees it empty rather than a misleading 0.
const withoutNulls = (outputs) =>
  Object.fromEntries(Object.entries(outputs).filter(([, value]) => value !== null));

export const SCENE_ACTIONS = {
  start_app: appCommandAction(APP_COMMANDS.START),
  stop_app: appCommandAction(APP_COMMANDS.STOP),
  restart_app: appCommandAction(APP_COMMANDS.RESTART),

  // Read the Umbrel now, and hand the figures to the next actions of the
  // scene (e.g. "if storage usage > 90 %, send me a message").
  async refresh(gladys, { service }) {
    logger.info('Scene action refresh');
    const snapshot = await service.refresh({ force: true });
    if (!snapshot) {
      return { online: false };
    }
    return withoutNulls({
      online: true,
      cpu_usage: round1(snapshot.cpuUsage),
      cpu_temperature: snapshot.cpuTemperature,
      memory_usage: percentOf(snapshot.memory.used, snapshot.memory.size),
      storage_usage: percentOf(snapshot.disk.used, snapshot.disk.size),
      running_apps: runningAppsOf(snapshot),
      update_available: snapshot.update?.available === true,
    });
  },

  async restart_server(gladys, { service }) {
    logger.info('Scene action restart_server');
    await service.runPowerCommand(POWER_COMMANDS.RESTART);
    return undefined;
  },

  async shutdown_server(gladys, { service }) {
    logger.info('Scene action shutdown_server');
    await service.runPowerCommand(POWER_COMMANDS.SHUTDOWN);
    return undefined;
  },
};
