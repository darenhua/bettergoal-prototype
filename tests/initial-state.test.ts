// The oracle's unseeded state is written again from contract §8.6 and must hash to the reducer's `initialState()`.
import { describe, expect, it } from "vitest";
import { canonical } from "../core/canonical.js";
import { initialState } from "../core/step.js";
import { blankState } from "./oracle/compare.js";

describe("the unseeded state", () => {
  it("the oracle's blankState and the reducer's initialState are one canonical value (§8.6, D044, D071)", () => {
    expect(canonical(blankState())).toBe(canonical(initialState()));
  });
});
