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

**Revision after G0 (2026-12-07).** G0 (`evidence/gates/G0-review.md`) returned REVISE with five blocking findings, each a concrete trace that every predicate passed. The contract is now **v1**: `docs/contract-v1.md` (changelog at the top). `docs/contract-v0.md` is a stub pointing to v1, and the v0 text is at commit `34cd41e`. The pinned section above still names `docs/contract-v0.md`; read it as v1. Each blocking finding was logged as a defect before it was fixed (D007–D011 in `evidence/defects.md`).

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Contract with event payloads and failure classes | `docs/contract-v1.md` §8 (28 event kinds: payload, author, preconditions with rejection reason in a fixed per-kind order, effects), §8.4 frontier rules, §9 (9 failure classes, 40 reasons; class fixed per reason by the `ReasonClassMap` type), §10 effect emission and draining; types in `contract/*.ts`, reducer type in `contract/step.ts` | Every sub-spec §5 family maps to kinds (`EVENT_FAMILIES`, totality tested). The six parent adapter commands are event kinds with their exact names (`ADAPTER_COMMANDS`, tested agent-only). v1 states the `halt` reasons, the `falsify`/`qualify`/`revoke` evidence rules and the authorship stamp exactly | Yes for shapes and the written rules. The preconditions stay prose until FV02 implements them |
| Invariant catalogue: predicate per I, one violating example each | `contract/invariants.ts` (`CLAUSES`: 73 clauses = 61 state, 9 transition, 2 deferred, 1 assumption); `tests/fv01-invariants.test.ts` | 111 violating examples (91 state, 20 transition), at least one per executable clause, each flagged by its predicate, plus a 10-case table giving every halt reason a state where it holds and one where it does not. New in v1: I05.5, I05.T1, I07.5, I11.6, I11.7, I11.T2. Valid controls pass every predicate: seed, populated, populated after a replan (old-revision acceptances survive), an honest halt, a stale Idea with no basis, a falsification through a finding, supported qualify/revoke | Yes, except I08.D1 (replay determinism) and I13.D1 (projections match log), deferred to FV04/FV05 because they need the reducer, and I11.A1 (termination needs driver fairness), a documented assumption |
| Examples bite at the conjunct level | `scripts/weaken.mjs` (`npm run weaken`): the G0 review's W1–W13, patterns byte-identical, plus 46 entries (N01–N45, N30b) for every conjunct v1 added (including each `haltReasonHolds` branch and the G01/G03 changes) | Before (contract v0, rerun of the review's script at HEAD): W1–W12 left the suite at `103 passed`; only the control W13 failed. After (contract v1): the review's own script turns W1–W13 red. `npm run weaken`: 59 of 59 weakenings killed, exit 0 | Yes |
| G0 refuting traces stay refuted | `tests/fv01-g0-regressions.test.ts`: probes P1, P5 (D007), P4, P4b (D008), P2, P2b, P8 (D009), P3, P6, P15 (D010) and P13 (D011), ported verbatim from the review's appendix | Each was `[]` under v0. Under v1: P1 → I11.T2 and I11.6 (the halted prev stays clean); P5 → I11.7; P4 → G01.1; P4b → G01.2; P2 → I06.1, I07.5; P2b → I06.4, I07.5; P8 → I06.1; P3 → I05.4; P6, P15 → I07.2; P13 → I05.T1. The review's probe files, rerun unchanged, print the same flips | Yes |
| G01–G03 predicates with violating runs | `contract/scenario.ts`; `tests/fv01-goals.test.ts` | `ScenarioRun` no longer carries a self-reported outcome; `reached` reads it off `final`. Always-halt (G01.1), always-accept on an impossible world even with an honest `root_accepted` halt (G01.2), a dishonest halt (G01.2), always-abstain (G02.1), gate-before-experiment (G02.2), growth disabled (G03.1–4), reuse invalidated (G03.3) and replan invalidating all node history (G03.4) are each flagged; good runs pass | Yes, on hand-built runs. FV04 evaluates them on real runs |
| R1–R9 resolution table | `docs/contract-v1.md` §13; settlement note in `docs/assumptions.md` | All nine settled; R9 now discloses that `allowedEffects` is modelled only through role gating and `allowedWrites` | Yes |
| Exclusions list (A7–A9) | `docs/contract-v1.md` §17; assumptions A10–A26 in `docs/assumptions.md` (A13, A14, A15, A17, A18, A26 restated in v1) | Seven exclusions; known gaps and the deferred review items in §18 | Yes. A13 is now labelled a weakening of sub-spec §4 and parent §4.4 |
| Minimal S01 witness trace | `tests/fixtures/s01-witness.json` (16 events), TS twin `tests/fixtures/s01-witness.ts` checked by `satisfies readonly Event[]`; `tests/fv01-witness.test.ts` | JSON deep-equals the type-checked twin; seed first, no commit/integrate/qualify, an open human question, the root actor returns `blocked` and settles, then halt `blocked_on_human`. | Type-valid only. It is not replayed: there is no reducer until FV02 |
| /statechart diagram of the event lifecycle | `evidence/FV01/statechart/`; embedded in contract §15 | Unchanged from v0: 81 distinct states; WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid and NoDeadlock hold | Yes for rendering. The model is one actor, one reservation, one subject version (A23). v1 did not change the lifecycle, so TLC was not rerun |
| No reducer signature takes prose or decides semantics | `contract/step.ts` (`Step`, `StepResult`, `MakeStep`), `core/step.ts` stub; `ContentToken` rule in contract §2 | Every free-text field is a `tok:` token that no rule reads. v1 binds the controller's semantic choices (`falsify`, `qualify`, `revoke`) to recorded evidence and stamps authorship from the actor | Yes at the signature level. FV02 must keep it |
| Mutation mechanism | `contract/guards.ts`: 35 `GuardId`s (v1 added `halt-terminal`, `honest-halt`, `author-stamp`, `trust-evidence`, `falsify-authority`), `GUARD_INVARIANTS`, `SUBSTITUTIONS`, `REQUIRED_MUTANTS` | Tests check every I01–I13 has a guard and a required mutant. `invalidation` now maps to I06 as well; the I05 mutant maps to `no-weakening`, `author-stamp`, `integration-base`, `required-verifier` | Mechanism decided; no mutant runs until FV07 |
| Import boundary check | `scripts/import-scan.ts`, `tests/fv01-boundaries.test.ts` | Repo scan: 22 files, 0 violations. `sim/` can now type the reducer from `contract/step.ts` | Yes. `sim/` is still empty, so the repo half is vacuous until FV03 |

