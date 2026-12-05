// Runs against a real build in dist/; it is skipped without one.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { loadHologram, unpackHull, type Hologram } from "../src/index.ts";

const RIFTER = 587;
const ASTRAHUS = 35832;
const DAMAGE_CONTROL_II = 2048;

const dat = new URL("../dist/hologram.dat", import.meta.url);
const skip = existsSync(dat) ? false : "no build in dist/";
let hologram: Hologram;

before(async () => {
  if (skip) return;
  hologram = await loadHologram(
    { bytes: readFileSync(dat) },
    { baseUrl: new URL("../dist/hologram", import.meta.url) },
  );
});

function assertExists(src: string) {
  assert.ok(existsSync(fileURLToPath(src)), `${src} does not exist`);
}

test("a ship has a mesh, with a normal map for each part", { skip }, () => {
  const ship = hologram.ship(RIFTER);
  assert.ok(ship !== undefined);
  assert.match(ship.mesh, /\/[0-9a-f]{16}\.hull$/);
  assertExists(ship.mesh);
  ship.normalMaps.forEach(assertExists);

  if (ship.screenshot !== undefined) assertExists(ship.screenshot);

  const hull = unpackHull(new Uint8Array(gunzipSync(readFileSync(fileURLToPath(ship.mesh)))).buffer);
  assert.equal(hull.parts.length, ship.normalMaps.length);
});

test("a structure has a mesh, with a normal map for each part", { skip }, () => {
  const structure = hologram.ship(ASTRAHUS);
  assert.ok(structure !== undefined);
  assertExists(structure.mesh);
  structure.normalMaps.forEach(assertExists);

  const hull = unpackHull(new Uint8Array(gunzipSync(readFileSync(fileURLToPath(structure.mesh)))).buffer);
  assert.equal(hull.parts.length, structure.normalMaps.length);
});

test("every ship and structure is listed, in order", { skip }, () => {
  const typeIds = hologram.typeIds();
  assert.ok(typeIds.includes(RIFTER));
  assert.ok(typeIds.includes(ASTRAHUS));
  assert.deepEqual(
    typeIds,
    typeIds.toSorted((a, b) => a - b),
  );
});

test("a type that is no ship or structure has no files", { skip }, () => {
  assert.equal(hologram.ship(DAMAGE_CONTROL_II), undefined);
});

test("the backdrop has six faces and a grid", { skip }, () => {
  const { nebula, grid } = hologram.backdrop();
  assert.equal(nebula.length, 6);
  nebula.forEach(assertExists);
  assertExists(grid);
});
