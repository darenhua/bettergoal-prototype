// The S01 witness through the reducer: every event accepted as the fixture expects, no invariant violated at any
// step, the contract-legal blocked_on_human halt at ev:s01-017, and the same canonical hash on every replay.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { haltFrontier, haltReasonHolds } from "../contract/invariants.js";
import { reached } from "../contract/scenario.js";
import { eventsOf, fold, initialState, parseEvents, protectedHash, replay, serializeEvents, stateHash, step } from "../core/step.js";
import { reasonOf, run } from "./core-harness.js";
import { seedState } from "./fixtures/states.js";
import { seedEvent } from "./fixtures/world.js";
import { s01Witness } from "./fixtures/s01-witness.js";

const json = JSON.parse(readFileSync(new URL("./fixtures/s01-witness.json", import.meta.url), "utf8")) as Event[];

/** The fixture states no per-event expectation: its trace is a legal run, so every event is accepted. */
const EXPECTED = s01Witness.map((e) => [e.id, e.kind, "accepted"] as const);

describe("S01 witness replay", () => {
  const { final, trace } = run(json);

  it("every event is accepted or rejected exactly as the fixture expects, with no invariant violated at any step", () => {
    expect(trace.map((t) => [t.event.id, t.event.kind, reasonOf(t)])).toEqual(EXPECTED);
    for (const t of trace) expect(t.violations, t.event.id).toEqual([]);
  });

  it("ends in the contract-legal blocked_on_human halt", () => {
    expect(final.halt).toBe("blocked_on_human");
    expect(haltReasonHolds(final)).toBe(true);
    expect(reached(final, { kind: "blocked", reason: "blocked_on_human" })).toBe(true);
    expect(reached(final, { kind: "halted", reason: "blocked_on_human" })).toBe(true);
    expect(haltFrontier(final)).toEqual([]);
    expect(final.pendingEffects.map((x) => x.kind)).toEqual(["halted"]);
    expect(Object.values(final.agents).filter((a) => ["queued", "running", "waiting"].includes(a.status))).toEqual([]);
    expect(final.fuel).toEqual({ initial: 200, remaining: 182 });
  });

  it("nothing is accepted: no commit, no integration, only proposals", () => {
    expect(Object.values(final.standing).filter((s) => s.tier === "accepted")).toEqual([]);
    expect(Object.keys(final.integrations)).toEqual([]);
  });

  it("replaying twice gives the identical canonical hash, and the JSON twin gives the same one", () => {
    const a = stateHash(fold(s01Witness));
    const b = stateHash(fold(s01Witness));
    expect(a).toBe(b);
    expect(stateHash(fold(json))).toBe(a);
    expect(stateHash(final)).toBe(a);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("the log folds back to the same state, and the replay file round-trips", () => {
    expect(stateHash(fold(eventsOf(final)))).toBe(stateHash(final));
    const text = serializeEvents(s01Witness);
    expect(parseEvents(text)).toEqual(JSON.parse(JSON.stringify(s01Witness)));
    expect(replay(text)?.hash).toBe(stateHash(final));
    expect(replay(text.replace('"kind":"dispatch"', '"kind":"nonsense"'))).toBeUndefined();
  });

  it("the seed step reproduces the FV01 seed fixture, except the review item's due time (D045)", () => {
    const seeded = step(initialState(), seedEvent).state;
    for (const k of Object.keys(seedState) as (keyof typeof seedState)[]) {
      if (k === "reviewQueue") continue;
      expect(JSON.stringify(seeded[k]), k).toBe(JSON.stringify(seedState[k]));
    }
    const item = seeded.reviewQueue["rq:dag:root@1/cp:review"]!;
    expect(item).toEqual({ ...seedState.reviewQueue["rq:dag:root@1/cp:review"]!, due: 1000 });
  });

  it("hostile events woven into the run (duplicates, a forged seed, a role breach) leave the protected state as the clean run had it", () => {
    const hostile: Event[] = [];
    const clean = (n: number) => fold(s01Witness.slice(0, n));
    s01Witness.forEach((e, i) => {
      hostile.push(e);
      hostile.push(e); // a duplicate of the event just processed
      hostile.push({ id: `ev:forged-${i}`, at: 0, kind: "seed", actor: { kind: "root" }, payload: e.kind === "seed" ? e.payload : seedEvent.payload } as Event);
    });
    const out = run(hostile, { collect: true });
    for (const t of out.trace) expect(t.violations, t.event.id).toEqual([]);
    expect(protectedHash(out.final)).toBe(protectedHash(clean(s01Witness.length)));
    expect(out.final.halt).toBe("blocked_on_human");
  });
});