Spec defects found: D001–D006 (FV01 spec read) and D007–D011 (G0 review) in `evidence/defects.md`.

G0 review items not done in v1, with reasons (contract §18): 15, 16, 17 and 18 are non-blocking predicate additions (reserve conservation, I11.2 counting open reservations, a meaningful I13.4, executor-authored Spec/DAG and settled-while-active clauses). Each needs its own examples and weakening coverage, and none blocks FV02 or FV03. Probe P7 flips today only through the I06.4 omission, not through I13.4.

Command output at the end of the FV01 revision (verbatim tails):

```
$ npm run typecheck; echo "exit=$?"
> typecheck
> tsc --noEmit -p .

exit=0

$ npm test | tail -6
 Test Files  5 passed (5)
      Tests  180 passed (180)
   Start at  13:19:59
   Duration  311ms (tests 57%, import 23%, transform 14%, worker 6%)

$ npm run weaken | tail -1
every weakening turns the suite red
```

## Status

REVISED after G0, contract v1, awaiting the G0 recheck. All five blocking findings are fixed. Each refuting trace is now a regression test that is flagged, and every conjunct weakening in the review's script and in `npm run weaken` turns the suite red. Shortfalls: three clauses stay deferred or assumed (I08.D1, I13.D1, I11.A1). The frontier half of `no_legal_action` and `blocked_on_human` is specified (§8.4) but checked only by FV03, not by a contract predicate. The event preconditions are prose until FV02. The S01 witness is type-checked but not replayed. A13 remains a disclosed weakening (no revalidation event). Review items 15–18 are deferred.
