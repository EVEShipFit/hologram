import assert from "node:assert/strict";
import { test } from "node:test";

import { unpackNormal } from "../pipeline/mesh.ts";

for (const [name, packed, x] of [
  ["plain", [191, 191, 64, 128], 1],
  ["mirrored", [191, 64, 64, 127], -1],
] as const) {
  test(`a packed tangent holds the normal where the texture is ${name}`, () => {
    const normal = unpackNormal(packed.map((value) => value / 255));
    assert.ok(Math.abs(normal[0]! - x) < 0.05, `x is ${normal[0]}`);
    assert.ok(Math.hypot(normal[1]!, normal[2]!) < 0.05);
  });
}
