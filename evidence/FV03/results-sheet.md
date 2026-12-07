# FV03 — Build mocked intelligence and independent oracle: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R7a, the mocks are too cooperative or the oracle mirrors the core, so tests pass vacuously.
- **Claim to the judge:** The simulator produces every hostile class in sub-spec §6, and the oracle shares no code with the core.
- **Hard evidence:** A hostile-class catalogue with a histogram of generated instances per class. An import graph showing the oracle never imports from `core/`. A sanity mutant: a deliberately wrong reducer that the oracle disagrees with on fixtures. One mock protocol serving all three roles.
- **Would refute the claim:** A hostile class with zero generated instances. Any shared helper between the oracle and the core.
- **Story beat:** "Our adversary is real and our referee is independent."

## Evidence (filled in by the builder)

Reproduce everything below with `npx tsx scripts/fv03-evidence.ts 100` (histogram and import graph), `npx vitest run tests/oracle-*.test.ts tests/sim-*.test.ts` (tests) and `npx tsx scripts/fv03-differential.ts` (informational run against `core/`). The `package.json` lines to add are in the reply to the coordinator.

**1. Hostile-class catalogue and histogram.** `evidence/FV03/hostile-histogram.md`, written by `scripts/fv03-evidence.ts` from `sim/hostile.ts` through `sim/catalogue.ts`. The test `tests/sim-hostile.test.ts` calls the same `buildCatalogue`, so the document and the assertion cannot drift.
- 35 classes: the 8 of sub-spec §6 (late, duplicate, contradictory, invalid role, wrong scope, misclassified failure, fabricated evidence, unqualified confidence), the coordinator's 7 (stale epoch, double settle, unknown ID, malformed payload, overspend, self-delegation, reviewer write), the 9 carry-forward rows (commit of a writer, re-commit, DAG commit without independent evidence, reviewer impersonation, falsify citing uncertainty, seed with a key under two assessor classes, free verifier and human IDs, spawn contract mismatch, refine after work) and 11 structural classes.
- Over 100 seeds: 8,308 instances, 0 zero classes (the smallest class has 100 instances). The test asserts at least one instance per class per seed over 40 seeds.
- Every instance carries a label written by hand from §8.1 and §8.2 (reject with a named reason, duplicate, accept, open-gap), not computed from the oracle. The labels use 39 of 39 rejection reasons. The oracle predicts every label exactly (same reason, no bracketing by an unmodelled check): 0 mismatches.
- Hostile events are not filtered: of 13,221 labelled steps over 100 seeds, about 59% are rejections (393 of 664 in seeds 1 to 5), the rest are replayed IDs, setup steps, one open gap and events the written text accepts (a stale return becomes an observation, a well-formed but mistaken return, unqualified confidence, an opposing judgment).
- Meets the claim: no class has zero instances.

**2. Import graph.** `evidence/FV03/import-graph.md`, from the scanner `scripts/import-scan.ts` that `tests/fv01-boundaries.test.ts` enforces. Oracle and simulator imports of `core/`: 0. Oracle value-imports of `contract/` (any runtime helper such as `invariants.ts`): 0; its 12 imports of `contract/` are all `import type`. `core/` imports of `tests/` or `sim/`: 0. The oracle retypes `FUEL_COST`, `AUTHORS`, `AGENT_ROLES` and `REASON_CLASS` as `typeof` the contract tables and writes its own `subjectKey`, `sheetOf`, aggregation, halt predicate and frontier rows from the contract text. Meets the claim, with one caveat: the boundary test is currently red for a file of FV02's (`core/draft.ts` value-imports `contract/index.js`, rule R2), not for any file of FV03.

**3. Sanity mutant.** `tests/oracle-sanity.test.ts` (13 tests), over `sim/toy-step.ts`. The faithful toy agrees on both honest scripts and on all 83 hostile instances of seed 1. Each wrong step is caught at a named event:
- `acceptAll` (never rejects): `disagree` on `recordJudgment` filed under another sheet (oracle `reject:malformed_payload`, toy accepted).
- `doubleSettle`: `disagree` on the second `settle` (oracle `reject:reservation_settled`).
- `overspendOk`: `disagree` on a return reporting 31 against 30 held (oracle `reject:overrun`).
- `noRefund` (escrow never returns): `projection` divergence at the first `settle`, in the budget section (`budget.reserve` oracle 12, reducer 10 on the happy path).
- `naiveStep` (shares no oracle code; accepts everything, changes nothing): caught at the seed's projections.
- The harness reports a throwing step as its own outcome, a missing log entry and a rejection paired with the wrong class as protocol violations, and a same-class wrong reason as `class_only`.
Meets the claim. Falls short in one respect: the faithful toy is the oracle's own fold rendered as a State, so its agreement proves the plumbing (driver, harness, State renderer), not the reducer. The mutants are the real evidence that the harness can fail.

