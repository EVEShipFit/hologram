# Hologram

[![CI](https://github.com/EVEShipFit/hologram/actions/workflows/testing.yml/badge.svg)](https://github.com/EVEShipFit/hologram/actions/workflows/testing.yml)

[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/S5V5BkvNf7)

EVE Online's ships, structures, deployables and containers in 3D, drawn as the hologram EVE shows while you simulate a fit.

Every published ship, structure (Upwell citadels, engineering complexes, refineries, and the like), deployable (mobile depots, tractor units, and the like) and container has its hull here, converted from the client's own files, together with a picture of it in the same look.
These are the types the dogma engine takes as the hull of a fit.

## Why?

EVE shows the ship or structure you are fitting as a hologram behind the fitting wheel.
[EVEShip.fit](https://eveship.fit) wants to show the same, but the client's meshes and textures are not made for a browser: they are compressed in formats browsers cannot read, and are far larger than a website can send.

This repository fetches them from EVE's CDN, and converts them to small files a browser can draw.
A typical ship is under 100 KB, and most structures are under 200 KB.

## Prerequisite

- Node 24 or later
- unzip
- flatc, to change the schema

## Usage

```bash
npm ci
node pipeline/main.ts download   # fetch the latest SDE into sde/, and the client's resource index into cache/
node pipeline/main.ts types      # list the hull of every ship, structure, deployable and container
node pipeline/main.ts hulls      # read the mesh of every hull, and tell its size
node pipeline/main.ts build      # convert the hulls, take their screenshots, and write them with hologram.dat to dist/
node pipeline/main.ts compare old/  # tell whether dist/ differs from old/
```

`pipeline/` makes the files; `src/` is the npm package that reads and shows them.

```bash
npm run preview                  # look at the hulls of dist/ in a browser
```

Without `--build <number>`, commands use the newest SDE in `sde/`; `download` fetches the latest.
`--server singularity` takes the SDE of Singularity instead of Tranquility.
The client shares its build number with the SDE, so both are always of the same build.

The client's files are kept in `cache/`, under a name that changes with their content, so a next run only fetches what changed in EVE.
The first run fetches about 860 MB.

The screenshots are taken with the viewer in Chromium, drawn on the CPU by lavapipe of Mesa; install them with `npx playwright install chromium` and `apt install mesa-vulkan-drivers`, or skip the screenshots with `--no-screenshots`.

## Output

`build` writes to `dist/`:

- `hologram/`, the files. A file is named after a hash of its content, so it keeps its name while it does not change, and a mesh that several hulls share is there once.
  - `.hull`, a mesh, gzipped; `unpackHull` reads it.
  - `.webp`, a normal map of a part of a mesh, a face of the nebula behind the hulls, the grid below them, or a screenshot.
- `hologram.dat`, a flatbuffer, described in [specs/](specs/hologram.fbs), which tells which files every ship, structure, deployable and container uses.

## npm

```sh
npm install @eveshipfit/hologram
```

The package ships `dist/hologram.dat`, the `dist/hologram/` folder and a loader.
Serve the folder with your site, and load `hologram.dat` like the SDE.
With Vite and [vite-plugin-static-copy](https://github.com/sapphi-red/vite-plugin-static-copy):

```js
// vite.config.js
viteStaticCopy({
  targets: [
    { src: "node_modules/@eveshipfit/hologram/dist/hologram/*", dest: "hologram", rename: { stripBase: true } },
  ],
});
```

```ts
import hologramUrl from "@eveshipfit/hologram/dist/hologram.dat?url";
import { loadHologram } from "@eveshipfit/hologram";

const hologram = await loadHologram({ url: hologramUrl }, { baseUrl: `${import.meta.env.BASE_URL}hologram/` });

hologram.ship(587); // Rifter: { mesh, normalMaps, screenshot }
hologram.ship(35832); // Astrahus: structures are listed with the ships
hologram.backdrop(); // { nebula, grid }
```

To show a ship, structure, deployable or container, as EVE does while you simulate a fit:

```ts
import { showShip } from "@eveshipfit/hologram";

const controller = new AbortController();
await showShip(canvas, hologram, 587, { signal: controller.signal });
```

It draws on the canvas with WebGL 2, kept square and as wide as the canvas is shown. Drag over it to rotate it, and scroll or pinch to zoom.
Pass `controls` when another element lies over the canvas and should take the pointer instead.
`showShip` rejects when it cannot show, like when the browser has no WebGL 2; show something else then.
A screenshot is the hull as `showShip` shows it at rest, 1024 by 1024 pixels: show it while the hull loads, or instead of it, and pass `glide: false` to have the hull take its place without a jump.
Each call takes a canvas of its own: aborting the signal stops it, and frees its WebGL context. Show it again on a new canvas when the browser loses the WebGL context.

The look, the camera and the grid are measured on screenshots of EVE, so details might differ; the numbers that set them are in `src/shaders.ts`, `src/scene.ts`, `src/camera.ts` and `pipeline/backdrop.ts`.

As the files never change under the same name, they can be cached forever.

## Releasing

Run the Release workflow to build `main` against the latest SDE and client.
When `hologram.dat` differs from the latest release, a new release is made and published on npm, and eveship.fit is rebuilt.
With `singularity` as server, it is built against Singularity instead, and published on npm under the `singularity` tag only.

## Credits

The meshes and textures come from EVE. The readers of the client's files build on open source:

- [carbonengine/trinity](https://github.com/carbonengine/trinity) and [carbonengine/blue](https://github.com/carbonengine/blue) (MIT): `.black` files.
- [carbonenginejs/runtime](https://github.com/carbonenginejs/runtime) (MIT): the description of BitKnit2.
- [Arbos/nwn2mdk](https://github.com/Arbos/nwn2mdk) and [berenm/xoreos-tools](https://github.com/berenm/xoreos-tools) (Boost): Oodle1.
- [iOrange/bcdec](https://github.com/iOrange/bcdec) (MIT or Unlicense): BC6H.

## License

All EVE Online data belongs to CCP, and is subject to [their license agreement](https://developers.eveonline.com/license-agreement).
Everything EVEShip.fit-specific is MIT.
