import { describe, expect, it } from "vitest";
import { MODULES, loadScenarios } from "./scenarios/index.js";

describe("scenario registry", () => {
  it("every world S01-S09 exists, with unique id and variant", async () => {
    const { defs, missing } = await loadScenarios();
    expect(missing).toEqual([]);
    expect(new Set(defs.map((d) => `${d.id}${d.variant ?? ""}`)).size).toBe(defs.length);
    expect(new Set(defs.map((d) => d.id))).toEqual(new Set(MODULES.map((m) => m.toUpperCase())));
  });
  it("feasible, blocked and impossible worlds are all present and end differently", async () => {
    const { defs } = await loadScenarios();
    expect(defs.some((d) => d.feasible && d.designated.kind === "accepted")).toBe(true);
    expect(defs.some((d) => d.designated.kind === "blocked")).toBe(true);
    expect(defs.some((d) => !d.feasible)).toBe(true);
  });
});
