// -----------------------------------------------------------------------------
// SDK handlers of the integration, registered on a Gladys client.
//
// Kept apart from index.js so the tests run them against the SDK's fake
// Gladys (`createFakeGladys()`), with a fake Umbrel behind `fetch`.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { appIdOf } from './devices/index.js';
import { APP_FEATURES, appIds } from './devices/app.js';
import { connectedMessage, errorMessageOf, NOT_CONFIGURED } from './messages.js';
import { SCENE_ACTIONS } from './scenes.js';
import { APP_COMMANDS, UmbrelService } from './service.js';
import { createWidgets, refreshWidgets } from './widgets.js';

const logger = createLogger({ name: 'app' });

// Gladys awaits a command ack for a few seconds, while starting an app can
// take much longer: past this delay the command is acked as accepted, and the
// switch follows the real state once the Umbrel reports it.
export const SET_VALUE_ACK_MS = 4000;

const TIMED_OUT = Symbol('timed out');

async function settleWithin(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, TIMED_OUT);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Register every handler on `gladys`. Resolves the service (read loop) and
 * the widgets, for index.js and the tests.
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {object} [options] `fetch` and `store`, see UmbrelService
 */
export function registerHandlers(gladys, { fetch, store } = {}) {
  const service = new UmbrelService(gladys, {
    fetch,
    store,
    onUpdate: () => refreshWidgets(gladys),
  });
  const widgets = createWidgets(service);

  // --- Discovery: read the Umbrel now and publish its apps ------------------
  gladys.onScanRequest(async () => {
    logger.info('onScanRequest -> reading the Umbrel');
    await service.refresh({ force: true });
    await service.publishDevices();
  });

  // --- Command: the user switches an app on or off --------------------------
  gladys.onSetValue(async (device, feature, value) => {
    const appId = appIdOf(gladys, device.external_id, service.snapshot, [
      device,
      ...(gladys.devices ?? []),
    ]);
    if (!appId || feature.external_id !== appIds(gladys, appId).feature(APP_FEATURES.RUNNING)) {
      // Throw: the SDK acks the command as failed.
      throw new Error(`No command for ${feature.external_id}`);
    }
    const command = Number(value) === 1 ? APP_COMMANDS.START : APP_COMMANDS.STOP;
    logger.info(`onSetValue <- ${appId}: ${command}`);
    const run = service.runAppCommand(appId, command);
    // A late failure is only logged: the command was already acked, and the
    // next read puts the switch back where the app really is.
    run.catch((err) => logger.error(`App ${appId}: ${command} failed: ${err.message}`));
    await settleWithin(run, SET_VALUE_ACK_MS);
  });

  // A device just created: its states and its badge are sent now rather than
  // at the next read (Gladys dropped those sent before it existed).
  gladys.onDeviceCreated(async () => {
    await service.refresh();
  });

  // --- Manifest action: "Test the connection" button ------------------------
  gladys.onAction('test_connection', async () => {
    logger.info('Action test_connection');
    if (!service.client) {
      return NOT_CONFIGURED;
    }
    const snapshot = await service.refresh({ force: true });
    if (!snapshot) {
      return errorMessageOf(service.lastError);
    }
    return connectedMessage(snapshot);
  });

  // --- Scene actions ------------------------------------------------------
  for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, service }));
  }

  // --- Dashboard widgets --------------------------------------------------
  for (const [widgetKey, widget] of Object.entries(widgets)) {
    gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, request));
    gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings }),
    );
  }

  // --- Configuration updated by the user ------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('onConfigUpdated -> new configuration received');
    service.configure(newConfig);
    service.reschedule();
    await service.refresh({ force: true });
    await service.publishDevices();
  });

  // --- Connection lifecycle -------------------------------------------------
  gladys.on('connected', async () => {
    try {
      // What was sent before a disconnection may be lost: send it again.
      service.resetPublications();
      service.configure(await gladys.getConfig());
      await service.refresh();
      await service.publishDevices();
      service.start();
      refreshWidgets(gladys);
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
      await gladys
        .setConnectionStatus(false, {
          en: 'Initialization failed, check the integration logs.',
          fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
          de: 'Initialisierung fehlgeschlagen, prüfen Sie die Logs der Integration.',
          es: 'La inicialización falló, consulte los registros de la integración.',
        })
        .catch(() => {});
    }
  });

  gladys.on('disconnected', () => {
    service.stop();
  });

  return { service, widgets };
}
