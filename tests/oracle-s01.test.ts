// The oracle on the S01 witness (contract v3.1 §8.5): 17 accepted events and an honest blocked_on_human halt,
// and the dishonest variants the contract names are refused. Oracle area: no core/, no contract runtime.

import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { Oracle, foldLog } from "./oracle/compare.js";
import { haltFrontier } from "./oracle/frontier.js";

const events = s01Witness as unknown as readonly Event[];
const without = (...ids: string[]): Event[] => events.filter((e) => !ids.includes(e.id));
const lastPrediction = (es: readonly Event[]) => foldLog(es).predictions.at(-1)!;

describe("oracle on the S01 witness", () => {
  it("accepts all 17 events, including the halt, and models every kind the witness uses without abstaining on the halt", () => {
    const { predictions, oracle } = foldLog(events);
    expect(predictions).toHaveLength(17);
    predictions.forEach((p, i) => expect(p.verdict, `${events[i]!.id}`).toBe("accept"));
    expect(oracle.m.halt).toBe("blocked_on_human");
    expect(haltFrontier(oracle.m)).toEqual([]);
  });

  it("recomputes the five projections from the log alone", () => {
    const p = foldLog(events).oracle.project();
    expect(p.budget).toMatchObject({ initial: 100, reserve: 10, spent: 16, heldOpen: 0, charged: 16, conserved: true, spentIsCharged: true });
    expect(p.budget.free + p.budget.reserve + p.budget.heldOpen + p.budget.charged).toBe(100);
    expect(p.actorTree["ag:neon"]).toContain("closed");
    expect(p.actorTree["ag:claude-spike"]).toContain("parent=ag:neon");
    expect(p.ownership.slotHolders).toEqual([]);
    expect(p.ownership.reservationOwner["rs:spike"]).toBe("ag:claude-spike<-rs:neon");
    expect(p.workspace["ws:root"]).toBe("v1 head=ss:0");
    expect(p.authority).toEqual({});
    expect(p.control).toMatchObject({ clock: 31, fuel: 182, halt: "blocked_on_human", effects: ["halted|||||||blocked_on_human"] });
    expect(p.control.reviewItems["rq:dag:root@2/cp:spike"]).toBe("blocked@900/qn:interpretation");
  });

  it("refuses the v1 witness's dishonesty: an unanswered runVerifier leaves the verify row open", () => {
    const p = lastPrediction(without("ev:s01-012"));
    expect(p).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle", orEarlier: [] });
  });

  it("refuses a halt with no open question", () => {
    expect(lastPrediction(without("ev:s01-014"))).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle" });
  });

  it("refuses a question raised on the wrong review item: requestReview(cp:spike) stays pending", () => {
    const moved = events.map((e) => (e.id === "ev:s01-014" && e.kind === "raiseQuestion" ? ({ ...e, payload: { ...e.payload, review: "rq:dag:root@2/cp:review" } } as Event) : e));
    expect(lastPrediction(moved)).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle" });
  });

  it("refuses no_legal_action while a question is open, and root_accepted while the DAG is not accepted", () => {
    for (const reason of ["no_legal_action", "root_accepted"] as const) {
      const swapped = events.map((e) => (e.kind === "halt" ? ({ ...e, payload: { reason } } as Event) : e));
      expect(lastPrediction(swapped), reason).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle" });
    }
  });

  it("refuses a halt while an actor is still active, and after the run halted", () => {
    const early = [...events.slice(0, 9), { ...events[16]!, id: "ev:early-halt", at: 14 } as Event];
    expect(lastPrediction(early)).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle" });
    const after = [...events, { id: "ev:late", at: 40, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:neon" } } as Event];
    expect(lastPrediction(after)).toMatchObject({ verdict: "reject", reason: "halted", fuel: 0 });
  });

  it("charges fuel per kind (§7) and a duplicate charges once", () => {
    const o = new Oracle();
    for (const e of events.slice(0, 7)) o.feed(e);
    expect(o.project().control.fuel).toBe(200 - (1 + 1 + 1 + 1 + 1 + 1 + 2));
    const dup = o.predict(events[1]!);
    expect(dup).toMatchObject({ verdict: "duplicate", fuel: 1 });
  });
});
