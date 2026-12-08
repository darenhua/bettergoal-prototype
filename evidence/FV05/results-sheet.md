# FV05 — Stateful property-based test the actual reducer: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R6/R7b, the scenarios only test paths we already thought of.
- **Claim to the judge:** Across at least 2,000 generated hostile sequences, no invariant breaks, and the generated runs reach deep, varied states rather than trivial ones.
- **Hard evidence:** A run manifest (seeds, counts, max length, elapsed time). Coverage histograms of node states, event kinds, nesting depth and accepted/rejected ratio. The oracle agreement count. Every failure with its shrunk trace, state diff, invariant ID and fix status.
- **Would refute the claim:** Coverage concentrated in shallow states, or most events rejected trivially. Any unresolved in-scope violation.
- **Story beat:** "Random adversaries couldn't break it, and they got deep."

## Evidence (filled in by the builder)

Frozen as the v1 baseline on 2026-12-08 at the coordinator's request, before the pivot to the v0.6 spec. **The run is reduced in triage, not in sequences**: the sequence budget was met (2,400 against a target of 2,000), but the work was stopped while 4 new failures and 2 older findings were still open. Nothing was disabled or weakened to get the numbers below, and no property was narrowed. The tree is green (typecheck, `npm test`, `npm run fv04:diff`) because the open failures are logged and listed in `tests/pbt/known.ts`, not because they are fixed: `npm run fv05:props` exits 1 while any of them can occur.

Commands: `npm run fv05:props` (full run, 8 worker processes, 155 s) and `npm run fv05:props -- --quick` (60 sequences, nothing written; also part of `verify:quick`). The property function is `tests/pbt/check.ts`; the generator is `tests/pbt/gen.ts` with `moves.ts` and `hostile.ts`; a fast fixed-seed slice runs inside `npm test` (`tests/pbt/props.test.ts`), and `tests/pbt/regress.test.ts` replays every saved failure.

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Run manifest: seeds, counts, max length, elapsed time | `evidence/FV05/manifest.md`, `seeds.json` | 2,400 sequences from fast-check seeds 5050 to 5057 (300 each), 2,392 passed every check, 8 failed (5 distinct failures); 107,019 events in the passing sequences; longest sequence 110 events (plans are at most 100 ops, plus the seed and any multi-event hostile exchange); 155 s wall clock | Yes for the count. Not a clean pass: see failures |
| Coverage histograms: node states, event kinds, nesting depth, accepted and rejected ratio | `evidence/FV05/coverage.md` | All 9 node statuses and all 8 coverage tags are reached. Accepted share: honest moves 93.2%, hostile injections 18.6%, overall 71.6%. All 28 event kinds occur. All 35 hostile classes of `sim/hostile.ts` and the 7 added ones generated events (0 classes with none) | Partly. Varied: yes. Deep: weak, see below |
| Oracle agreement count | `manifest.md` | 107,018 of 107,019 events agree on verdict, exact reason, fuel and the five projections (pending effects included) after every event; 1 abstained; 0 class-only, 0 disagree, 0 projection differences. Counts are over the passing sequences only: a sequence stops being compared at its first oracle disagreement | Yes for passing sequences |
| Every failure with shrunk trace, state diff, invariant ID, fix status | `failures.md`, `failures/*.jsonl`, `defects.md` D099 to D112 | Below | Not met: 6 findings open |

### Coverage: where the claim is weak

The claim says "deep, varied states rather than trivial ones". The generated runs are varied (every node status, every event kind, every hostile class) and mostly not trivial (93.2% of honest moves are accepted, and honest rejections are real preconditions). They are not deep in the nesting sense. Over the 2,392 passing sequences:

- Actor-tree depth: 0 in 18.1%, 1 in 74.6%, 2 in 6.6%, 3 or more in 0.8%. Nested delegation with an executor under a child orchestrator: 143 sequences (6.0%). A child DAG aggregate accepted: 4 (0.2%).
- Workspace integration: 274 sequences (11.5%); two integrations in one run: 12 (0.5%); a DAG aggregate accepted: 40 (1.7%).
- Falsification: 41 (1.7%); revocation: 279 (11.7%); replan: 935 (39.1%); reviewer judged: 512 (21.4%).
- Never generated: an observation attempt (a return under an old epoch accepted as evidence, A14). The hostile class `stale_epoch` builds the steer and the stale report, but its return variant did not occur.

