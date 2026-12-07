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

**Revision 2 after G0 round 2 (2026-12-07).** G0 round 2 (`evidence/gates/G0-review-r2.md`) returned REVISE with three blocking findings (B1–B3) and eight non-blocking ones (N1–N8). The contract is now **v2**: `docs/contract-v2.md` (changelog at the top). `docs/contract-v1.md` and `docs/contract-v0.md` are stubs; the v1 text is at commit `5babb4f` and the v0 text at `34cd41e`. The pinned section above still names `docs/contract-v0.md`; read it as v2. Each finding, and each round-1 deferred item 15–18, was logged as a defect before it was fixed (D013–D027 in `evidence/defects.md`). Nothing is deferred.

**Revision 1 after G0 round 1** produced contract v1 (D007–D012). Its evidence is superseded by the rows below.

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Contract with event payloads and failure classes | `docs/contract-v2.md` §8: 28 event kinds, each with payload, author, preconditions (with rejection reasons in a fixed per-kind order) and effects. §8.4 has the frontier rules with a `Sender` column and the halt frontier, §8.5 a worked honest and dishonest `blocked_on_human`, §9 nine failure classes and 39 reasons (runtime table `REASON_CLASS`), §10 effects | Every sub-spec §5 family maps to kinds, and the six adapter commands are agent-only (both tested). v2 makes halt legality executable (`haltFrontier`), binds judgment keys to their senders, makes a falsification cite a typed finding, and attaches a reason to every precondition. A test checks every reason appears in §7–§8 and every reason after an arrow in a §8.2 cell is known (D021) | Yes for shapes and the written rules. The preconditions stay prose until FV02 implements them |
| Invariant catalogue: predicate per I, one violating example each | `contract/invariants.ts` (`CLAUSES`: 79 clauses = 65 state, 11 transition, 2 deferred, 1 assumption); `tests/fv01-invariants.test.ts` | 163 violating examples (129 state, 34 transition), at least one per executable clause, each flagged by its predicate. A 21-case table gives every halt reason a state where it holds and one where it does not, including the halt frontier's `verify` and `integrate` rows, a pending `runVerifier` or `requestReview`, and an open question. A 7-case table keeps `blocked_on_human` holding when the frontier must exclude something. New in v2: I03.7, I05.6, I05.T2, I09.7, I09.8, I11.T3. Rewritten in v2: I05.4/5, I06.4, I06.T1, I07.1, I07.2, I11.2, I13.4, `premises`. Valid controls pass every predicate: seed, populated (with the typed finding that authorizes its falsification), replanned, an honest halt step, a verifier's and a reviewer's stamped judgments, authoritative qualify/revoke support | Yes, except I08.D1 (replay determinism) and I13.D1 (projections match log), deferred to FV04/FV05 because they need the reducer, and I11.A1 (termination needs driver fairness), a documented assumption |
| Examples bite at the conjunct level | `scripts/weaken.mjs` (`npm run weaken`, 127 weakenings): round-1 W1–W13 (byte-identical), v1 N01–N45 (N22 deleted: v2 made its conjunct redundant and removed it), round-2 R01–R16 (byte-identical except R10 and R14, ported because v2 rewrote or subsumed their lines), and V01–V53 for v2 code | Round-2 reviewer's `weaken-r2.mjs` on v1: 8 of 16 survived. `npm run weaken` on v2: 127 of 127 killed, exit 0. The reviewer's `weaken-r2.mjs`, rerun unchanged on v2: 14 of 16 killed, and R10 and R14 report "pattern not found" because v2 rewrote those lines; `npm run weaken` carries both weakenings on the new lines, and both are killed | Yes |
| G0 refuting traces stay refuted | `tests/fv01-g0-regressions.test.ts` (round 1, unchanged); `tests/fv01-g0r2-regressions.test.ts` (round 2: R2-1a/b, R2-2a/b, R2-3, R2-4a/b, R2-5a/b, R2-6, R2-7, R2-8, ported from `probe-r2.mts`) | Each round-2 trace was `[]` under v1. Under v2: R2-1a/b → I05.6; R2-2a/b → I07.2; R2-3 → I05.4; R2-4b → I06.T1; R2-5a → I06.T1, I11.T3; R2-5b → I11.T3; R2-6 → I06.1, I07.5 and G01.1; R2-7 → G01.2; R2-8 → I07.1 (and the padding alone → I06.4). The reviewer's `probe-r2.mts`, rerun unchanged, prints a flag for every one of those traces. R2-2a now prints `"flags":[]` because it reads the committed fixture, which v2 fixed | Yes |
| G01–G03 predicates with violating runs | `contract/scenario.ts`; `tests/fv01-goals.test.ts` | As in v1, plus: an impossible world that stops blocked on the human without halting now fails G01.2 (D020), and the same stop with an honest `blocked_on_human` halt passes | Yes, on hand-built runs. FV04 evaluates them on real runs |
| R1–R9 resolution table | `docs/contract-v2.md` §13; settlement note in `docs/assumptions.md` | All nine settled, unchanged in v2 | Yes |
| Exclusions list (A7–A9) | `docs/contract-v2.md` §17; assumptions A10–A28 in `docs/assumptions.md` (A15, A18, A26 restated in v2; A27 halt frontier and A28 assessor classes new) | Seven exclusions. §18 lists the known gaps and defers no review item | Yes. A13 remains a disclosed weakening |
| Minimal S01 witness trace | `tests/fixtures/s01-witness.json` (17 events), TS twin `tests/fixtures/s01-witness.ts` checked by `satisfies readonly Event[]`; `tests/fv01-witness.test.ts` | v2 adds the test runner's `recordJudgment` on `n:spike` `slot:test` and raises the question on `rq:dag:root@2/cp:spike`, the item the checkpoint opened. A partial fold over the event kinds S01 uses finds, at the halt: no active actor, no pending effect, an empty halt frontier and one open question. The v1 witness fails the same fold, with the `verify` row `(n:spike, slot:test)` and pending `runVerifier` and `requestReview` (D013) | The halt is honest under the written rule and checked by a partial fold, not a reducer. FV02 replays it |
| /statechart diagram of the event lifecycle | `evidence/FV01/statechart/`; embedded in contract §15 | Unchanged from v0: 81 distinct states; WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid and NoDeadlock hold | Yes for rendering. v2 changed no lifecycle transition, so TLC was not rerun |
| No reducer signature takes prose or decides semantics | `contract/step.ts`, `core/step.ts` stub; contract §2 | Unchanged signatures. v2 removes two semantic choices from the controller: a falsification cites a recorded typed finding instead of authoring one, and qualify/revoke support must already be authoritative | Yes at the signature level. FV02 must keep it |
| Mutation mechanism | `contract/guards.ts`: 36 `GuardId`s (v2 added `assessor-stamp` → I04, I05; also an I04 required-mutant guard) | Tests check every I01–I13 has a guard and a required mutant | Mechanism decided; no mutant runs until FV07 |
| Import boundary check | `scripts/import-scan.ts`, `tests/fv01-boundaries.test.ts` | Repo scan still passes in the suite | Yes. `sim/` is still empty, so the repo half is vacuous until FV03 |

