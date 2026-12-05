# Hologram

[![CI](https://github.com/EVEShipFit/hologram/actions/workflows/testing.yml/badge.svg)](https://github.com/EVEShipFit/hologram/actions/workflows/testing.yml)

[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/S5V5BkvNf7)

EVE Online's ships in 3D, drawn as the hologram EVE shows while you simulate a fit.

Every published ship has its hull here, converted from the client's own files, together with a picture of it in the same look.

## Why?

EVE shows the ship you are fitting as a hologram behind the fitting wheel.
[EVEShip.fit](https://eveship.fit) wants to show the same, but the client's meshes and textures are not made for a browser: they are compressed in formats browsers cannot read, and are far larger than a website can send.

This repository fetches them from EVE's CDN, and converts them to small files a browser can draw.
A typical ship is under 100 KB.

## Prerequisite

- Node 24 or later
- unzip

## Usage

```bash
npm ci
node pipeline/main.ts download   # fetch the latest SDE into sde/, and the client's resource index into cache/
node pipeline/main.ts ships      # list the hull of every ship
```

Without `--build <number>`, commands use the newest SDE in `sde/`; `download` fetches the latest.
The client shares its build number with the SDE, so both are always of the same build.

## License

All EVE Online data belongs to CCP, and is subject to [their license agreement](https://developers.eveonline.com/license-agreement).
Everything EVEShip.fit-specific is MIT.
