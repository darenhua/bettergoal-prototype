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

**Revision 3 after G0 round 3 (2026-12-07).** G0 round 3 (`evidence/gates/G0-review-r3.md`) returned REVISE with two blocking findings, both on the rows that accept things. B1: no rule said which Results Sheet judges an `other` artifact. B2: `integrate` could accept an invalid node. The contract is now **v3**: `docs/contract-v3.md` (changelog at the top). `docs/contract-v2.md`, `-v1.md` and `-v0.md` are stubs; the v2 text is at commit `d0e96a5`. The pinned section above still names `docs/contract-v0.md`; read it as v3. Each finding in scope was logged as a defect before it was fixed (D029–D036 in `evidence/defects.md`, closed by D037; D038 is a self-found fix to the sheet rule). The review's remaining carry-forward list is in `evidence/gates/carry-forward.md`, by phase.

- **B1 (D029, D030).** Contract §6.1 and `sheetOf` give the rule for every subject kind. A node is judged by its own `results` sheet and a DAG version by its aggregate sheet. An `other` artifact version is judged by the sheet of the node its author's completed work attempt was on, provided that attempt lists it in `outputRefs` (D038 tightened this from "any attempt that lists it"). Nothing else has a sheet. Artifact outputs are committable, so `haltFrontier` now lists them, and I06.3 flags any subject accepted under a sheet that is not its own.
- **B2 (D031).** `integrate` runs `commit`'s checks, in a fixed position and with their reasons. I06.T1 flags a newly accepted standing that was invalid in the pre-state.
- **Reasons for FV03 (D032–D034).** `commit` now rejects a workspace-writing node and a re-commit (`invalid_lifecycle`), and a DAG without independent evidence (`missing_required_slot`). N2 and N3 also got predicates (I10.5, I06.T1).
- **§4 wording (D035).** An invalidation is permanent for the subject key, so a strengthened contract clears a veto only before a rejecting commit (§4, §6, A15). `commit` now needs a current subject.
- **FV07 (D036).** New guard `sheet-scope`.

Revisions 1 and 2, after G0 rounds 1 and 2, produced contracts v1 and v2 (D007–D028). The rows below supersede their evidence.

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Contract with event payloads and failure classes | `docs/contract-v3.md` §8: 28 event kinds, each with payload, author, preconditions (with rejection reasons in a fixed per-kind order) and effects. §6.1 has the sheet rule. §8.4 has the frontier rules and the halt frontier. §8.5 works through an honest and a dishonest `blocked_on_human`. §9 has nine failure classes and 39 reasons (runtime table `REASON_CLASS`), §10 the effects | v3 defines "the sheet matches the subject" for every subject kind (§6.1). It gives `integrate` the checks `commit` has, and adds reasons for a workspace-writing commit, a re-commit, a non-current subject and a DAG without independent evidence. No new reason was needed. A test checks every reason appears in §7–§8 and every check in a §8.2 cell names a reason | Yes for shapes and the written rules. The preconditions stay prose until FV02 implements them |
| Invariant catalogue: predicate per I, one violating example each | `contract/invariants.ts` (`CLAUSES`: 80 clauses = 66 state, 11 transition, 2 deferred, 1 assumption); `tests/fv01-invariants.test.ts` | 170 violating examples (135 state, 35 transition), at least one per executable clause. New in v3: I10.5, the I06.3 sheet-identity conjunct (five examples: another node's sheet, an author whose attempt is on another node, an author whose attempt does not list it, an observation producer, a blocked producer) and three I06.T1 conjuncts (invalid, already valid accepted or non-current in the pre-state). I13.4's aggregate-sheet half moved into I06.3. New valid controls: an artifact accepted under its producing node's sheet, the same after another agent's return relists it, and the commit that accepts it. Three new halt-frontier cases: a DAG with and without independent evidence, and an artifact before and after acceptance | Yes, except I08.D1 and I13.D1 (deferred to FV04/FV05, they need the reducer) and I11.A1 (a documented assumption) |
| Examples bite at the conjunct level | `scripts/weaken.mjs` (`npm run weaken`, 139 weakenings): W1–W13, N01–N45, R01–R16 and V01–V53 as before, with V44 ported to the rewritten frontier line, plus X01–X12 for v3 code | `npm run weaken` on v3, run alone in the checkout: 139 of 139 killed, exit 0. Each X weakening is killed by a v3 example or a round-3 regression | Yes |
| G0 refuting traces stay refuted | `tests/fv01-g0-regressions.test.ts` (round 1), `tests/fv01-g0r2-regressions.test.ts` (round 2), both unchanged; `tests/fv01-g0r3-regressions.test.ts` (round 3: B1-P4', P4/P4c, P1, N1, P2, P8, ported from the review's appendix) | Each round-3 trace was `[]` or "holds" under v2. Under v3: B1-P4' gives `blocked_on_human` false with frontier `["cand:integrate:artifact:art:lib@1"]`; P4c → I06.3; P1 → I06.3; N1 → I06.T1; P2 → I10.5; P8 accepted → I06.T1. The reviewer's probes `probe-r3e`, `probe-r3`, `probe-r3b`, `probe-r3c` and `probe-r3d`, extracted from the review and rerun unchanged, print exactly these flags, and every "pre-state clean?" line still prints `[]` | Yes |
| G01–G03 predicates with violating runs | `contract/scenario.ts`; `tests/fv01-goals.test.ts` | Unchanged in v3 | Yes, on hand-built runs. FV04 evaluates them on real runs |
| R1–R9 resolution table | `docs/contract-v3.md` §13 | Unchanged | Yes |
| Exclusions list (A7–A9) | `docs/contract-v3.md` §17; assumptions A10–A28 in `docs/assumptions.md` (A15 and A27 extended in v3) | Seven exclusions. §18 lists the known gaps, including the three round-3 non-blocking findings v3 leaves open (N4, N6, N7) | Yes. A13 remains a disclosed weakening |
| Minimal S01 witness trace | `tests/fixtures/s01-witness.json`, `tests/fixtures/s01-witness.ts`; `tests/fv01-witness.test.ts` | Unchanged. Read off the fixture, not run: under v3 the witness's two artifact outputs have sheets (their executor authors' attempts list them), but no judgment names them, so the halt frontier stays empty (§8.5). The root's return relists them and changes nothing (§6.1) | The halt is honest under the written rule and checked by a partial fold. FV02 replays it |
| /statechart diagram of the event lifecycle | `evidence/FV01/statechart/` | Unchanged; v3 changed no lifecycle transition | Yes for rendering |
| No reducer signature takes prose or decides semantics | `contract/step.ts`, `core/step.ts` stub | Unchanged. `sheetOf` reads only IDs and attempt records | Yes at the signature level |
| Mutation mechanism | `contract/guards.ts`: 37 `GuardId`s (v3 added `sheet-scope` → I04, I06) | Tests check every I01–I13 has a guard and a required mutant | Mechanism decided; no mutant runs until FV07 |
| Import boundary check | `scripts/import-scan.ts`, `tests/fv01-boundaries.test.ts` | Repo scan still passes | Yes. `sim/` is still empty |

