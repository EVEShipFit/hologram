import assert from "node:assert/strict";
import { test } from "node:test";

import { typeHulls, type Tables } from "../pipeline/sde.ts";

const RIFTER = 587;
const ASTRAHUS = 35832;
const MOBILE_DEPOT = 33474;
const SMALL_SECURE_CONTAINER = 3467;

const tables: Tables = {
  types: new Map([
    [RIFTER, { groupID: 25, graphicID: 46, published: true }],
    [ASTRAHUS, { groupID: 1657, graphicID: 48, published: true }],
    [1, { groupID: 25, graphicID: 46, published: false }],
    [2, { groupID: 25, graphicID: 47, published: true }],
    [3, { groupID: 25, published: true }],
    [4, { groupID: 18, graphicID: 46, published: true }],
    [5, { groupID: 1657, graphicID: 48, published: false }],
    [MOBILE_DEPOT, { groupID: 1246, graphicID: 49, published: true }],
    [SMALL_SECURE_CONTAINER, { groupID: 340, graphicID: 50, published: true }],
    [6, { groupID: 1, graphicID: 50, published: true }],
  ]),
  groups: new Map([
    [25, { categoryID: 6 }],
    [1657, { categoryID: 65 }],
    [18, { categoryID: 4 }],
    [1246, { categoryID: 22 }],
    [340, { categoryID: 2 }],
    [1, { categoryID: 2 }],
  ]),
  graphics: new Map([
    [46, { sofHullName: "mf4_t1" }],
    [47, {}],
    [48, { sofHullName: "cm1_t1" }],
    [49, { sofHullName: "gsu01" }],
    [50, { sofHullName: "securecs" }],
  ]),
};

test("typeHulls lists published ships, structures, deployables and containers with a hull", () => {
  assert.deepEqual(
    [...typeHulls(tables)],
    [
      [RIFTER, "mf4_t1"],
      [ASTRAHUS, "cm1_t1"],
      [MOBILE_DEPOT, "gsu01"],
      [SMALL_SECURE_CONTAINER, "securecs"],
    ],
  );
});
