// -----------------------------------------------------------------------------
// Device registry.
//
// The Umbrel is published as one server device plus one device per installed
// app. The list follows the apps installed on the Umbrel: it is built from
// the last snapshot (see src/umbrel.js).
// -----------------------------------------------------------------------------

import { APP_ID_PARAM, appExternalId, appStates, buildAppDevice } from './app.js';
import { buildServerDevice, serverExternalId, serverStates } from './server.js';

/**
 * Discovery payload: the server, then the apps of the snapshot. Without a
 * snapshot yet (Umbrel not reached), the server alone.
 */
export function buildDiscoveredDevices(gladys, snapshot) {
  const apps = [...(snapshot?.apps ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  return [buildServerDevice(gladys), ...apps.map((app) => buildAppDevice(gladys, app))];
}

/** Every state of the snapshot, ready for `publishChangedStates`. */
export function buildStates(gladys, snapshot, online) {
  const states = serverStates(gladys, snapshot, online);
  if (snapshot && online) {
    for (const app of snapshot.apps) {
      states.push(...appStates(gladys, app));
    }
  }
  return states;
}

/** External ids of every published device (for the transport badges). */
export function deviceExternalIds(gladys, snapshot) {
  return buildDiscoveredDevices(gladys, snapshot).map((device) => device.external_id);
}

/**
 * umbrelOS app id behind a device external id, or `null` when the device is
 * not an app (the server, an unknown id).
 *
 * Read from the snapshot first, then from the `UMBREL_APP_ID` param of the
 * devices Gladys knows (an app seen before the integration restarted).
 */
export function appIdOf(gladys, externalId, snapshot, knownDevices = []) {
  if (typeof externalId !== 'string' || externalId === serverExternalId(gladys)) {
    return null;
  }
  const fromSnapshot = snapshot?.apps.find((app) => appExternalId(gladys, app.id) === externalId);
  if (fromSnapshot) {
    return fromSnapshot.id;
  }
  const device = knownDevices.find((candidate) => candidate.external_id === externalId);
  const param = device?.params?.find((candidate) => candidate.name === APP_ID_PARAM);
  return typeof param?.value === 'string' && appExternalId(gladys, param.value) === externalId
    ? param.value
    : null;
}