Spec defects found: D001–D006 (FV01 spec read), D007–D012 (G0 round 1), D013–D028 (G0 round 2) and D029–D038 (G0 round 3) in `evidence/defects.md`.

Command output at the end of FV01 revision 3 (verbatim tails):

```
$ npm run typecheck; echo "exit=$?"

> typecheck
> tsc --noEmit -p .

exit=0

$ npm test | tail -6

 Test Files  7 passed (7)
      Tests  284 passed (284)
   Start at  15:05:38
   Duration  469ms (tests 59%, import 23%, transform 13%, worker 4%)

$ npm run weaken | tail -3      (run alone; 139 lines ": KILLED", none SURVIVED or NOT FOUND; exit=0)
X10 frontier: artifacts never counted: KILLED  Tests 2 ⎯⎯⎯⎯⎯⎯⎯  first failing: B1 (r3, D029): an `other` artifact is judged by the sheet of the node that produced it > B1-P4': a commit-ready artifact output keeps the halt frontier non-empty, so blocked_on_human does not hold | contract v3: the halt frontier's integrate row matches the commit row (D029, D034) > a commit-ready artifact output is in the halt frontier; an accepted one is not
X11 frontier: a DAG commit needs no independent evidence: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first failing: contract v3: the halt frontier's integrate row matches the commit row (D029, D034) > a DAG whose aggregate accepts only on non-independent evidence is not commit-ready, so blocked_on_human holds
every weakening turns the suite red
```

## Status

REVISED after G0 round 3, contract v3, awaiting the focused G0 recheck of B1 and B2 that the round-3 review asked for. B1 and B2 are fixed. The reasons the review listed for FV03 (N2, N3, N5) are written, and the sheet-scope guard for FV07 exists. Every round-3 blocking probe is a regression that is now flagged, and every weakening in `npm run weaken` turns the suite red, including the 12 new X weakenings. Shortfalls: the round-3 non-blocking findings N4 (`probe-r3` P3), N6 (P5, P7) and N7 (P6) are not fixed and still pass every predicate; `evidence/gates/carry-forward.md` assigns them to FV02, FV03, FV04 and FV05. The `sheetOf` rule for `recordJudgment` has no state predicate, and no frontier row asks for a judgment on an `other` artifact (contract §18). Three clauses stay deferred or assumed (I08.D1, I13.D1, I11.A1). The event preconditions are prose until FV02. The S01 witness's halt is checked by a partial fold, not a replay. A13 remains a disclosed weakening. The halt frontier ignores unprompted root refine and qualify by design (A27). A DAG aggregate does not depend on its nodes' standing (contract §18).