**4. One mock protocol, three roles.** `sim/protocol.ts` defines one `Adapter` (`turn(request, rng) -> {proposals, end}`); `sim/adapters.ts` implements Neon (orchestrator), Claude (executor) and Codex (reviewer) on it; `sim/driver.ts` has one code path for all three. `tests/sim-protocol.test.ts` over 40 honest runs: 212 turns (126 Neon, 48 Claude, 38 Codex); every proposal is an event the role may send (checked against `AUTHORS` and `AGENT_ROLES`); a `return` turn ends with that reservation's `submitReturn`; Codex never returns a snapshot or artifact; no agent event is rejected in an honest world; 23 of 40 runs end `root_accepted`. The hostile wrapper (`hostile(adapter, rate)`) runs the same three adapters through the same protocol with 10 perturbations (overspend, replay, stale epoch, wrong key, wrong target, reviewer write, fabricated evidence, dropped field, unknown reservation, forged assessor); over 150 hostile runs every perturbation fired. The driver owns a virtual clock (never runs backwards, tested), a deadline tick that cancels a silent agent, bounded turns (`maxTurnsPerAgent`, `maxEvents`), and pending-effect tokens with virtual latency. Meets the claim.

**5. The oracle validated.** `tests/oracle-s01.test.ts`: the S01 witness folds as 17 accepts and an honest `blocked_on_human` halt with an empty halt frontier; dropping the verifier judgment, dropping the question, moving the question to the wrong review item, swapping the halt reason, and halting early or after halt are each refused with the reason the contract gives. `tests/oracle-traces.test.ts`: two hand-scripted lifecycles (`sim/scripts.ts`, 5 seeds each) fold with every event accepted; the budget identity (spent + free + escrow = initial, spent = charged) holds after every event; the refine-after-work path of round 4 (N-B, N-C and a strengthened sheet) gives `integrate` rejected `stale_contract`, an empty frontier and an accepted `blocked_on_human`.

**6. `compareWithOracle(step, events)`.** `tests/oracle/compare.ts`, exported for FV04 and FV05. It compares each event's disposition (exact reason) and the five projections (ownership, authority and acceptance, budget accounting, workspace head, actor tree) plus control state, after every event. Tested against the toy and mutants (item 3), a throwing step, and `core/step` (`tests/sim-compare.test.ts`, dynamic import so a mid-change `core/` cannot break the file). The result reports `agree`, `abstained`, `class_only`, `disagree`, `projection`, `threw`, `protocol` and the first divergent event.

**7. Early differential against `core/` (informational, beyond the brief).** FV02's reducer had landed by the time this ran. `evidence/FV03/early-differential.md`: 2,005 traces, 19,176 events: 19,041 agree, 115 abstained, 0 disagree, 0 class-only, 20 projection differences, all one: `core/` does not emit a `halted` effect when a rejected event exhausts fuel (D-FV03-18, probable `core/` bug). The run also exposed three oracle misreadings that were fixed and logged as interpretations (D-FV03-03, -04, -07) and one oracle check that was missing (a requestSpawn's contract ref must exist). Not a gate: FV02 may still change.

**Where this falls short.**
- The oracle is about 1,800 lines (`tests/oracle/`), larger than "small". It covers all 28 kinds' common preconditions and the kind rows, but not `deriveFrontier`'s twelve rows (only the `verify` and `integrate` rows of the halt frontier) and not `projectResults`.
- It abstains where it does not model a check, and says so: `COVERAGE` in `tests/oracle/rules.ts` lists, per kind, the reasons modelled and the reasons bracketed (`seed`: none; `proposeProblem`, `selectIdea`, `decompose`, `refine`, `checkpoint`: `stale_dependency`; `proposePlan`: `malformed_payload`, `stale_dependency`). A reducer `malformed_payload` on an event with nested records is tolerated, because the schema parser is not written.
- The labels and the oracle have one author and one reading of the contract, so a shared misreading would pass both. The independent check is the differential against `core/`, which found three such misreadings in the first hour.
- 18 contract ambiguities are logged as `D-FV03-nn` with the interpretation chosen. The ones that most need a contract answer: aggregate reason order (D-FV03-03), `integrate` on a reject aggregate (-04), `ReviewItem.due` (-05), wake to an inactive actor (-06), reserve-sourced reservations and `settle` (-07), how an agent learns its new epoch (-09), a replan that weakens a sheet (-10), the pre-seed state (-01).
- The hostile instances attach one fault to two honest scripts; they are not a random generator over the whole state space (FV05's job).

## Status

DONE (pending coordinator verification). `npm run typecheck` exits 0. All 67 tests in this lane's seven files pass. At the last run the full suite had 2 failures (core/ was still changing; an earlier run had a third in `tests/core-transitions.test.ts`), none in this lane's files: `tests/fv01-boundaries.test.ts` (FV02's `core/draft.ts` value-imports `contract/`, rule R2) and `tests/fv01-witness.test.ts` (asserts `core/` still throws "not implemented"; it no longer does).
