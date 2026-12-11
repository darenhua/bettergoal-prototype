import test from "node:test";
import assert from "node:assert/strict";
import { addPunch, punchCount } from "../punch-model.mjs";

test("first request makes one punch", () => {
  assert.equal(punchCount(addPunch([], 1)), "1 punch");
});

test("second request adds its mark and preserves the first mark's coordinates", () => {
  const first = addPunch([], 1);
  const next = addPunch(first, 2);
  assert.deepEqual(next, [{ number: 1, x: 20, y: 24 }, { number: 2, x: 36, y: 24 }]);
  assert.equal(punchCount(next), "2 punches");
});
