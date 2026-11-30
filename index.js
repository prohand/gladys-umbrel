// -----------------------------------------------------------------------------
// Entry point of the Umbrel integration for Gladys.
//
// SDK wiring only: the handlers are registered BEFORE connect(), everything
// else lives in src/ (the umbrelOS client, the devices, the read loop, the
// scene actions and the dashboard widget). See src/app.js.
//
// Environment variables provided by the Gladys supervisor to the container
// (GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN, GLADYS_INTEGRATION_SELECTOR)
// are read by the SDK: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { registerHandlers } from './src/app.js';
import { createFileStore } from './src/store.js';

const gladys = new GladysIntegration();

// /data is the one writable volume of the container.
const { service } = registerHandlers(gladys, { store: createFileStore('/data/state.json') });

// The SDK disconnects cleanly and exits with code 0 on SIGTERM/SIGINT.
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  service.stop();
});

logger.info('Starting the Umbrel integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
