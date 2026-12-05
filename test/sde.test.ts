import assert from "node:assert/strict";
import { test } from "node:test";

import { shipHulls } from "../pipeline/sde.ts";

const RIFTER = 587;

test("shipHulls lists published ships with a hull", () => {
  const hulls = shipHulls({
    types: new Map([
      [RIFTER, { groupID: 25, graphicID: 46, published: true }],
      [1, { groupID: 25, graphicID: 46, published: false }],
      [2, { groupID: 25, graphicID: 47, published: true }],
      [3, { groupID: 25, published: true }],
      [4, { groupID: 18, graphicID: 46, published: true }],
    ]),
    groups: new Map([
      [25, { categoryID: 6 }],
      [18, { categoryID: 4 }],
    ]),
    graphics: new Map([
      [46, { sofHullName: "mf4_t1" }],
      [47, {}],
    ]),
  });
  assert.deepEqual([...hulls], [[RIFTER, "mf4_t1"]]);
});
