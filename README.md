# Umbrel

Monitor your [Umbrel](https://umbrel.com) home server from Gladys and start or stop its apps, over your home network (no cloud).

_Surveillez votre serveur Umbrel et démarrez ou arrêtez ses apps depuis Gladys, en local._

- An "Umbrel" device: online, CPU usage and temperature, memory, storage, uptime, umbrelOS version, update available, running apps.
- One device per installed app, with an on/off switch.
- Scene triggers (online/offline, app started/stopped, update available), scene actions (start/stop/restart an app, read now, restart/shut down) and a dashboard widget.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-umbrel/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Umbrel** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-umbrel · Open in a codespace: https://codespaces.new/prohand/gladys-umbrel

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-umbrel:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
