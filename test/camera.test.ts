import assert from "node:assert/strict";
import { test } from "node:test";

import { Camera } from "../src/camera.ts";

const distance = (camera: Camera) => Math.hypot(...camera.eye.position);

test("the camera glides to where it should be and comes to rest", () => {
  const camera = new Camera(1);
  const start = distance(camera);
  assert.equal(camera.move(16), true);
  assert.ok(distance(camera) < start);
  assert.equal(camera.move(10_000), false);
});

test("the camera stays outside the ship, and does not turn over the top", () => {
  const camera = new Camera(1);
  camera.zoom(0.001);
  camera.rotate(0, 100);
  camera.move(10_000);
  assert.ok(distance(camera) > 1);

  const long = new Camera(3);
  long.zoom(0.001);
  long.move(10_000);
  assert.ok(distance(long) > 3);
  assert.ok(camera.eye.view[4]! > 0);
});

test("the camera rests farther from a hull that reaches farther", () => {
  const short = new Camera(1, false);
  const long = new Camera(2, false);
  assert.ok(Math.abs(distance(long) - 2 * distance(short)) < 1e-9);

  // And zooms out as much farther.
  for (const camera of [short, long]) {
    camera.zoom(1000);
    camera.move(10_000);
  }
  assert.ok(Math.abs(distance(long) - 2 * distance(short)) < 1e-9);
});
