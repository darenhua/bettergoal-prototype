// FV01: the minimal S01 witness is type-valid against Event and the contract tables are total.
// The trace is not replayed here: there is no reducer until FV02.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EventKind } from "../contract/index.js";
import { ADAPTER_COMMANDS, AGENT_ROLES, AUTHORS, EVENT_FAMILIES, FUEL_COST } from "../contract/events.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { step, makeStep, deriveFrontier, isLegal, select, projectResults } from "../core/step.js";
import { seedState } from "./fixtures/states.js";
import { seedEvent } from "./fixtures/world.js";

const json = JSON.parse(readFileSync(new URL("./fixtures/s01-witness.json", import.meta.url), "utf8")) as unknown;

describe("S01 witness", () => {
  it("the JSON fixture deep-equals its type-checked TypeScript twin (npm run fixtures:witness regenerates it)", () => {
    expect(json).toEqual(JSON.parse(JSON.stringify(s01Witness)));
  });
  it("is a bootstrap trace: seed first, no acceptance, a human question, an honest halt", () => {
    const kinds = s01Witness.map((e) => e.kind);
    expect(kinds[0]).toBe("seed");
    expect(kinds).not.toContain("commit");
    expect(kinds).not.toContain("integrate");
    expect(kinds).not.toContain("qualify");
    expect(kinds).toContain("raiseQuestion");
    expect(s01Witness.at(-1)).toMatchObject({ kind: "halt", payload: { reason: "blocked_on_human" } });
    expect(new Set(s01Witness.map((e) => e.id)).size).toBe(s01Witness.length);
  });
});

describe("contract tables", () => {
  const kinds = Object.keys(FUEL_COST) as EventKind[];
  it("every event kind belongs to a sub-spec §5 family", () => {
    const covered = new Set<string>(Object.values(EVENT_FAMILIES).flat());
    for (const k of kinds) expect(covered, k).toContain(k);
  });
  it("the six parent adapter commands are agent-authored event kinds", () => {
    for (const c of ADAPTER_COMMANDS) {
      expect(AUTHORS[c]).toEqual(["agent"]);
      expect(AGENT_ROLES[c]?.length).toBeGreaterThan(0);
    }
    expect(AGENT_ROLES.requestSpawn).toEqual(["orchestrator"]);
    expect(AGENT_ROLES.proposeSteering).toEqual(["orchestrator"]);
  });
  it("every event costs at least one unit of fuel", () => {
    for (const k of kinds) expect(FUEL_COST[k]).toBeGreaterThanOrEqual(1);
  });
});

describe("core stub", () => {
  it("importing core is safe; every entry point throws not implemented", () => {
    expect(typeof makeStep(new Set(["fuel"]))).toBe("function");
    expect(() => step(seedState, seedEvent)).toThrow(/not implemented/);
    expect(() => deriveFrontier(seedState)).toThrow(/not implemented/);
    expect(() => select(seedState, { by: "ev:x", scores: {} })).toThrow(/not implemented/);
    expect(() => projectResults(seedState, { kind: "sheet", sheet: "sheet:root" })).toThrow(/not implemented/);
    expect(() => isLegal(seedState, { id: "cand:x", op: "plan", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, motivating: { id: "p:root", v: 1 }, requires: { slots: [], tier: "proposed" }, costBound: 1, deps: [], reviewDue: false, unblocks: 0 })).toThrow(/not implemented/);
  });
});