A reviewer who reads "coverage concentrated in shallow states" as a refutation has a case for nesting depth and for the multi-integration and aggregate-accept paths. The generator biases early moves toward structure (`bias` in the plan) and was not tuned further.

### Failures found and their root causes

Details, shrunk traces and the state diff of each are in `evidence/defects.md` (D099 to D112) and `evidence/FV05/failures/`.

| ID | Found by | Root cause | Status |
|---|---|---|---|
| D099 | first honest runs | oracle: `cancelActor` emitted twice for an actor already cancel-requested | fixed (oracle) |
| D100 | honest runs | oracle: premises (a DAG's non-current target Spec) ignored at commit | fixed (oracle) |
| D101 | hostile `malformed_payload` | oracle: `ReasonClass` and `Diagnosis` fields typed as free strings | fixed (oracle) |
| D102 | hostile `wrong_scope` | oracle: a judgment's contract, qualification and finding refs not checked (rule 8) | fixed (oracle) |
| D103 | falsify run | contract text: "actors reading the subject" undefined; reducer and oracle read it differently | fixed (contract v3.5 text, oracle); reducer unchanged |
| D105, D106 | new clause I13.6 | **core**: `submitFeedback` answers and a reviewer's `submitReturn` judgments skipped the sheet rule of `recordJudgment` | fixed (core, oracle, contract v3.5) |
| D107 | writing clause I03.8 | core: the spawn contract-pin check had no guard id | fixed (guard `spawn-contract-pin`) |
| D104 | full run | **contract**: I07.2 reads an authority judgment's applicability against the current revoked set; falsification outlives the revocation of its experiment's key | **open**, not narrowed |
| D110 | full run | **contract**: I05.4 reads a qualification's cited evidence against current standing; a later falsify invalidates it | **open**, not narrowed (same decision as D104) |
| D111 | full run (2 signatures) | oracle: shape table has no optional members | **open** |
| D112 | full run | oracle: rule 9 not modelled before the cycle check (probable) | **open** |
| D108 | G1 r2 non-blocking 1 | contract: a reviewer's accept may name another agent's attempt; generated exhibit | **open**, not fixed |

Of the eight fixed defects, five were oracle or text defects (D099 to D103), so most of what FV05 found is the independent oracle being weaker than the written rules. Two were one real reducer gap (D105, D106: the sheet rule covered one of three channels that record a judgment) and one was a missing guard (D107). The two open contract findings (D104, D110) are the same pattern: a state clause states a fact about the grant or falsify step as a fact about the current state. Both are for the coordinator; each is a thesis finding (an acceptance, qualification or falsification outlives the evidence it rests on).

### Carry-forward rows closed

`evidence/gates/carry-forward.md` has the FV05 rows updated. New executable clauses, each with a violating example in `tests/fv01-invariants.test.ts` and a weakening in `scripts/weaken.mjs` (P01 to P12): I03.8, I06.T2, I08.T4, I11.8, I13.6, and three added conjuncts of I06.T1 for `integrate`. New guard: `spawn-contract-pin` (41 guards in all). `sheet-scope` now covers all three judgment channels. `node scripts/weaken.mjs --check`: all 167 patterns apply exactly once. `npm run weaken` was not run; P01 to P03 were killed in a scratch copy, and P04 to P12 were not exercised.

### What this does not establish

- The oracle shares the contract's author with the reducer's readings (G1 r2 non-blocking 3). The three oracle fixes of this round were written by the same agent that fixed the reducer, from the v3.5 text.
- The generated hostile events are labelled by class, not by expected outcome. Several classes are accepted by the written contract and bite later.
- D111 and D112 mean the strict oracle comparison stops at the first disagreement in a sequence, so a sequence that hit one of them was not compared beyond it.
- Nothing here says anything about real models. The mocks make every semantic choice.
- The v0.6 specs (`docs/updated-improved-specs/`) were read but not applied. This evidence is for the v3.4 and v3.5 contract and is the baseline their §6.1 says to preserve.

## Status

REDUCED, PARTIAL: 2,400 generated sequences met the budget, but 6 findings are open (D104, D108, D110 contract; D111, D112 oracle). Not a PASS: the claim "no invariant breaks" does not hold for I07.2 and I05.4 under the current text, and coverage of deep nesting is thin. Wrapped up on request as the frozen v1 baseline.