Spec defects found: D001–D006 (FV01 spec read), D007–D012 (G0 round 1 and its revision) and D013–D027 (G0 round 2 and round-1 items 15–18) in `evidence/defects.md`.

Command output at the end of FV01 revision 2 (verbatim tails):

```
$ npm run typecheck; echo "exit=$?"

> typecheck
> tsc --noEmit -p .

exit=0

$ npm test | tail -6

 Test Files  6 passed (6)
      Tests  267 passed (267)
   Start at  14:10:56
   Duration  421ms (tests 64%, import 22%, transform 9%, worker 5%)


$ npm run weaken | tail -3      (run at 265 tests; the two tests added after it only add checks)
V52 I03.7 executor may plan: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first failing: FV01 every state clause has a violating example > I03.7 flags: the executor authors a DAG revision (P9)
V53 I03.7 controller may plan: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first failing: FV01 every state clause has a violating example > I03.7 flags: the controller authors a Spec version
every weakening turns the suite red
```

## Status

REVISED after G0 round 2, contract v2, awaiting the G0 round-3 recheck. B1–B3 and N1–N8 are fixed, and so are round-1 items 15–18. Every round-2 probe is a regression that is now flagged, and every weakening in `npm run weaken` turns the suite red, including the reviewer's R01–R16. Shortfalls: three clauses stay deferred or assumed (I08.D1, I13.D1, I11.A1). The event preconditions are prose until FV02. The S01 witness's halt is checked by a partial fold, not a replay. A13 remains a disclosed weakening (no revalidation event). The halt frontier ignores unprompted root refine and qualify by design (A27). A DAG aggregate does not depend on its nodes' standing (contract §18).
