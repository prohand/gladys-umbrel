// -----------------------------------------------------------------------------
// The Umbrel service: reads the Umbrel at the configured interval and turns
// each read into what Gladys shows.
//
// After each read it:
//   - publishes the states of the server and app devices (changed values
//     only, see publishChangedStates);
//   - re-publishes the discovered devices when the installed apps changed;
//   - reports the connection status and the per-device transport badge;
//   - fires the scene triggers: server online/offline, app started/stopped,
//     umbrelOS update available;
//   - asks the dashboard widget to re-pull its content.
//
// The refresh runs on its own timer rather than on the Gladys poller: the
// configured interval can be slower than one minute, and the scene triggers
// keep working whichever devices the user created.
// -----------------------------------------------------------------------------

import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { baseUrlOf, isConfigured, normalizeConfig } from './config.js';
import { buildDiscoveredDevices, buildStates, deviceExternalIds } from './devices/index.js';
import { appExternalId } from './devices/app.js';
import { NOT_CONFIGURED, errorMessageOf } from './messages.js';
import { createMemoryStore } from './store.js';
import { UmbrelClient, UMBREL_ERRORS } from './umbrel-client.js';
import { APP_STATES, PROCEDURES, readSnapshot } from './umbrel.js';

const logger = createLogger({ name: 'umbrel' });

// Scene trigger keys, as declared in the manifest `scene_triggers`.
export const SCENE_TRIGGERS = {
  CONNECTION_CHANGED: 'server_connection_changed',
  APP_STATE_CHANGED: 'app_state_changed',
  UPDATE_AVAILABLE: 'update_available',
};

export const CONNECTION_STATUSES = { ONLINE: 'online', OFFLINE: 'offline' };

export const APP_COMMANDS = {
  START: 'start',
  STOP: 'stop',
  RESTART: 'restart',
};

const APP_COMMAND_PROCEDURES = {
  [APP_COMMANDS.START]: PROCEDURES.APP_START,
  [APP_COMMANDS.STOP]: PROCEDURES.APP_STOP,
  [APP_COMMANDS.RESTART]: PROCEDURES.APP_RESTART,
};

export const POWER_COMMANDS = { RESTART: 'restart', SHUTDOWN: 'shutdown' };

// Starting an app pulls and starts its containers: it can take a while. The
// scene actions allow 120 s, this leaves room for the refresh after it.
export const APP_COMMAND_TIMEOUT_MS = 100_000;

// umbrelOS asks Umbrel's update server: once every 6 hours is plenty.
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

// One failed read can be a blip (Wi-Fi, a busy Umbrel): the server is
// declared offline after two in a row.
export const OFFLINE_AFTER_FAILURES = 2;

// After a restart or a shutdown asked through Gladys, the server goes offline
// then comes back: no online/offline event during that window, a scene bound
// to them would otherwise react to its own command.
const POWER_COMMAND_QUIET_MS = 15 * 60 * 1000;

// An app state change asked through Gladys fires no event (same reason).
const EXPECTED_STATE_TTL_MS = 5 * 60 * 1000;

// Re-send unchanged values every 30 minutes, so they stay recently dated.
const STATES_HEARTBEAT_MS = 30 * 60 * 1000;

// Store key of the last umbrelOS version announced by `update_available`.
const NOTIFIED_UPDATE_KEY = 'notified_update_version';

