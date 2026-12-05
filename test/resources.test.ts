import assert from "node:assert/strict";
import { test } from "node:test";

import { parseIndex } from "../pipeline/resources.ts";

test("parseIndex lowercases resource paths", () => {
  const index = parseIndex(
    "res:/UI/Texture/Icons/bpo.png,3e/3e9a564a6a3edb96_45518159d7ae1ce0cb4e80242e22b44b,45518159d7ae1ce0cb4e80242e22b44b,12109,12015\n\n" +
      "res:/intromovie.txt,a9/a9d1721dd5cc6d54_e6bbb2df307e5a9527159a4c971034b5,e6bbb2df307e5a9527159a4c971034b5,9719,3312\n",
  );
  assert.equal(index.size, 2);
  assert.deepEqual(index.get("res:/ui/texture/icons/bpo.png"), {
    path: "3e/3e9a564a6a3edb96_45518159d7ae1ce0cb4e80242e22b44b",
    md5: "45518159d7ae1ce0cb4e80242e22b44b",
  });
});

test("parseIndex refuses a malformed line", () => {
  assert.throws(() => parseIndex("res:/a.png,only-a-path\n"));
});
