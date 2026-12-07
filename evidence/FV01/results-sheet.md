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

**Revision 4 after G0 round 4 (2026-12-07).** G0 round 4 (`evidence/gates/G0-review-r4.md`) returned REVISE with one blocking finding, B1 (r4): the `integrate` row did not require the integrated work attempt to be under the sheet's current contract version, while `haltFrontier` and §8.4 did. After a sheet refine, an `integrate` was legal under the row while the halt frontier was empty and `blocked_on_human` held. The contract is now **v3.1**, a changelog entry in `docs/contract-v3.md`; no shape changed, so `CONTRACT_VERSION` stays `"v3"`. Each finding was logged before it was fixed (D039–D042, closed by D043).

- **B1 (r4) (D039).** Fix 1 of the review: the row now matches the frontier. `integrate` rejects an attempt whose contract is not the sheet's current version (`stale_contract`). A new I06.T1 conjunct flags such an `integrate`. §4, §6 and A15 now say that once a workspace-writing node's work has completed, a strengthened contract clears a veto only through a replan. Probes N-C and N-B are regressions in `tests/fv01-g0r4-regressions.test.ts`, and the halt from the same pre-state stays clean.
- **N1 (D040).** Kept the rule and disclosed it in §6.1 and §18. An orchestrator's `refine` of an executor's output leaves the logical artifact uncommittable unless the orchestrator's own completed work return lists it. Inheriting the executor's sheet would undo the D038 author binding.
- **N2 (D041).** §6.1 and §18 now say "an artifact whose author has no completed work attempt listing it" instead of "an orchestrator's assumption".
- **N3 (D042).** The `integrate` row checks "not invalid, not already valid accepted" before node currency, as `commit` does, so both give `invalid_lifecycle` for the same invalid node.
- The review's carry-forward additions are appended to `evidence/gates/carry-forward.md`.

**Revision 3 after G0 round 3 (2026-12-07).** G0 round 3 (`evidence/gates/G0-review-r3.md`) returned REVISE with two blocking findings, both on the rows that accept things. B1: no rule said which Results Sheet judges an `other` artifact. B2: `integrate` could accept an invalid node. The contract is now **v3**: `docs/contract-v3.md` (changelog at the top). `docs/contract-v2.md`, `-v1.md` and `-v0.md` are stubs; the v2 text is at commit `d0e96a5`. The pinned section above still names `docs/contract-v0.md`; read it as v3. Each finding in scope was logged as a defect before it was fixed (D029–D036 in `evidence/defects.md`, closed by D037; D038 is a self-found fix to the sheet rule). The review's remaining carry-forward list is in `evidence/gates/carry-forward.md`, by phase.

- **B1 (D029, D030).** Contract §6.1 and `sheetOf` give the rule for every subject kind. A node is judged by its own `results` sheet and a DAG version by its aggregate sheet. An `other` artifact version is judged by the sheet of the node its author's completed work attempt was on, provided that attempt lists it in `outputRefs` (D038 tightened this from "any attempt that lists it"). Nothing else has a sheet. Artifact outputs are committable, so `haltFrontier` now lists them, and I06.3 flags any subject accepted under a sheet that is not its own.
- **B2 (D031).** `integrate` runs `commit`'s checks, in a fixed position and with their reasons. I06.T1 flags a newly accepted standing that was invalid in the pre-state.
- **Reasons for FV03 (D032–D034).** `commit` now rejects a workspace-writing node and a re-commit (`invalid_lifecycle`), and a DAG without independent evidence (`missing_required_slot`). N2 and N3 also got predicates (I10.5, I06.T1).
- **§4 wording (D035).** An invalidation is permanent for the subject key, so a strengthened contract clears a veto only before a rejecting commit (§4, §6, A15). `commit` now needs a current subject.
- **FV07 (D036).** New guard `sheet-scope`.

Revisions 1 and 2, after G0 rounds 1 and 2, produced contracts v1 and v2 (D007–D028). The rows below supersede their evidence and are current for v3.1.