export class UmbrelService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] HTTP client (injected in the tests)
   * @param {{ get: Function, set: Function }} [options.store] persistent memory
   * @param {() => void} [options.onUpdate] called after every read
   * @param {() => number} [options.now]
   */
  constructor(gladys, { fetch, store = createMemoryStore(), onUpdate = () => {}, now } = {}) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.store = store;
    this.onUpdate = onUpdate;
    this.now = now ?? (() => Date.now());

    this.config = normalizeConfig();
    this.client = null;
    // Last successful read, kept while the Umbrel is unreachable.
    this.snapshot = null;
    // true / false once known, null before the first verdict.
    this.online = null;
    this.lastError = null;
    this.failures = 0;
    // A refused password is not retried at every interval: umbrelOS limits
    // the login attempts. A new config or a connection test unblocks it.
    this.authBlocked = false;
    this.lastUpdateCheck = 0;
    this.appStates = new Map();
    this.expectedAppStates = new Map();
    this.quietConnectionUntil = 0;
    this.inFlight = null;
    this.timer = null;
    this.running = false;
    this.resetPublications();
  }

  /** Forget what was sent to Gladys, so it is sent again (reconnection). */
  resetPublications() {
    this.publishedDevicesKey = null;
    this.connectionKey = null;
    this.transportsKey = null;
  }

  /** Apply a (new) configuration. */
  configure(rawConfig) {
    const config = normalizeConfig(rawConfig);
    const target = `${baseUrlOf(config.host)}|${config.password}`;
    const previousTarget = `${baseUrlOf(this.config.host)}|${this.config.password}`;
    this.config = config;
    if (target === previousTarget && this.client) {
      return;
    }
    this.client = isConfigured(config)
      ? new UmbrelClient({
          baseUrl: baseUrlOf(config.host),
          password: config.password,
          ...(this.fetch ? { fetch: this.fetch } : {}),
        })
      : null;
    // Possibly another Umbrel: start over, without events for what differs.
    this.authBlocked = false;
    this.failures = 0;
    this.online = null;
    this.lastError = null;
    this.lastUpdateCheck = 0;
    this.appStates = new Map();
    this.expectedAppStates = new Map();
  }

  // --- Refresh loop -------------------------------------------------------

  start() {
    this.running = true;
    this.#schedule();
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** Re-arm the timer, e.g. after the interval changed. */
  reschedule() {
    if (this.running) {
      this.#schedule();
    }
  }

  #schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      await this.refresh().catch((err) => logger.error('Refresh failed', err));
      if (this.running) {
        this.#schedule();
      }
    }, this.config.poll_frequency * 1000);
  }

  /**
   * Read the Umbrel and publish the result. Resolves the snapshot, or `null`
   * when the Umbrel could not be read. Concurrent calls share the read in
   * progress; `force` runs a new one after it, even when the password was
   * refused before (connection test, scene action).
   */
  refresh({ force = false } = {}) {
    if (this.inFlight && !force) {
      return this.inFlight;
    }
    const previous = this.inFlight ?? Promise.resolve();
    const tracked = previous
      .catch(() => {})
      .then(() => this.#refresh(force))
      .finally(() => {
        if (this.inFlight === tracked) {
          this.inFlight = null;
        }
      });
    this.inFlight = tracked;
    return tracked;
  }

  async #refresh(force) {
    if (!this.client) {
      await this.#reportConnection(false, NOT_CONFIGURED);
      this.onUpdate();
      return null;
    }
    if (this.authBlocked && !force) {
      return null;
    }

    const now = this.now();
    const checkUpdate = now - this.lastUpdateCheck >= UPDATE_CHECK_INTERVAL_MS;
    let snapshot;
    try {
      snapshot = await readSnapshot(this.client, {
        checkUpdate,
        previousUpdate: this.snapshot?.update ?? null,
      });
    } catch (err) {
      await this.#onReadFailure(err);
      return null;
    }
    if (checkUpdate) {
      // Also after a failed check: retried in 6 hours, not at every read.
      this.lastUpdateCheck = now;
    }

    const wasOnline = this.online;
    this.snapshot = snapshot;
    this.online = true;
    this.failures = 0;
    this.lastError = null;
    this.authBlocked = false;

    await this.#publishDevicesIfChanged();
    await this.#publishStates();
    await this.publishTransports();
    await this.#reportConnection(true);
    await this.#fireEvents(wasOnline, snapshot);
    this.onUpdate();
    return snapshot;
  }

  async #onReadFailure(err) {
    this.lastError = err;
    logger.warn(`Reading the Umbrel failed: ${err.message}`);
    if (err.isAuthProblem) {
      this.authBlocked = true;
    } else if (err.kind === UMBREL_ERRORS.UNREACHABLE) {
      this.failures += 1;
      if (this.failures >= OFFLINE_AFTER_FAILURES && this.online !== false) {
        const wasOnline = this.online;
        this.online = false;
        await this.#publishStates();
        await this.publishTransports();
        if (wasOnline === true) {
          await this.#fireConnectionEvent(CONNECTION_STATUSES.OFFLINE);
        }
      }
    }
    await this.#reportConnection(false, errorMessageOf(err));
    this.onUpdate();
  }

  // --- Publications to Gladys -----------------------------------------------

  /** Publish the discovered devices (server + installed apps). */
  async publishDevices() {
    const devices = buildDiscoveredDevices(this.gladys, this.snapshot);
    await this.gladys.publishDiscoveredDevices(devices);
    this.publishedDevicesKey = this.#devicesKey();
  }

  #devicesKey() {
    return JSON.stringify((this.snapshot?.apps ?? []).map((app) => [app.id, app.name]));
  }

  async #publishDevicesIfChanged() {
    if (this.publishedDevicesKey !== this.#devicesKey()) {
      await this.#safely('publish the devices', () => this.publishDevices());
    }
  }

  async #publishStates() {
    const states = buildStates(this.gladys, this.snapshot, this.online === true);
    await this.#safely('publish the states', () =>
      this.gladys.publishChangedStates(states, { heartbeat: STATES_HEARTBEAT_MS }),
    );
  }

  /**
   * Publish the transport badge of the created devices: `local` while the
   * Umbrel answers, `unreachable` once it is offline. Sent again only when it
   * changed (or after a device was created, see index.js).
   */
  async publishTransports() {
    if (this.online === null) {
      return;
    }
    const transport = this.online ? DEVICE_TRANSPORTS.LOCAL : DEVICE_TRANSPORTS.UNREACHABLE;
    // Only the devices the user created carry a badge.
    const created = new Set((this.gladys.devices ?? []).map((device) => device.external_id));
    const ids = deviceExternalIds(this.gladys, this.snapshot).filter((id) => created.has(id));
    const key = JSON.stringify([transport, ids]);
    if (key === this.transportsKey || ids.length === 0) {
      return;
    }
    await this.#safely('publish the transports', async () => {
      await this.gladys.publishTransports(ids.map((id) => ({ external_id: id, transport })));
      this.transportsKey = key;
    });
  }

  async #reportConnection(connected, message) {
    const key = JSON.stringify([connected, message?.en ?? null]);
    if (key === this.connectionKey) {
      return;
    }
    await this.#safely('report the connection status', async () => {
      await this.gladys.setConnectionStatus(connected, message);
      this.connectionKey = key;
    });
  }

  // --- Scene triggers -------------------------------------------------------

  async #fireEvents(wasOnline, snapshot) {
    if (wasOnline === false) {
      await this.#fireConnectionEvent(CONNECTION_STATUSES.ONLINE);
    }
    await this.#fireAppEvents(snapshot);
    await this.#fireUpdateEvent(snapshot);
  }

  async #fireConnectionEvent(status) {
    if (this.now() < this.quietConnectionUntil) {
      return;
    }
    await this.#publishSceneEvent(SCENE_TRIGGERS.CONNECTION_CHANGED, { status });
  }

  async #fireAppEvents(snapshot) {
    const now = this.now();
    const seen = new Set();
    for (const app of snapshot.apps) {
      seen.add(app.id);
      if (app.state === null) {
        continue; // between two states: wait for it to settle
      }
      const previous = this.appStates.get(app.id);
      this.appStates.set(app.id, app.state);
      if (previous === undefined || previous === app.state) {
        continue;
      }
      const expected = this.expectedAppStates.get(app.id);
      if (expected && expected.until > now && expected.state === app.state) {
        this.expectedAppStates.delete(app.id);
        continue;
      }
      await this.#publishSceneEvent(SCENE_TRIGGERS.APP_STATE_CHANGED, {
        device: appExternalId(this.gladys, app.id),
        app_id: app.id,
        app_name: app.name,
        state: app.state,
      });
    }
    for (const appId of this.appStates.keys()) {
      if (!seen.has(appId)) {
        this.appStates.delete(appId);
      }
    }
  }

  async #fireUpdateEvent(snapshot) {
    const update = snapshot.update;
    if (!update?.available || !update.version) {
      return;
    }
    if (this.store.get(NOTIFIED_UPDATE_KEY) === update.version) {
      return;
    }
    await this.#publishSceneEvent(SCENE_TRIGGERS.UPDATE_AVAILABLE, {
      version: update.version,
      current_version: snapshot.version,
    });
    await this.store.set(NOTIFIED_UPDATE_KEY, update.version);
  }

  async #publishSceneEvent(key, data) {
    await this.#safely(`fire the ${key} trigger`, () => this.gladys.publishSceneEvent(key, data));
  }

  // --- Commands ---------------------------------------------------------------

  #requireClient() {
    if (!this.client) {
      throw new Error(NOT_CONFIGURED.en);
    }
    return this.client;
  }

  /** Entry of an app in the last snapshot, or `null`. */
  appOf(appId) {
    return this.snapshot?.apps.find((app) => app.id === appId) ?? null;
  }

  /**
   * Start, stop or restart an app, then read the Umbrel again so the new
   * state reaches Gladys. Resolves the app state after the command.
   */
  async runAppCommand(appId, command) {
    const procedure = APP_COMMAND_PROCEDURES[command];
    if (!procedure) {
      throw new Error(`Unknown app command: ${command}`);
    }
    const client = this.#requireClient();
    if (command !== APP_COMMANDS.RESTART) {
      this.expectedAppStates.set(appId, {
        state: command === APP_COMMANDS.START ? APP_STATES.RUNNING : APP_STATES.STOPPED,
        until: this.now() + EXPECTED_STATE_TTL_MS,
      });
    }
    try {
      await client.mutation(procedure, { appId }, { timeoutMs: APP_COMMAND_TIMEOUT_MS });
    } catch (err) {
      this.expectedAppStates.delete(appId);
      throw err;
    }
    logger.info(`App ${appId}: ${command} done`);
    await this.refresh({ force: true });
    const app = this.appOf(appId);
    return app ? (app.state ?? app.rawState) : 'unknown';
  }

  /** Restart or shut down the Umbrel. */
  async runPowerCommand(command) {
    const procedure =
      command === POWER_COMMANDS.RESTART
        ? PROCEDURES.RESTART
        : command === POWER_COMMANDS.SHUTDOWN
          ? PROCEDURES.SHUTDOWN
          : null;
    if (!procedure) {
      throw new Error(`Unknown power command: ${command}`);
    }
    const client = this.#requireClient();
    this.quietConnectionUntil = this.now() + POWER_COMMAND_QUIET_MS;
    await client.mutation(procedure);
    logger.info(`Umbrel ${command} requested`);
  }

  // --- Helpers ----------------------------------------------------------------

  // A failed publication to Gladys (disconnected, rate limited) must not stop
  // the read loop: it is logged, and the next read publishes again.
  async #safely(what, fn) {
    try {
      await fn();
    } catch (err) {
      logger.warn(`Could not ${what}: ${err.message}`);
    }
  }
}
