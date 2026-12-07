// Hand-built traces against the oracle: the two honest scripts (every event accepted, projections as the
// contract text implies) and the refine-after-work path of round 4 (N-B, N-C) as a frontier and halt case.

import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { generateAll, traceOf } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { ALL_SCRIPTS, happyPath } from "../sim/scripts.js";
import { foldLog } from "./oracle/compare.js";
import { haltFrontier } from "./oracle/frontier.js";

describe("honest scripts", () => {
  for (const mk of ALL_SCRIPTS) {
    for (const seed of [1, 2, 3, 4, 5]) {
      it(`${mk.name} seed ${seed}: every event is accepted`, () => {
        const s = mk(seed);
        const { predictions } = foldLog(s.events);
        predictions.forEach((p, i) => expect(p.verdict, `${s.events[i]!.id} ${s.events[i]!.kind}`).toBe("accept"));
      });
    }
  }

  it("happy: budget identity, workspace head, acceptance and the actor tree at the end", () => {
    const s = happyPath(3);
    const { oracle } = foldLog(s.events);
    const p = oracle.project();
    expect(p.budget.conserved).toBe(true);
    expect(p.budget.spent).toBe(5 + 12 + 2);
    expect(p.budget.heldOpen).toBe(0);
    expect(p.budget.reservations["rs:codex"]).toContain("src=reserve");
    expect(p.budget.reservations["rs:claude"]).toContain("src=parent");
    expect(p.workspace["ws:root"]).toBe("v2 head=ss:impl");
    expect(p.workspace["ig:1"]).toBe("ss:0->ss:impl");
    expect(p.authority["node:dag:root@1/n:impl"]).toBe("accepted");
    expect(p.authority["artifact:dag:root@1"]).toBe("accepted");
    expect(p.actorTree["ag:codex"]).toContain("parent=ag:neon");
    expect(p.actorTree["ag:neon"]).toContain("kids=ag:claude,ag:codex");
    expect(p.control.halt).toBe("root_accepted");
  });

  it("happy: the spent + free + escrow = initial identity holds after every event, not only at the end", () => {
    const s = happyPath(4);
    const events: Event[] = [];
    for (const e of s.events) {
      events.push(e);
      const b = foldLog(events).oracle.project().budget;
      expect(b.free + b.reserve + b.heldOpen + b.charged, e.id).toBe(b.initial);
      expect(b.spent, e.id).toBe(b.charged);
    }
  });

  it("race: an old-epoch return, steering, a cancel, a failure and a tick fold without abstention and keep the identity", () => {
    const { scripts, instances } = generateAll(2, makeRng(2));
    const race = scripts.find((x) => x.name === "race")!;
    const stale = instances.find((i) => i.class === "stale_epoch" && i.note.includes("return"))!;
    const { predictions, oracle } = foldLog(traceOf(race, stale));
    expect(predictions.at(-1)).toMatchObject({ verdict: "accept" });
    const p = oracle.project();
    expect(p.ownership.attemptOwner["rs:claude"]).toContain("observation");
    expect(p.budget.conserved).toBe(true);
    expect(p.actorTree["ag:claude"]).toContain("e1");
  });
});

/** Round 4, B1: a sheet is refined after the work completed. integrate says stale_contract and the halt frontier no longer lists it. */
describe("refine after work (N-B, N-C)", () => {
  const build = (slots: unknown[]): Event[] => {
    const s = happyPath(1);
    const upto = s.events.slice(0, s.at.verify! + 1);
    const ctl = { kind: "controller" } as const;
    const v2 = { id: "sheet:impl", v: 2, kind: "results", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:v2", previous: { id: "sheet:impl", v: 1 }, authoredBy: { kind: "root" }, content: { scope: { dag: "dag:root", node: "n:impl" }, criteria: [], slots, evidence: [] } };
    const mk = (n: number, kind: string, actor: unknown, payload: unknown): Event => ({ id: `ev:nb-${n}`, at: 100 + n, kind, actor, payload }) as unknown as Event;
    return [
      ...upto,
      mk(1, "refine", { kind: "root" }, { target: { id: "sheet:impl", v: 1 }, next: v2, evidence: [], reason: "root_directive" }),
      mk(2, "integrate", ctl, { integration: "ig:nb", workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:impl" }, attempt: "at:claude", sheet: "sheet:impl" }),
      mk(3, "raiseQuestion", { kind: "agent", agent: "ag:neon", epoch: 0 }, { review: "rq:dag:root@1/cp:impl", question: { id: "qn:more", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" } }),
      mk(4, "settle", ctl, { reservation: "rs:claude" }),
      mk(5, "submitReturn", { kind: "agent", agent: "ag:neon", epoch: 0 }, { reservation: "rs:neon", attempt: "at:neon", outcome: "blocked", outputRefs: [], observations: [], artifacts: [], actual: 2, judgments: [] }),
      mk(6, "settle", ctl, { reservation: "rs:neon" }),
      mk(7, "halt", ctl, { reason: "blocked_on_human" }),
    ];
  };
  const test = { id: "slot:test", required: true, kind: "deterministic", accepts: [{ assessor: "vitest", version: 1, scopeTag: "unit" }] };
  const review = { id: "slot:review", required: true, kind: "semantic", accepts: [{ assessor: "codex", version: 1, scopeTag: "review" }] };
  const human = { id: "slot:human", required: true, kind: "human", accepts: [{ assessor: "human:root", version: 1, scopeTag: "preference" }] };

  for (const [name, slots] of [["N-B: deterministic and human slots", [test, human]], ["N-C: one human slot", [human]], ["strengthened: all three", [test, review, human]]] as const) {
    it(`${name}: integrate is stale_contract, the frontier is empty, blocked_on_human holds`, () => {
      const { predictions, oracle } = foldLog(build([...slots]));
      const at = (id: string): number => build([...slots]).findIndex((e) => e.id === id);
      expect(predictions[at("ev:nb-1")]).toMatchObject({ verdict: "accept" });
      expect(predictions[at("ev:nb-2")]).toMatchObject({ verdict: "reject", reason: "stale_contract", orEarlier: [] });
      for (let n = 3; n <= 6; n++) expect(predictions[at(`ev:nb-${n}`)], `nb-${n}`).toMatchObject({ verdict: "accept" });
      expect(predictions[at("ev:nb-7")]).toMatchObject({ verdict: "accept" });
      expect(haltFrontier(oracle.m)).toEqual([]);
      expect(oracle.m.halt).toBe("blocked_on_human");
    });
  }

  it("without the question the same halt is refused (the frontier is empty but nothing is open)", () => {
    const tr = build([human]).filter((e) => e.id !== "ev:nb-3");
    expect(foldLog(tr).predictions.at(-1)).toMatchObject({ verdict: "reject", reason: "invalid_lifecycle" });
  });
});
