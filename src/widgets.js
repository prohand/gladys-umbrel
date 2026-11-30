// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, SDK v0.14+, Gladys 5.1+).
//
// `umbrel_status` shows the essentials of the Umbrel on one card: CPU,
// memory and storage gauges, the CPU temperature, the installed apps with
// their state, the connection, the umbrelOS version and update, the uptime,
// and a button to read the Umbrel now.
//
// The values are computed from the last read (not bound to device features):
// the card works even when the user did not create the devices. The service
// nudges the widget after every read (see index.js), so the content TTL is
// only a safety net.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { NOT_CONFIGURED, REFRESHED, errorMessageOf } from './messages.js';
import { APP_STATES, percentOf, runningAppsOf } from './umbrel.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const UMBREL_STATUS_WIDGET = 'umbrel_status';

// Keys of the `button` actions the content declares.
export const UMBREL_STATUS_ACTIONS = { REFRESH: 'refresh' };

// A card-list shows 8 rows at most.
const MAX_APPS_SHOWN = 8;

const T = {
  cpu: { en: 'CPU', fr: 'Processeur', de: 'CPU', es: 'CPU' },
  memory: { en: 'Memory', fr: 'Mémoire', de: 'Speicher', es: 'Memoria' },
  storage: { en: 'Storage', fr: 'Stockage', de: 'Festplatte', es: 'Almacenamiento' },
  temperature: { en: 'Temperature', fr: 'Température', de: 'Temperatur', es: 'Temperatura' },
  connection: { en: 'Connection', fr: 'Connexion', de: 'Verbindung', es: 'Conexión' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  error: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
  waiting: { en: 'Waiting', fr: 'En attente', de: 'Wartend', es: 'En espera' },
  version: { en: 'umbrelOS', fr: 'umbrelOS', de: 'umbrelOS', es: 'umbrelOS' },
  update: { en: 'Update', fr: 'Mise à jour', de: 'Update', es: 'Actualización' },
  upToDate: { en: 'Up to date', fr: 'À jour', de: 'Aktuell', es: 'Al día' },
  apps: { en: 'Running apps', fr: 'Apps actives', de: 'Laufende Apps', es: 'Apps activas' },
  uptime: { en: 'Uptime', fr: 'Allumé depuis', de: 'Laufzeit', es: 'Tiempo activo' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  running: { en: 'Running', fr: 'Active', de: 'Läuft', es: 'Activa' },
  stopped: { en: 'Stopped', fr: 'Arrêtée', de: 'Gestoppt', es: 'Detenida' },
  busy: { en: 'Busy', fr: 'En cours', de: 'Beschäftigt', es: 'En curso' },
  noApps: {
    en: 'No app installed on this Umbrel.',
    fr: 'Aucune app installée sur cet Umbrel.',
    de: 'Keine App auf diesem Umbrel installiert.',
    es: 'Ninguna app instalada en este Umbrel.',
  },
};

const DAY_UNIT = { en: 'd', fr: 'j', de: 'T', es: 'd' };

/** `3d 4h` / `3j 4h`... from a number of seconds. */
function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return Object.fromEntries(
    Object.entries(DAY_UNIT).map(([lang, d]) => [
      lang,
      days > 0 ? `${days}${d} ${hours}h` : `${hours}h ${minutes}min`,
    ]),
  );
}

// Gauge color by load: what needs a look stands out.
function loadColor(percent) {
  if (percent >= 90) return WIDGET_COLORS.DANGER;
  if (percent >= 75) return WIDGET_COLORS.WARNING;
  return WIDGET_COLORS.SUCCESS;
}

function gauge(label, percent, icon) {
  return {
    type: 'gauge',
    label,
    icon,
    value: percent,
    min: 0,
    max: 100,
    unit: '%',
    color: loadColor(percent),
  };
}

function appBadge(app) {
  if (app.state === APP_STATES.RUNNING) {
    return { text: T.running, color: WIDGET_COLORS.SUCCESS };
  }
  if (app.state === APP_STATES.STOPPED) {
    return { text: T.stopped, color: WIDGET_COLORS.NEUTRAL };
  }
  return { text: T.busy, color: WIDGET_COLORS.INFO };
}

function connectionItem(service) {
  if (!service.client) {
    return { label: T.connection, icon: 'wifi-off', value: T.error, color: WIDGET_COLORS.DANGER };
  }
  if (service.online === true) {
    return { label: T.connection, icon: 'wifi', value: T.online, color: WIDGET_COLORS.SUCCESS };
  }
  if (service.online === false) {
    return { label: T.connection, icon: 'wifi-off', value: T.offline, color: WIDGET_COLORS.DANGER };
  }
  if (service.lastError) {
    return {
      label: T.connection,
      icon: 'alert-triangle',
      value: T.error,
      color: WIDGET_COLORS.DANGER,
    };
  }
  return { label: T.connection, icon: 'loader', value: T.waiting, color: WIDGET_COLORS.NEUTRAL };
}

/** The `umbrel_status` content, from the service state. */
export function buildStatusContent(service, { units = 'metric' } = {}) {
  const components = [];
  const snapshot = service.snapshot;

  // Why there is nothing to show, in a sentence.
  if (!service.client) {
    components.push({ type: 'text', variant: 'caption', text: NOT_CONFIGURED });
  } else if (service.lastError && !snapshot) {
    components.push({ type: 'text', variant: 'caption', text: errorMessageOf(service.lastError) });
  }

  if (snapshot) {
    const cpu = snapshot.cpuUsage === null ? null : Math.round(snapshot.cpuUsage);
    const memory = percentOf(snapshot.memory.used, snapshot.memory.size);
    const storage = percentOf(snapshot.disk.used, snapshot.disk.size);
    if (cpu !== null) components.push(gauge(T.cpu, Math.min(100, Math.max(0, cpu)), 'cpu'));
    if (memory !== null) components.push(gauge(T.memory, Math.round(memory), 'layers'));
    if (storage !== null) components.push(gauge(T.storage, Math.round(storage), 'hard-drive'));
    if (snapshot.cpuTemperature !== null) {
      const fahrenheit = units === 'us';
      const value = fahrenheit ? snapshot.cpuTemperature * 1.8 + 32 : snapshot.cpuTemperature;
      components.push({
        type: 'value',
        label: T.temperature,
        icon: 'thermometer',
        value: Math.round(value),
        unit: fahrenheit ? '°F' : '°C',
        color: WIDGET_COLORS.NEUTRAL,
      });
    }

    if (snapshot.apps.length > 0) {
      components.push({
        type: 'card-list',
        display: 'list',
        items: snapshot.apps.slice(0, MAX_APPS_SHOWN).map((app) => ({
          title: app.name,
          ...(app.version ? { subtitle: `v${app.version}`.slice(0, 60) } : {}),
          badge: appBadge(app),
        })),
      });
    } else {
      components.push({ type: 'text', variant: 'body', text: T.noApps });
    }
  }

  const items = [connectionItem(service)];
  if (snapshot) {
    if (snapshot.version) {
      items.push({
        label: T.version,
        icon: 'info',
        value: snapshot.version,
        color: WIDGET_COLORS.NEUTRAL,
      });
    }
    if (snapshot.update) {
      items.push(
        snapshot.update.available && snapshot.update.version
          ? {
              label: T.update,
              icon: 'download',
              value: snapshot.update.version,
              color: WIDGET_COLORS.WARNING,
            }
          : { label: T.update, icon: 'check', value: T.upToDate, color: WIDGET_COLORS.SUCCESS },
      );
    }
    items.push({
      label: T.apps,
      icon: 'grid',
      value: `${runningAppsOf(snapshot)} / ${snapshot.apps.length}`,
      color: WIDGET_COLORS.PRIMARY,
    });
    if (snapshot.uptime !== null && service.online) {
      items.push({
        label: T.uptime,
        icon: 'clock',
        value: formatUptime(snapshot.uptime),
        color: WIDGET_COLORS.NEUTRAL,
      });
    }
  }
  components.push({ type: 'status', items });

  if (service.client) {
    components.push({
      type: 'button',
      label: T.refresh,
      icon: 'refresh-cw',
      style: 'secondary',
      action: { key: UMBREL_STATUS_ACTIONS.REFRESH },
    });
  }

  return {
    // The service nudges the widget after every read: the TTL only covers a
    // lost nudge.
    ttl_seconds: 300,
    components,
  };
}

export function createWidgets(service) {
  return {
    [UMBREL_STATUS_WIDGET]: {
      async get(gladys, { units }) {
        logger.debug(`onWidgetGet <- ${UMBREL_STATUS_WIDGET}`);
        return buildStatusContent(service, { units });
      },

      // Resolve an optional toast; the core then re-pulls the content.
      async action(gladys, { actionKey }) {
        logger.info(`onWidgetAction <- ${UMBREL_STATUS_WIDGET}.${actionKey}`);
        if (actionKey === UMBREL_STATUS_ACTIONS.REFRESH) {
          const snapshot = await service.refresh({ force: true });
          return snapshot ? REFRESHED : errorMessageOf(service.lastError);
        }
        // Throwing acks the action as failed: the message reaches the user.
        throw new Error(`Unknown widget action: ${actionKey}`);
      },
    },
  };
}

// Keys of the widgets this module serves (manifest consistency test).
export const WIDGET_KEYS = [UMBREL_STATUS_WIDGET];

/**
 * Freshness nudge: ask the core to re-pull every widget now. Fire-and-forget,
 * rate-limited core-side to 1 per 10 s per widget.
 */
export function refreshWidgets(gladys) {
  for (const key of WIDGET_KEYS) {
    gladys.requestWidgetRefresh(key);
  }
}