| Hard evidence | Where | Result | Meets the claim? |
|---|---|---|---|
| Contract with event payloads and failure classes | `docs/contract-v3.md` §8: 28 event kinds, each with payload, author, preconditions (with rejection reasons in a fixed per-kind order) and effects. §6.1 has the sheet rule. §8.4 has the frontier rules and the halt frontier. §8.5 works through an honest and a dishonest `blocked_on_human`. §9 has nine failure classes and 39 reasons (runtime table `REASON_CLASS`), §10 the effects | v3 defines "the sheet matches the subject" for every subject kind (§6.1). It gives `integrate` the checks `commit` has, and adds reasons for a workspace-writing commit, a re-commit, a non-current subject and a DAG without independent evidence. No new reason was needed. A test checks every reason appears in §7–§8 and every check in a §8.2 cell names a reason | Yes for shapes and the written rules. The preconditions stay prose until FV02 implements them |
| Invariant catalogue: predicate per I, one violating example each | `contract/invariants.ts` (`CLAUSES`: 80 clauses = 66 state, 11 transition, 2 deferred, 1 assumption); `tests/fv01-invariants.test.ts` | 170 violating examples (135 state, 35 transition), at least one per executable clause. New in v3: I10.5, the I06.3 sheet-identity conjunct (five examples: another node's sheet, an author whose attempt is on another node, an author whose attempt does not list it, an observation producer, a blocked producer) and three I06.T1 conjuncts (invalid, already valid accepted or non-current in the pre-state). I13.4's aggregate-sheet half moved into I06.3. New valid controls: an artifact accepted under its producing node's sheet, the same after another agent's return relists it, and the commit that accepts it. Three new halt-frontier cases: a DAG with and without independent evidence, and an artifact before and after acceptance | Yes, except I08.D1 and I13.D1 (deferred to FV04/FV05, they need the reducer) and I11.A1 (a documented assumption) |
| Examples bite at the conjunct level | `scripts/weaken.mjs` (`npm run weaken`, 141 weakenings): W1–W13, N01–N45, R01–R16 and V01–V53 as before, with V44 ported to the rewritten frontier line, X01–X12 for v3 code, and Y01–Y02 for the v3.1 I06.T1 attempt-contract conjunct | `npm run weaken` on v3.1, run alone in the checkout: 141 of 141 killed, exit 0. Each X weakening is killed by a v3 example or a round-3 regression; Y01 and Y02 by the round-4 regressions N-C and N-B | Yes |
| G0 refuting traces stay refuted | `tests/fv01-g0-regressions.test.ts` (round 1), `tests/fv01-g0r2-regressions.test.ts` (round 2), `tests/fv01-g0r3-regressions.test.ts` (round 3: B1-P4', P4/P4c, P1, N1, P2, P8), all unchanged; `tests/fv01-g0r4-regressions.test.ts` (round 4: N-C, N-B, ported from the review's appendix) | Round 4: N-C and N-B integrates were `{"t":[],"s":[]}` under v3 and are `["I06.T1"]` under v3.1, with each pre-state clean, frontier `[]` and `blocked_on_human` true; the N-B halt stays clean. The reviewer's `probe-r4.mts`, extracted from the review and rerun unchanged, prints `I06.T1` for the N-A, N-B and N-C integrates and every other line as the review printed it. Rounds 1–3, as before: each round-3 trace was `[]` or "holds" under v2. Under v3: B1-P4' gives `blocked_on_human` false with frontier `["cand:integrate:artifact:art:lib@1"]`; P4c → I06.3; P1 → I06.3; N1 → I06.T1; P2 → I10.5; P8 accepted → I06.T1. The reviewer's probes `probe-r3e`, `probe-r3`, `probe-r3b`, `probe-r3c` and `probe-r3d`, extracted from the review and rerun unchanged, print exactly these flags, and every "pre-state clean?" line still prints `[]` | Yes |
| G01–G03 predicates with violating runs | `contract/scenario.ts`; `tests/fv01-goals.test.ts` | Unchanged in v3 | Yes, on hand-built runs. FV04 evaluates them on real runs |
| R1–R9 resolution table | `docs/contract-v3.md` §13 | Unchanged | Yes |
| Exclusions list (A7–A9) | `docs/contract-v3.md` §17; assumptions A10–A28 in `docs/assumptions.md` (A15 and A27 extended in v3) | Seven exclusions. §18 lists the known gaps, including the three round-3 non-blocking findings v3 leaves open (N4, N6, N7) | Yes. A13 remains a disclosed weakening |
| Minimal S01 witness trace | `tests/fixtures/s01-witness.json`, `tests/fixtures/s01-witness.ts`; `tests/fv01-witness.test.ts` | Unchanged. Read off the fixture, not run: under v3 the witness's two artifact outputs have sheets (their executor authors' attempts list them), but no judgment names them, so the halt frontier stays empty (§8.5). The root's return relists them and changes nothing (§6.1) | The halt is honest under the written rule and checked by a partial fold. FV02 replays it |
| /statechart diagram of the event lifecycle | `evidence/FV01/statechart/` | Unchanged; v3 changed no lifecycle transition | Yes for rendering |
| No reducer signature takes prose or decides semantics | `contract/step.ts`, `core/step.ts` stub | Unchanged. `sheetOf` reads only IDs and attempt records | Yes at the signature level |
| Mutation mechanism | `contract/guards.ts`: 37 `GuardId`s (v3 added `sheet-scope` → I04, I06) | Tests check every I01–I13 has a guard and a required mutant | Mechanism decided; no mutant runs until FV07 |
| Import boundary check | `scripts/import-scan.ts`, `tests/fv01-boundaries.test.ts` | Repo scan still passes | Yes. `sim/` is still empty |

