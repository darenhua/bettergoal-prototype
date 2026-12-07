# FV01 — Freeze claims and transition contract: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R0, the claims are too vague to fail. If that's true, every later green result is meaningless.
- **Claim to the judge:** Every claim in this experiment is precise enough that a concrete trace can violate it.
- **Hard evidence:** `docs/contract-v0.md` with event payloads and failure classes. An invariant catalogue giving each I/G its predicate signature and **one hand-built violating trace that the predicate flags**. The R1–R9 resolution table, the exclusions list (A7–A9), and a minimal S01 witness trace. A /statechart diagram of the event lifecycle.
- **Would refute the claim:** An invariant with no possible violating example. A reducer signature that takes prose or makes a semantic decision.
- **Story beat:** "Here is exactly what we claim, and what would prove us wrong."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Contract with event payloads and failure classes | `docs/contract-v0.md` §8 (28 event kinds: payload, author, preconditions with rejection reason, effects), §9 (9 failure classes, 40 reasons; class fixed per reason by the `ReasonClassMap` type), types in `contract/*.ts` | Every sub-spec §5 family maps to kinds (`EVENT_FAMILIES`, totality tested); the six parent adapter commands are event kinds with their exact names (`ADAPTER_COMMANDS`, tested agent-only) | Yes for shapes and the written rules. The preconditions are prose until FV02 implements them |
| Invariant catalogue: predicate per I, one violating example each | `contract/invariants.ts` (`CLAUSES`: 67 clauses = 57 state, 7 transition, 2 deferred, 1 assumption); `tests/fv01-invariants.test.ts` | 71 violating examples (63 state, 8 transition), at least one for each of the 64 executable clauses, each flagged by its predicate; 54 of the 63 state examples trip their clause alone. I06.4 checks the basis lists every structural dependency, so freshness cannot be bypassed by omission. Seed and populated valid states pass every predicate. A totality test fails if an executable clause lacks an example | Yes, except I08.D1 (replay determinism) and I13.D1 (projections match log), which need the reducer and are deferred to FV04/FV05 with that reason, and I11.A1 (termination needs driver fairness), a documented assumption |
| G01–G03 predicates with violating runs | `contract/scenario.ts`; `tests/fv01-goals.test.ts` | Always-halt (G01.1), always-accept on an impossible world (G01.2), always-abstain (G02.1), gate-before-experiment (G02.2), growth disabled (G03.1–3) and reuse invalidated (G03.3) are each flagged; good runs pass | Yes, on hand-built runs. FV04 evaluates them on real runs |
| R1–R9 resolution table | `docs/contract-v0.md` §13; settlement note in `docs/assumptions.md` | All nine settled, each with the file or type that encodes it | Yes |
| Exclusions list (A7–A9) | `docs/contract-v0.md` §17; new assumptions A10–A26 in `docs/assumptions.md` | Seven exclusions; known gaps in §18 | Yes |
| Minimal S01 witness trace | `tests/fixtures/s01-witness.json` (16 events), TS twin `tests/fixtures/s01-witness.ts` checked by `satisfies readonly Event[]`; `tests/fv01-witness.test.ts` | JSON deep-equals the type-checked twin; seed first, no commit/integrate/qualify, an open human question, the root actor returns `blocked` and settles, then halt `blocked_on_human`. Desk-checked event by event against contract §8 (escrow, slots, lineage, minted review-item ID, no active actor at halt). Probe: two malformed events added to a `satisfies Event[]` array gave 2 tsc errors | Type-valid only. It is not replayed: there is no reducer until FV02 |
| /statechart diagram of the event lifecycle | `evidence/FV01/statechart/` (`Lifecycle.tla`, `.cfg`, `view.mjs`, `lifecycle.mmd`, `report.md`, `tlc.out`); embedded in contract §15 | Rendered via the `pstack:statechart` skill (Skill tool invoked) with local TLC (`TLA2TOOLS=/opt/tla/tla2tools.jar`): 81 distinct states; WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid and NoDeadlock hold; uses the contract event names (`yield`, `fail`, tick sets cancel-requested) | Yes for rendering. The model is one actor, one reservation, one subject version (A23), not the FV06 interleaving model |
| No reducer signature takes prose or decides semantics | `core/step.ts` (stub with §5 signatures, `makeStep(disabled)`); `ContentToken` rule in contract §2 | Every free-text field is a `tok:` token that no rule reads; semantic choices arrive only as recorded events | Yes at the signature level. FV02 must keep it; the FV02 sheet asks for a no-text-branch audit |
| Mutation mechanism | `contract/guards.ts`: 30 `GuardId`s, `GUARD_INVARIANTS`, `SUBSTITUTIONS`, `REQUIRED_MUTANTS`; contract §12 | Tests check every I01–I13 has a guard and a required mutant | Mechanism decided; no mutant runs until FV07 |
| Import boundary check | `scripts/import-scan.ts`, `tests/fv01-boundaries.test.ts` | Scanner unit-tested on 8 import forms and 3 rules; repo scan finds 0 violations | Yes. `sim/` is still empty, so the repo half is vacuous until FV03 |

Spec defects found: D001–D006 in `evidence/defects.md` (colliding R-series, dead companion link, S01–S10 vs S11, predicates placed in core, no running→waiting event, contradictory stale-return rule).

Checks that the checks bite: replacing the I09.2 predicate with `false` failed `I09.2 flags: escrow appears from nowhere` (1 failed, 99 passed in the suite at that time); restored afterwards.

Command output at the end of FV01 (verbatim tails):

```
$ npm run typecheck; echo "exit=$?"
> typecheck
> tsc --noEmit -p .

exit=0

$ npm test | tail -6
 Test Files  4 passed (4)
      Tests  103 passed (103)
   Start at  12:33:22
   Duration  215ms (tests 55%, import 26%, transform 12%, worker 7%)
```

## Status

BUILT, awaiting G0. Every executable clause of I01–I13 and every goal G01–G03 has a predicate and a violating example that it flags. Shortfalls: three clauses are deferred or assumed (I08.D1, I13.D1, I11.A1); the event preconditions are specified in prose, not yet executable (FV02); the S01 witness is type-checked but not replayed; node acceptance is not carried across DAG revisions (A13).
