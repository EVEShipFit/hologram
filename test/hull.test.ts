import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";

import { packHull } from "../pipeline/pack.ts";
import { unpackHull } from "../src/hull.ts";

test("a hull unpacks to what was packed", () => {
  const vertices = [
    { position: [0, 0, 0], normal: [0, 1, 0], uv: [0, 0] },
    { position: [100, 0, 0], normal: [0, 1, 0], uv: [1, 0] },
    { position: [0, 50, 0], normal: [0, 0, -1], uv: [-2, 0.5] },
    { position: [100, 50, 20], normal: [1, 0, 0], uv: [1, 1] },
  ];
  const parts = new Map([
    ["res:/a_n.dds", [[0, 1, 2]]],
    ["res:/b_n.dds", [[2, 1, 3]]],
    // Its only triangle has no area, so the part is left out.
    ["res:/c_n.dds", [[0, 0, 1]]],
  ]);
  const packed = packHull({ centre: [0, 0, 0], size: 50, vertices, parts });
  assert.deepEqual(packed.normalMaps, ["res:/a_n.dds", "res:/b_n.dds"]);

  const hull = unpackHull(new Uint8Array(gunzipSync(packed.bytes)).buffer);
  assert.deepEqual(hull.parts, [{ triangles: 1 }, { triangles: 1 }]);

  const unpacked = Array.from(hull.indices, (index) => Array.from(hull.vertexData.subarray(index * 8, index * 8 + 8)));
  const expected = [0, 1, 2, 2, 1, 3].map((i) => {
    const { position, normal, uv } = vertices[i]!;
    return [...position, ...normal, ...uv];
  });
  unpacked.forEach((corner, i) => {
    corner.forEach((value, j) => assert.ok(Math.abs(value - expected[i]![j]!) < 0.05, `corner ${i}, value ${j}`));
  });
});
