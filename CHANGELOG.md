# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-11-30

### Added

- First version of the Umbrel integration, created from the Gladys JavaScript template.
- Local connection to umbrelOS (1.0 and later) with the owner password: no cloud.
- "Umbrel" device: online, CPU usage and temperature, memory and storage usage, free storage, uptime, umbrelOS version, update available, running apps.
- One device per installed app, with an on/off switch that starts and stops it, and its CPU and memory usage.
- Scene triggers: Umbrel online or offline, app started or stopped, umbrelOS update available.
- Scene actions: start, stop or restart an app, read the Umbrel now, restart or shut down the Umbrel.
- "Umbrel" dashboard widget: CPU, memory and storage gauges, temperature, apps, connection, version, update and uptime.
- "Test the connection" button in the configuration.
- Manifest texts and documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The demonstration devices, the Open-Meteo weather example and the demo scene trigger, action and widget of the template.

[Unreleased]: https://github.com/prohand/gladys-umbrel/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-umbrel/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-umbrel/releases/tag/v1.1.0