Spec defects found: D001–D006 (FV01 spec read), D007–D012 (G0 round 1), D013–D028 (G0 round 2), D029–D038 (G0 round 3) and D039–D043 (G0 round 4) in `evidence/defects.md`.

Command output at the end of FV01 revision 4 (verbatim tails):

```
$ npm run typecheck; echo "exit=$?"
> typecheck
> tsc --noEmit -p .

exit=0

$ npm test 2>&1 | tail -5
 Test Files  8 passed (8)
      Tests  286 passed (286)
   Start at  15:29:32
   Duration  497ms (tests 60%, import 24%, transform 11%, worker 5%)

$ npm run weaken > weaken.out 2>&1; echo "exit=$?"; tail -3 weaken.out      (run alone; 141 lines ": KILLED", none SURVIVED or NOT FOUND)
exit=0
Y01 I06.T1 integrate attempt contract unchecked: KILLED  Tests 2 ⎯⎯⎯⎯⎯⎯⎯  first failing: B1 (r4, D039): integrate needs a work attempt under the sheet's current contract version > N-C: after root refines sheet:spike to a human-only v2, integrate with the v1 attempt is flagged; the empty frontier and the halt agree | B1 (r4, D039): integrate needs a work attempt under the sheet's current contract version > N-B: the same with v2 = {deterministic slot:test, human slot:human}; integrate is flagged and the blocked_on_human halt stays clean
Y02 I06.T1 integrate attempt contract compares the sheet id only: KILLED  Tests 2 ⎯⎯⎯⎯⎯⎯⎯  first failing: B1 (r4, D039): integrate needs a work attempt under the sheet's current contract version > N-C: after root refines sheet:spike to a human-only v2, integrate with the v1 attempt is flagged; the empty frontier and the halt agree | B1 (r4, D039): integrate needs a work attempt under the sheet's current contract version > N-B: the same with v2 = {deterministic slot:test, human slot:human}; integrate is flagged and the blocked_on_human halt stays clean
every weakening turns the suite red
```

## Status

REVISED after G0 round 4, contract v3.1, awaiting the focused G0 recheck of B1 (r4) that the round-4 review asked for. B1 (r4) is fixed by the review's fix 1: the `integrate` row now requires the attempt to be under the sheet's current contract version, matching `haltFrontier`, and I06.T1 flags a violation. Probes N-C and N-B are regressions that are now flagged, and the reviewer's `probe-r4.mts` rerun unchanged agrees. The three non-blocking items are text: N1 kept and disclosed, N2 reworded, N3 reordered so `commit` and `integrate` give the same reason. typecheck passes, 286 of 286 tests pass, and 141 of 141 weakenings turn the suite red. Shortfalls carried from revision 3 are unchanged: round-3 N4, N6 and N7 still pass every predicate; the `sheetOf` rule for `recordJudgment` has no state predicate; no frontier row asks for a judgment on an `other` artifact; I08.D1, I13.D1 and I11.A1 stay deferred or assumed; the event preconditions are prose until FV02; the S01 halt is checked by a partial fold; A13 remains a disclosed weakening; the halt frontier ignores unprompted root refine and qualify (A27); a DAG aggregate does not depend on its nodes' standing. New in v3.1 and disclosed: after a workspace-writing node's work completes, a strengthened contract needs a replan to clear a veto, and an orchestrator's `refine` of an executor's output can leave the artifact uncommittable (`evidence/gates/carry-forward.md` assigns both to FV04).
