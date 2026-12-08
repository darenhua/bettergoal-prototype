// Regression for every failure FV05 found, from the minimal event lists it saved (evidence/FV05/failures/*.jsonl). A fixed defect must not
// recur: its trace passes every check. An OPEN finding is pinned instead: the test asserts the failure is still there, so deciding it (a coordinator
// change to the contract or the reducer) flips the test on purpose and the pin is then deleted with the ledger row.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Event } from "../../contract/index.js";
import { initialState, step } from "../../core/step.js";
import { checkSequence } from "./check.js";
import { KNOWN } from "./known.js";

const load = (id: string): Event[] => readFileSync(new URL(`../../evidence/FV05/failures/${id}.jsonl`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Event);

const FIXED: readonly [string, string][] = [
  ["D099", "the oracle emitted a second cancelActor for an actor already cancel-requested"],
  ["D100", "the oracle ignored a DAG's non-current target Spec at commit"],
  ["D101", "the oracle took ReasonClass and Diagnosis fields as free strings"],
  ["D102", "the oracle did not check a judgment's contract, qualification and findings as refs (rule 8)"],
  ["D103", "falsify cancelled the root orchestrator by assignment in the reducer and not in the oracle"],
  ["D105", "a submitFeedback answer filed under a sheet that does not judge its subject"],
  ["D106", "a reviewer's judgment of another node's artifact filed under the wrong sheet"],
];

describe("FV05 regressions: fixed defects", () => {
  for (const [id, what] of FIXED) {
    it(`${id}: ${what}`, () => {
      const events = load(id);
      expect(events.length).toBeGreaterThan(2);
      expect(checkSequence(events).failure).toBeUndefined();
    });
  }
});

describe("FV05 open findings, pinned", () => {
  it("D104 (open, contract): falsification outlives the revocation of its experiment's key, and I07.2 reads that as unauthorized", () => {
    const f = checkSequence(load("D104")).failure;
    expect(f?.signature).toBe("clause|I07|I07.2|revoke|I07.2");
    expect(KNOWN[f!.signature]?.defect).toBe("D104");
  });

  const PINNED: readonly [string, string, string][] = [
    ["D110", "clause|I05|I05.4|falsify|I05.4", "a qualification's cited evidence is invalidated by a later falsify, and I05.4 reads standing now"],
    ["D111-7326dd", "oracle|oracle|disagree|checkpoint|reject:snapshot_lineage / reject:malformed_payload", "the oracle does not type the optional checkpoint.snapshot"],
    ["D111-000ae8", "oracle|oracle|disagree|proposeSteering|accept / reject:malformed_payload", "the oracle does not type the optional proposeSteering.changes"],
    ["D112", "oracle|oracle|disagree|proposePlan|reject:prerequisite_cycle / reject:stale_dependency", "the oracle has no rule 9 before the cycle check (probable)"],
  ];
  for (const [id, sig, what] of PINNED) {
    it(`${id} (open): ${what}`, () => {
      expect(checkSequence(load(id)).failure?.signature).toBe(sig);
      expect(KNOWN[sig]?.status).toBe("open");
    });
  }

  it("D108 (open, contract): a reviewer's accept may name another agent's attempt, and nothing refuses it", () => {
    const events = load("D108");
    let s = initialState();
    for (const e of events) s = step(s, e).state;
    const bad = Object.values(s.judgments).filter((j) => {
      if (j.assessor.kind !== "agent" || j.attempt === undefined) return false;
      const a = s.agents[j.assessor.agent];
      return a?.reviews?.agent !== undefined && s.attempts[j.attempt]?.agent !== a.reviews.agent;
    });
    expect(bad).toHaveLength(1);
    expect(checkSequence(events).failure).toBeUndefined(); // no clause or oracle disagreement: it is a gap in the contract, not a divergence
  });
});
