# Umbrel

Monitor your [Umbrel](https://umbrel.com) home server from Gladys and start or stop its apps. Gladys talks to umbrelOS directly on your home network: no cloud, no extra account.

## What you get

- **An "Umbrel" device**: online/offline, CPU usage and temperature, memory and storage usage (in % and in GB), free storage, uptime, umbrelOS version, update available, number of running apps.
- **One device per installed app** (Nextcloud, Bitcoin Node, Jellyfin…): an on/off switch that starts and stops the app, plus the CPU and memory it uses.
- **Scene triggers, scene actions and a dashboard widget** (see below).

Requires umbrelOS 1.0 or later (Umbrel Home, Umbrel Pro, Raspberry Pi or any computer running umbrelOS).

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Umbrel** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **Umbrel address**: the IP address of your Umbrel, e.g. `192.168.1.20`. You find it in your router, or in the **Settings** of umbrelOS. A host name or a full URL (`http://192.168.1.20:80`) also works. **`umbrel.local` does not work**: this mDNS name cannot be resolved from the integration container. Give your Umbrel a fixed IP address in your router so it does not change.
- **umbrelOS password**: the password of the owner account, the one you type on the umbrelOS login page. It stays in Gladys and is only sent to your Umbrel.
- **Refresh interval**: how often the Umbrel is read, 60 seconds by default (30 seconds minimum).

Save, then click **Test the connection**: the message shows the umbrelOS version and the number of installed apps. Finally open the **Discovery** tab and add the devices you want.

**Two-factor authentication** must be turned off in the **Settings** of umbrelOS: a 2FA code changes every 30 seconds, Gladys cannot type it for you.

After a refused password, the integration stops trying (umbrelOS blocks the account after too many attempts): fix the password and save, or click **Test the connection**.

## Scenes and dashboards

### Triggers

- **Umbrel online or offline**: the Umbrel stopped answering on the network (after two failed reads in a row), or answers again. Filter: the status. Variable: `status` (`online` / `offline`).
- **Umbrel app started or stopped**: an app started or stopped outside Gladys (from umbrelOS, after a crash or an update). Filters: the app, the new state. Variables: `app_name`, `app_id`, `state` (`running` / `stopped`).
- **umbrelOS update available**: a new umbrelOS version is available. Fired once per version, checked every 6 hours. Variables: `version`, `current_version`.

To avoid scene loops, what Gladys itself asks for (starting an app with the switch or a scene, restarting the Umbrel) does not fire these triggers.

### Actions

- **Start / Stop / Restart an Umbrel app**: choose the app. Output: `state`, the state of the app afterwards.
- **Read the Umbrel now**: outputs `online`, `cpu_usage`, `cpu_temperature`, `memory_usage`, `storage_usage` (in %), `running_apps`, `update_available`, for the next actions of the scene (e.g. "if storage usage > 90 %, send me a message").
- **Restart the Umbrel** / **Shut down the Umbrel**: e.g. shut the Umbrel down cleanly when your UPS reports a power cut.

### Dashboard widget

The **Umbrel** widget shows CPU, memory and storage gauges, the CPU temperature, the installed apps with their state, the connection, the umbrelOS version, the update status and the uptime. Its **Refresh** button reads the Umbrel immediately.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-umbrel/issues).
