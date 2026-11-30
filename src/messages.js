// -----------------------------------------------------------------------------
// User-facing texts shown by the code (connection status, action results),
// in the four languages of the integration. Gladys picks the user's one.
// -----------------------------------------------------------------------------

import { UMBREL_ERRORS } from './umbrel-client.js';

export const NOT_CONFIGURED = {
  en: 'Enter the address and the password of your Umbrel.',
  fr: "Saisissez l'adresse et le mot de passe de votre Umbrel.",
  de: 'Geben Sie die Adresse und das Passwort Ihres Umbrel ein.',
  es: 'Introduzca la dirección y la contraseña de su Umbrel.',
};

const ERROR_MESSAGES = {
  [UMBREL_ERRORS.UNREACHABLE]: {
    en: 'Umbrel unreachable: check its address and that it is on.',
    fr: 'Umbrel injoignable : vérifiez son adresse et qu’il est allumé.',
    de: 'Umbrel nicht erreichbar: Prüfen Sie die Adresse und ob er eingeschaltet ist.',
    es: 'Umbrel inaccesible: compruebe su dirección y que esté encendido.',
  },
  [UMBREL_ERRORS.AUTH_FAILED]: {
    en: 'Password refused by the Umbrel.',
    fr: 'Mot de passe refusé par l’Umbrel.',
    de: 'Passwort vom Umbrel abgelehnt.',
    es: 'Contraseña rechazada por el Umbrel.',
  },
  [UMBREL_ERRORS.TOTP_REQUIRED]: {
    en: 'Two-factor authentication is on: turn it off in umbrelOS to connect Gladys.',
    fr: 'La double authentification est active : désactivez-la dans umbrelOS pour connecter Gladys.',
    de: 'Zwei-Faktor-Authentifizierung aktiv: Deaktivieren Sie sie in umbrelOS, um Gladys zu verbinden.',
    es: 'La autenticación en dos pasos está activa: desactívela en umbrelOS para conectar Gladys.',
  },
  [UMBREL_ERRORS.RATE_LIMITED]: {
    en: 'Too many login attempts: wait a few minutes, then test the connection.',
    fr: 'Trop de tentatives de connexion : attendez quelques minutes, puis testez la connexion.',
    de: 'Zu viele Anmeldeversuche: Warten Sie einige Minuten und testen Sie dann die Verbindung.',
    es: 'Demasiados intentos de inicio de sesión: espere unos minutos y pruebe la conexión.',
  },
  [UMBREL_ERRORS.FORBIDDEN]: {
    en: 'This account cannot manage the Umbrel: use the owner account.',
    fr: 'Ce compte ne peut pas gérer l’Umbrel : utilisez le compte propriétaire.',
    de: 'Dieses Konto kann den Umbrel nicht verwalten: Verwenden Sie das Eigentümerkonto.',
    es: 'Esta cuenta no puede gestionar el Umbrel: use la cuenta del propietario.',
  },
  [UMBREL_ERRORS.API_ERROR]: {
    en: 'Unexpected answer from the Umbrel: check the integration logs.',
    fr: 'Réponse inattendue de l’Umbrel : consultez les logs de l’intégration.',
    de: 'Unerwartete Antwort des Umbrel: Prüfen Sie die Logs der Integration.',
    es: 'Respuesta inesperada del Umbrel: consulte los registros de la integración.',
  },
};

/** Multi-language message explaining an error of the Umbrel client. */
export function errorMessageOf(err) {
  return ERROR_MESSAGES[err?.kind] ?? ERROR_MESSAGES[UMBREL_ERRORS.API_ERROR];
}

export function connectedMessage(snapshot) {
  const version = snapshot.versionName ?? `umbrelOS ${snapshot.version ?? '?'}`;
  const count = snapshot.apps.length;
  return {
    en: `Connected to ${version}: ${count} app(s) installed.`,
    fr: `Connecté à ${version} : ${count} app(s) installée(s).`,
    de: `Verbunden mit ${version}: ${count} App(s) installiert.`,
    es: `Conectado a ${version}: ${count} app(s) instalada(s).`,
  };
}

export const APP_COMMAND_SENT = {
  start: {
    en: 'App started.',
    fr: 'App démarrée.',
    de: 'App gestartet.',
    es: 'App iniciada.',
  },
  stop: {
    en: 'App stopped.',
    fr: 'App arrêtée.',
    de: 'App gestoppt.',
    es: 'App detenida.',
  },
  restart: {
    en: 'App restarted.',
    fr: 'App redémarrée.',
    de: 'App neu gestartet.',
    es: 'App reiniciada.',
  },
};

export const REFRESHED = {
  en: 'Umbrel refreshed.',
  fr: 'Umbrel actualisé.',
  de: 'Umbrel aktualisiert.',
  es: 'Umbrel actualizado.',
};
