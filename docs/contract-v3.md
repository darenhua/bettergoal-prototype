# Transition contract v2

Version `v3.5` (FV05, 2026-12-08: see its changelog row; everything below that does not say v3.5 is as v3.4), amended by FV04 round 2 on 2026-12-07 after G1 round 1 (`evidence/gates/G1-review.md`, verdict REVISE; defects D094 to D096, listed in the v3.4 changelog below; v3.4 changes the shape of one record, `Judgment`, by an optional field, adds a state clause (I10.6) and a transition clause (I03.T2), narrows I13.4 and changes the reducer rules for `integrate`, the `verify` and halt-frontier rows, rule 7, `yield`, `ackSteering` and the DAG `commit`). `v3.3` was amended by FV04 on 2026-12-07 while resolving the first real differential between the reducer and the oracle and while running the scenario worlds (defects D067–D082, listed in the v3.3 changelog below; v3.3 adds four reducer rules, D075, D077, D080 and D082, and otherwise only writes down rules; it changes no shape and no state clause). `v3.2` was amended by FV02 on 2026-12-07 while implementing the reducer (defects D044–D060, listed in the v3.2 changelog below; v3.2 changes no shape and no state clause). `v3.1` was amended by FV01 revision 4 on 2026-12-07 after G0 round 4 (`evidence/gates/G0-review-r4.md`, verdict REVISE). `v3` was frozen by FV01 revision 3 on 2026-12-07 after G0 round 3 (`evidence/gates/G0-review-r3.md`, verdict REVISE). It supersedes `v2` (commit `d0e96a5`, `git show d0e96a5:docs/contract-v2.md`), which superseded `v1` (commit `5babb4f`), which superseded `v0` (commit `34cd41e`). The changelog below lists every change. `CONTRACT_VERSION` in `contract/state.ts` stays `"v3"`: v3.1, v3.2 and v3.3 change no shape, and v3.4 adds one optional field and no required one, so the state stamp is not bumped. Sources: `docs/parent-spec-v0.2.md` and `docs/fv-subspec.md` §§4–7. Where they disagree, the sub-spec's experiment choice wins (A1), and §13 records the mapping back to parent terms.

This document is reference. The TypeScript in `contract/` is authoritative for shapes. This document is authoritative for preconditions, effects and rejections, which FV02 implements and FV03 models independently. A change to either needs a new contract version and a row in `evidence/defects.md` or `evidence/coordination-log.md`.

## Changelog

### v3.5 (2026-12-08, FV05: stateful property-based testing of the reducer)

Each row was logged in `evidence/defects.md` before anything changed (D099 to D108). The reducer, the oracle and the clauses below were changed in the same round; the oracle's changes are written from this text. FV05 found these by generated sequences (`evidence/FV05/`); the open finding D104 is not changed here.

| Defect | Finding | Change | Where |
|---|---|---|---|
| D103 | §8.2 `falsify` says "actors reading the subject (v3.5, D103: the subject is in the actor's reservation `inputRefs` or is what its assignment names: its problem, idea, DAG revision, or DAG revision and node) get `cancelRequested` and `cancelActor`" and never defines reading. The reducer and the oracle read it differently | An actor reads a subject when the subject is in its reservation's `inputRefs`, or is what its assignment names: its problem (a Problem), its idea (an Idea), its DAG revision (an artifact), or its DAG revision and node (a node). A judgment is read by nobody. The reducer's reading is kept | `falsify` row; oracle |
| D105, D106 | the sheet rule of `recordJudgment` ("`contract.id` must be `sheetOf(subject)`, a subject with no sheet is `malformed_payload`") was written for one of the three channels that record a judgment. A `submitFeedback` answer on a Problem, and a reviewer spawned on one node's contract judging another node's artifact, left a judgment filed under a sheet that does not judge its subject | the rule binds a reviewer's `submitReturn` judgments and every `submitFeedback` answer too: `malformed_payload`, after the existence and question checks and before the veto test, the order `recordJudgment` has. Guard `sheet-scope` covers all three. New state clause I13.6 | `submitReturn`, `submitFeedback` rows; `recordJudgment` note |
| D107 | the `requestSpawn` check "`assignment.contract` = `node.contract`" (`stale_contract`) had no guard id, so no mutant could remove it. G0 r5 F2 asked for a clause that checks the pin | new guard `spawn-contract-pin` on that check. New state clause I03.8: every actor's assignment names a node of its DAG revision and pins that node's contract | `requestSpawn` row; §12 |
| G0 r3 N4, G0 r5 F3, G1 r1, carry-forward | properties the earlier gates left open | new transition clause I06.T2 (a commit newly accepts only its payload subject, an integrate only its node; the harness rule of FV02 promoted). I06.T1 gains three conjuncts for `integrate`: the attempt is `completed`, is an attempt of the payload's node, and its reservation has purpose `work`. New transition clause I08.T4 (a review item moves only as §8.2 gives each event: `checkpoint`, `tick`, `raiseQuestion`, `submitFeedback`; items and questions are never removed or reordered). New state clause I11.8 (a quiet halt leaves no integrable completed attempt of a workspace-writing node that no judgment names on every required deterministic slot, stated from attempts and judgments without the halt frontier) | §11 |

v3.5 has 87 clauses (70 state, 14 transition, 2 deferred, 1 assumption) and 41 guards. I08.D1 (replay) and I13.D1 (projection fidelity) are no longer deferred in practice: every FV05 sequence folds twice and through canonical JSON lines to an equal hash, and the five oracle projections are compared after every event; their catalogue rows keep `deferred` because they are not state or transition predicates. Not changed: D104 (I07.2 reads an authority judgment's applicability against the current revoked set, so a later revocation of the experiment's key makes a legal falsification look unauthorized; a coordinator decision), and the reviewer-attempt ownership gap of G1 r2 non-blocking 1 (D108: `Judgment.attempt` stays a claimed label; a reviewer may name an attempt of an agent it was not asked about).

### v3.4 (2026-12-07, FV04 round 2 after G1 r1)

Each row was logged in `evidence/defects.md` (D094 to D096) before anything changed, and the coordinator's decisions are the last row of `evidence/coordination-log.md`. The reducer (`core/`) and the oracle (`tests/oracle/`) were written from this text separately; `npm run fv04:diff` is their comparison. Every v3.3 rule not named here stands.

| Defect | Finding | Change | Where |
|---|---|---|---|
| D094 | a verdict about one candidate carried over to any later attempt of the same node, so a rebased candidate integrated on a judgment of the stale one (S08) | `Judgment` gains `attempt?: AttemptId`, the work attempt it is about. The named attempt must exist (rule 8, `unknown_ref`). `integrate` gains one last precondition: every required slot has an applicable `accept` that names the integrated attempt, else `missing_required_slot`. A `reject` or `uncertain` still vetoes whatever attempt it names (I04.3 is unchanged). The basis cites the smallest-ID applicable `accept` that names the attempt. `commit` ignores `attempt`. The `verify` row asks for a judgment of each integrable attempt of a workspace-writing node, and the `integrate` row of the halt frontier needs a bound `accept` for some integrable attempt. New state clause I10.6 and guard `attempt-judged` | §6, §8.1 rule 8, §8.2 `integrate`, §8.4, §10; I10.6 |
| D095 | rule 7 let a queued or waiting actor author any agent event, so the slot bound bounded `dispatch` and not work (S09j, S09e) | rule 7: the sender's status must be `running`, else `agent_not_active`, at the position of the old status test. Two checks that this makes unreachable are deleted: `yield`'s sender-running test and D064's rule on a waiting sender's `ackSteering`. A waiting actor leaves through `dispatch` or the controller's `fail`. New transition clause I03.T2 and guard `sender-running` | §8.1 rule 7, §8.2 `yield` and `ackSteering` rows, §15; I03.T2 |
| D096 | I13.4 counted a workspace version no node attempt produced, the untouched seed head included, as independent evidence (probe4: 7 of 8 infeasible worlds close with one scripted human accept) | I13.4 narrows: a basis judgment of a valid accepted DAG `d@v` must cite version k >= 2 of a Workspace that an integration produced for a node of `d@v`, or of any revision of a DAG that `d@v` delegates to, transitively. The seed head and every other-artifact version stop counting. Guard `evidence-produced` | §6, §8.2 `commit`, §8.4 halt frontier; I13.4 |

v3.4 has 82 clauses (67 state, 12 transition, 2 deferred, 1 assumption) and 40 guards. The residual of D096, a single human accept that closes an impossible world which did produce a workspace version, and the veto that outlives its candidate (a `reject` of a candidate stays a veto for the contract version, so a rebased candidate after a reject needs a new contract version or a replan, as before), are in §18.

### v3.3 (2026-12-07, FV04 differential resolution)

Each row was logged in `evidence/defects.md` before anything changed. The oracle (`tests/oracle/`, written from this text and importing no core code) now agrees with the reducer on every event of every corpus: `evidence/FV04/differential.md`. No clause was weakened (`npm run weaken -- --check`: every pattern still applies once).

| Defect | Finding | Change | Where |
|---|---|---|---|
| D067 | the oracle sent a failed or queued-cancelled child's parent nothing | text only: `fail` and the `cancel` of a queued actor emit `wake` with reason `return` (the effect enum has no better one); the messages are kind `return` and `cancel` | `fail`, `cancel` rows, §10 |
| D068 | §7 ("the same step emits `halted`") against §10 and I08.T2 ("a rejected event neither adds nor removes effects") | the `halted` effect of a *rejected or duplicate* step that exhausts fuel is in that step's `effects` and log entry and is not added to `pendingEffects`; `state.halt` is the durable record. An accepted step that exhausts fuel pends it as before | §7 Fuel, §10 |
| D069, D071, D072 | v3.2 rules the oracle lacked | none (the v3.2 text stands); an assignment node is scope-checked, not Ref-checked, so an unknown node ID in `requestSpawn` is `role_not_permitted`, never `unknown_ref` | `requestSpawn` row |
| D073 | the retry key | `(DAG id, node, contract version)`, never the DAG revision, so a replan does not reset the bound (I11.2 has always counted this way) | §7 Retry bound |
| D074 | a non-reviewer agent's judgment | `self_judgment` (rule 5 comes first and the sender has no stamped key) | §8.1 rule 5 |
| D075 | one key under two assessor classes | `seed` rejects it: the `reviewer`, `verifier` and `human` key lists are pairwise disjoint, else `malformed_payload` | `seed` row |
| D076 | five unwritten readings | `settle` of a reservation with no attempt (a queued actor cancelled before dispatch) charges 0 and refunds `held`; `fail` of a settled reservation is `duplicate_return`; `yield.awaiting` is advisory (the precondition is an active child or an undelivered message); `deliver` carries no epoch, so a steered actor learns its new epoch only from state; a node may re-pin an older version of its own sheet (§18) | `settle`, `fail`, `yield` rows, §18 |
| D077 | a replan could swap a node's sheet for a weaker new one (§6.1 said "stable across revisions" with no precondition) | a node of the previous revision keeps its `results` sheet: else `weakens_criteria`, after the identity checks and before the budget checks, in `proposePlan` and in the DAG branch of `refine` | `proposePlan`, `refine` rows |

| D080 | a late reject or uncertain on an accepted subject was refused in `recordJudgment` only, so a reviewer's `submitReturn` or the human's `submitFeedback` answer left a state that violates I04.3 (found by S07b) | the D061 rule applies to every channel that records a judgment: `recordJudgment`, each judgment of a reviewer's `submitReturn`, each answer of `submitFeedback`; `invalid_lifecycle`, guard `veto` | `submitReturn`, `submitFeedback` rows, note on `recordJudgment` |
| D081 | "keeps required slots" was undefined in the `refine` row; the I05.1 predicate defines it | the same slot ID, kind, `required` flag and exactly the same key list, both ways (an added alternative key weakens a required slot) | `refine` row |
| D082 | `deliver` and `cancelActor` tokens for an actor that is no longer active could never be answered and blocked every quiet halt (found by S08 and S09c) | every effect addressed to an actor (`wake`, `deliver`, `cancelActor`, `dispatchTurn`) is drained at once when that actor is no longer active (queued, running or waiting) | §10 |

Everything else the early differential flagged (the `halt` brackets, `due`, the pre-seed fuel charge) was oracle drift against text that v3.2 already contains.

### v3.2 (2026-12-07, FV02 implementation)

Each row was logged in `evidence/defects.md` before the reducer diverged from the text. The reducer is `core/`; the unit fixtures are `tests/core-cases*.ts`. The one predicate change is D057. No clause was weakened (`npm run weaken -- --check`: every pattern still applies once).

| Defect | Finding | Change | Where |
|---|---|---|---|
| D044 | no initial state | `initialState()` is unseeded with `fuel = {MAX_SAFE_INTEGER, MAX_SAFE_INTEGER}`. Pre-seed events charge `FUEL_COST` like any event, so a `not_seeded` entry and the seed step both satisfy I11.T1, I11.1 and I11.3. The seed sets `fuel.initial = payload.fuel` and `remaining = initial − Σ log fuel`, and a seed that would leave it negative is `malformed_payload` | §8.1 rules 3–4, §8.6 |
| D045 | `ReviewItem.due` has no rule | `due` is the least `budget.deadline` among the checkpoint's covered nodes, the DAG's `budget.deadline` when it covers none | §8.2 `seed`, `proposePlan`, `tick`; §8.6 |
| D046 | `NodeStatus` and the Results view have no rule | New §8.6 | §8.6 |
| D047 | `fail` records an attempt with no ID | The attempt of `fail` event `ev:x` is `at:ev:x` | §8.1 "Minted IDs", `fail` row |
| D048 | `falsify` "not already falsified" vs I08.T1 | Subject not already invalid, `invalid_lifecycle` | `falsify` row |
| D049 | `integrate` with aggregate `reject` unstated | Records the rejection as `commit` does: standing invalid `rejected`, no head change, no integration record | `integrate` row |
| D050 | a new Problem with cause `seed` or `induced` | Must be `motivated`, else `malformed_payload`; induced Problems arrive only through `decompose` | `proposeProblem` row |
| D051 | `refine` bypasses `integrate` and `proposePlan` | Refining a Workspace is `role_not_permitted`; refining a DAG runs `proposePlan`'s structural checks and reasons | `refine` row |
| D052 | `artifacts: AnyArtifact[]` admits Workspace, DAG, Spec | `checkpoint` and `submitReturn` artifacts must be `other`, else `malformed_payload` | `checkpoint`, `submitReturn` rows |
| D053 | a new logical DAG's workspace has no head | The Workspace's `head` must be an existing snapshot (a fork of the parent's), else `unknown_ref` | `proposePlan` row |
| D054 | `tick` clock: `to` vs `at` | `tick` sets `clock = to` | `tick` row |
| D055 | verifier key not listed under `verifier` | Stamp mismatch, `self_judgment` | `recordJudgment` note, §6 |
| D056 | "scope" undefined | A sender's scope DAGs are its `assignment.dag.id` plus the `childDag` of each node of that DAG's current revision. A node spawned or planned must belong to the current revision of a scope DAG (`requestSpawn`, else `role_not_permitted`), and a `proposePlan` of an existing DAG needs it in scope | `proposePlan`, `requestSpawn` rows |
| D057 | I09.7 and `rootDagId` read `log[0]` as the seed | Both read the first accepted seed entry. `contract/invariants.ts` changed on those two lines only; with an accepted seed first the reads are identical | `contract/invariants.ts` |

| D061 | late veto on an accepted subject breaks I04.3 | `recordJudgment` of an applicable reject or uncertain on a required slot, under the basis contract of a valid accepted subject, is `invalid_lifecycle` (guard `veto`) | `recordJudgment` note |
| D062 | `fail` leaves a waiting parent with nothing to wait for (I12.4) | `fail` sends the parent a `return` message and a `wake`, as `submitReturn` does | `fail` row, §10 |
| D063 | `cancel` of a queued child, same | `cancel` of a queued actor with a parent sends the parent a `cancel` message and a `wake` | `cancel` row, §10 |
| D064 | an ack by a waiting actor, same | An ack that would leave a waiting sender with no active child and no other undelivered message is `invalid_lifecycle` | `ackSteering` row |
| D065 | a seed with `maxRetries: 0` breaks I11.2 | `policy.maxRetries ≥ 1`, else `malformed_payload` (the root's own work reservation counts) | `seed` row |
| D066 | round-5 F1 wording | "once a workspace-writing node's work has completed" and "steering reaches only an active actor" become "once its sheet is refined" in §4, §6, §18, the D039 row and A15 | §4, §6, §18; A15 |

Findings left open, not changed: D058 (I05.3 cannot see self-acceptance of a node accepted by `commit`, so the `no-self-acceptance` mutant survives every predicate), D059 and D060 (dead checks, §18).

**Implementation choices.** Rules the reducer applies that the contract leaves open. They bind no clause, so each is a choice FV03's oracle may make differently, and a difference is a finding to reconcile.

| Choice | Where |
|---|---|
| A newer `actor.epoch` than the actor's (never issued) is accepted; only an older one is `stale_epoch`. Its attempt is `work` with that epoch, so an `integrate` of it is `stale_epoch` | §8.1 rule 7, `integrate` |
| `checkpoint` replaces the review item's `evidence` with the payload's; status `collecting` | `checkpoint` |
| `submitReturn` and `checkpoint` snapshots must also name the DAG's workspace (`snapshot_lineage`); a candidate snapshot's `attempt` must be the return's attempt (`malformed_payload`) | `submitReturn`, `checkpoint` |
| `reviews` on a non-reviewer, a duplicate question in `submitFeedback`, and a new question that is not `open` are `malformed_payload` | `requestSpawn`, `submitFeedback`, `raiseQuestion` |
| A second delegating node for one child DAG is `delegation_cycle`; a `proposePlan` sheet must be new (v1, unused ID) and every node sheet of a new logical DAG must be new | `proposePlan` |
| The unresolved reason is the first of `missing_required_slot`, `required_uncertain`, `required_unqualified` that any required slot shows; among equal judgments the smallest ID is cited | `commit`, `integrate`, §6 |
| `fail` of a `cancelRequested` or `cancelled` actor leaves it `cancelled`; `cancel` flags and emits `cancelActor` once per actor | `fail`, `cancel` |
| The review item an event creates is `rq:d@v/cp`; a reserve-sourced reservation has no `parent`; a minted Workspace or Trust Log version records no standing; the Trust Log versioned is the seed's | §8.1, `qualify`, `integrate` |
| `tick` makes planned or collecting items due at `due ≤ to` `ready` and emits no `wake` | `tick` |
| The boundary parser rejects unknown object keys, non-integer or negative amounts, and any `at` that is not a non-negative integer | §8.1 rule 5 |
| `select` ranks by recorded score (unscored below scored), then a due review, then `unblocks`, then candidate ID; candidates are `cand:<op>:<subjectKey>`, `/<slot>` appended for `verify` and `review` | §2, §8.4 |

### v3.1 (2026-12-07, G0 round-4 revision)

Each round-4 finding was logged in `evidence/defects.md` (D039–D042) before it was fixed. Probes N-C and N-B are regressions in `tests/fv01-g0r4-regressions.test.ts`. v3.1 changes no shape, so the file name and `CONTRACT_VERSION` stay `v3`.

| Defect | Finding | Change | Where |
|---|---|---|---|
| D039 | B1 (r4) | Fix 1 of the review: the row now matches the halt frontier. `integrate` requires the attempt's contract to be the sheet's current version (`stale_contract`), right after the judged-contract check. I06.T1 flags an `integrate` whose attempt contract differs from `basis.contract` (weakenings Y01, Y02). Once a workspace-writing node's sheet is refined, a strengthened contract clears a veto only through a replan, because a new spawn pins `node.contract` (wording corrected in v3.2, D066) | §4, §6, §8.2 `integrate`, §8.4; I06.T1; A15 |
| D040 | N1 | Kept the rule and disclosed it. An orchestrator's `refine` of an executor's output leaves the logical artifact uncommittable unless the orchestrator's own completed work return lists it | §6.1, §18 |
| D041 | N2 | "An orchestrator's assumption" is reworded as "an artifact whose author has no completed work attempt listing it" | §6.1, §18 |
| D042 | N3 | The `integrate` row checks "not invalid, not already valid accepted" before node currency, as `commit` does, so both rows give `invalid_lifecycle` for the same invalid node | §8.2 `integrate` |

### v3 (2026-12-07, G0 round-3 revision)

Each round-3 finding in scope was logged in `evidence/defects.md` (D029–D036) before it was fixed. Each round-3 probe is a regression in `tests/fv01-g0r3-regressions.test.ts`, and each of the reviewer's appendix probes, rerun unchanged, flags every blocking trace it printed as `[]`.

| Defect | Finding | Change | Where |
|---|---|---|---|
| D029 | B1 | New §6.1 and `sheetOf` give one rule for every subject kind. A node is judged by its own `results` sheet and a DAG version by its aggregate sheet. An `other` artifact version is judged by the sheet of the node its author worked on: the author's own completed work attempt must list the artifact in `outputRefs`. No other subject has a sheet. `commit`, `integrate` and `recordJudgment` reject any sheet other than `sheetOf(subject)` with `malformed_payload`. Artifact outputs are committable. The `integrate` frontier row and `haltFrontier` list the latest version of each `other` artifact that has a sheet, and `extract` is reachable (S05) | §6.1, §8.2, §8.4; `sheetOf`, `haltFrontier` |
| D038 | self-check | The producer is the authoring agent's attempt, not any attempt that lists the artifact, so a parent's later relisting cannot change an accepted artifact's sheet | §6.1; `sheetOf` |
| D030 | B1 (P1) | I06.3 requires `basis.contract.id = sheetOf(subject)` for every valid accepted subject and flags one with no sheet. That makes I13.4's aggregate-sheet half redundant, so it is deleted | I06.3, I13.4 |
| D031 | B2 | `integrate` runs `commit`'s checks, in `commit`'s order and with its reasons: subject not invalid, not already valid accepted, sheet is the node's, contract current, dependencies, child DAG. I06.T1 flags a newly accepted standing that was invalid in the pre-state | §8.2 `integrate`; I06.T1 |
| D032 | N2 | "A workspace-writing node accepts only through `integrate`" is now a `commit` precondition (`invalid_lifecycle`). New state clause I10.5: a valid accepted node with `allowedWrites` names an integration | §8.2 `commit`; I10.5 |
| D033 | N3 | `commit` and `integrate` reject a subject that is already valid accepted (`invalid_lifecycle`). I06.T1 flags a re-acceptance | §8.2; I06.T1 |
| D034 | N5 | A DAG `commit` needs an applicable required-slot accept that cites independent evidence (`missing_required_slot`). `haltFrontier` applies the same check | §8.2 `commit`; `haltFrontier` |
| D035 | §4 wording | An invalidation is permanent for the subject key, and a node key carries no contract version. So a strengthened contract version clears a veto only while the subject is unresolved. After a rejecting commit or `contract_superseded` staleness, only a new artifact version or a replan can re-accept. `commit` now requires a current subject (`stale_version`), and I06.T1 flags a subject accepted while not current. That makes the halt frontier's restriction to current revisions and latest versions exact | §4, §6, A15; I06.T1 |
| D036 | FV07 | New guard `sheet-scope`, mapped to I04 and I06 | §12; `contract/guards.ts` |

v3 does not fix the round-3 non-blocking findings outside this scope: P3 (N4), P5 and P7 (N6) and P6 (N7) still pass every predicate. `evidence/gates/carry-forward.md` assigns each one to a phase.

### v2 (2026-12-07, G0 round-2 revision)

Every round-2 finding was logged in `evidence/defects.md` before it was fixed. Each round-2 probe is a regression in `tests/fv01-g0r2-regressions.test.ts`, and the reviewer's `probe-r2.mts`, rerun unchanged, flags every trace it printed as `[]`.

| Defect | Finding | Change | Where |
|---|---|---|---|
| D013 | B1 | The §8.4 shortcut is deleted. Halt legality uses the **halt frontier**: the candidates some sender can send now with a payload built from state. Both frontier-reading halt reasons need no active actor, so every agent-sent row drops out, and root-sent rows need the human's payload. What remains is the `verify` and `integrate` rows, executable as `haltFrontier`. `no_legal_action` and `blocked_on_human` need no active actor, no pending effect other than `halted`, an empty halt frontier, and respectively no open question or one. The S01 witness gains the test runner's judgment and raises its question on the item its checkpoint opened, and §8.5 works through it | §8.2 `halt`, §8.4, §8.5; `haltFrontier`, `haltReasonHolds`; `tests/fv01-witness.test.ts` |
| D014 | B2 | `policy.assessorKeys` lists which keys each assessor class may carry. A reviewer's key is fixed at spawn (`reviews.key`). New state clause I05.6 binds every judgment's key to its assessor. New transition clause I05.T2 stamps a judgment's assessor and key from the event actor. New guard `assessor-stamp` | §3, §6, §8.1, §8.2; I05.6, I05.T2 |
| D015 | B3 | A falsification cites one `invalidated_assumption` finding on the exact subject inside an authority judgment (`cause.finding`, payload `finding: FindingRef`). The `target.tests` route alone no longer suffices. The fixture `j:test` carries the finding | §8.2 `falsify`; I07.2 |
| D016 | N1 | I06.T1 runs on every standing a step newly accepts and requires a `commit` or `integrate` whose ID is `basis.event` | §4; I06.T1 |
| D017 | N2 | New transition clause I11.T3. An accepted `halt`'s reason holds in the pre-state, before `clock = at`. The step changes nothing protected except `clock` and its one `halted` effect | §8.1, §8.2 `halt`; I11.T3 |
| D018 | N3 | A Spec's selected Ideas and assumptions are premises (validity only) | §5; `premises`; A26 |
| D019 | N4 | Qualify and revoke support must be authoritative. A cited judgment is an accept under an existing, unrevoked qualification of its own key. A cited ref has standing `authorized` or `accepted` and is not invalid | §8.2; I05.4, I05.5; A15 |
| D020 | N5 | G01.2 requires a halt whose reason holds. A stop without a halt is never honest | §11.1; `g01` |
| D021 | N6 | Every reason comes from a written precondition, and every precondition names one. `history_rewrite` is deleted. `revoked_qualification` is `revoke` of a revoked qualification. `reserve_protected` is a seed whose reserve is below `reviewReserveMin`. `REASON_CLASS` is a runtime table, and a test checks every reason appears in §7–§8 | §7, §8, §9; `contract/rejection.ts` |
| D022 | N7 | `basis.deps` equals the validity edges plus, for a delegating node, exactly one child-aggregate key (I06.4). A staleness cause must be one of those keys (I07.1), so a padded basis cannot over-invalidate | §4, §5; I06.4, I07.1 |
| D023 | N8 | One violating example for each surviving round-2 weakening. `npm run weaken` runs the reviewer's R01–R16 and 53 new V-weakenings of v2 code. Three conjuncts that v2 made redundant were deleted rather than left as equivalent mutants: I07.2 `authority.length > 0` (R10 is ported), the I05.4 "cited judgments exist" check (N22 is dropped) and the I05.6 judgment-level reviewer-table check | `scripts/weaken.mjs` |
| D024 | item 15 | New clause I09.7 conserves the reserve and checks the seeded floor | §7; I09.7 |
| D025 | item 16 | I11.2 counts open work reservations without an attempt | §7; I11.2 |
| D026 | item 17 | I13.4 accepts only a workspace or `other` artifact version that no node attempt produced as independent evidence | §6; I13.4 |
| D027 | item 18 | New clauses I03.7 (Spec and DAG versions are authored by seed, root or an orchestrator) and I09.8 (a settled reservation's actor is not active) | I03.7, I09.8 |

Round-1 deferred items 15–18 have all landed, so §18 no longer defers any review item.

### v1 (2026-12-07, G0 revision)

Blocking fixes, each logged as a defect before it was fixed:

| Defect | Change | Where |
|---|---|---|
| D007 | Halt is terminal and honest. New I11.T2 (after halt: never accepted, fuel 0, `halt` unchanged), I11.6 (`halt` is set exactly by the halting log entry; nothing is accepted after it), I11.7 (the reason holds, `haltReasonHolds`). The `halt` reasons in §8.2 are now exact predicates. Guards `halt-terminal`, `honest-halt` | §7, §8.2 `halt`, §11; `contract/invariants.ts` |
| D008 | `ScenarioRun` has no self-reported `outcome`. G01 reads the outcome off `final` (`reached`); an infeasible world must never accept its root DAG and must stop with a reason that holds | §11.1; `contract/scenario.ts` |
| D009 | Premises: a node depends on the Idea it realizes (validity only), a DAG on its target Spec (validity and currency). Both go in `basis.deps` (I06.4) and are checked (I06.1, I06.T1). Invalidation cascades to every recorded standing, Ideas included (I07.5), and a new record may not depend on an invalid subject (common precondition 9). An Idea revision supersedes nothing | §4, §5, §8.1; A26 |
| D010 | `falsify` needs an experiment that tests the subject or a finding on it, and required-slot accepts as authority (I07.2). `qualify` and `revoke` cite evidence or judgments, none by the key itself (I05.4, I05.5). A15 restated. Guards `falsify-authority`, `trust-evidence` | §6, §8.2; A15 |
| D011 | Authorship is stamped from the event actor: a payload `authoredBy` or `grantedBy` that differs is `malformed_payload` (I05.T1). "Unless root" means the actor is root. Guard `author-stamp` | §8.1, §8.2 |

Non-blocking changes from the review: violating examples for every conjunct the review's weakening script showed untested, plus `scripts/weaken.mjs` (`npm run weaken`), which must turn the suite red for every weakening; `Step`, `StepResult`, `MakeStep` moved to `contract/step.ts`; frontier rules (§8.4); per-kind precondition order (§8.1); effect emission and draining (§10); A13 relabelled as a weakening, currency and supersession scoped so old-revision acceptances really survive a replan (D012, a v0 contradiction found while checking this), and G03.4 added; I06 added to the `invalidation` guard and the I05 mutant mapped to `integration-base` and `required-verifier`; R9 discloses `allowedEffects`; rankings are not replayable (§2). Deferred items are in §18.

## 1. Files

| File | Holds |
|---|---|
| `contract/ids.ts` | Prefixed ID types (`p:`, `i:`, `dag:`, `ag:` and so on), `Ref`, `ContentToken`, `WriteKey`, `SubjectKey` |
| `contract/records.ts` | The four primitives, the five artifacts, supporting records, `Standing`, `AcceptanceBasis` |
| `contract/state.ts` | `State`, `Budget`, `Fuel`, `AuthorityPolicy`, `LogEntry`, `HaltReason`, `ProtectedState` |
| `contract/events.ts` | `Event` (28 kinds), `ADAPTER_COMMANDS`, `EVENT_FAMILIES`, `AUTHORS`, `AGENT_ROLES`, `FUEL_COST` |
| `contract/effects.ts` | `Effect` intents |
| `contract/rejection.ts` | `FailureClass`, `REASON_CLASS` (runtime reason → class table), `RejectionReason`, `Rejection` (reason → class fixed by type) |
| `contract/candidate.ts` | `Candidate`, `RecordedScores`, `Scope`, `ResultsView`, `NodeStatus`, `CoverageTag` |
| `contract/invariants.ts` | Clause catalogue `CLAUSES`, `invariantViolations(s)`, `transitionViolations(prev, next)`, `subjectKey`, `canonical`, `protectedState`, `structuralDeps`, `premises`, `sheetOf`, `haltFrontier`, `haltReasonHolds`, `rootDagAccepted` |
| `contract/scenario.ts` | `reached`, `g01`, `g02`, `g03` over `ScenarioRun` |
| `contract/guards.ts` | `GuardId`, `GUARD_INVARIANTS`, `SUBSTITUTIONS`, `REQUIRED_MUTANTS` |
| `contract/step.ts` | `Step`, `StepResult`, `MakeStep`: the reducer's type, so `sim/` can type the injected reducer without importing `core/` |
| `core/` | The reducer (FV02): `step.ts` exports `makeStep`, `step`, `initialState`, `deriveFrontier`, `isLegal`, `select`, `projectResults`, `haltFrontier`, `fold` and the replay functions; `schema.ts` is the boundary parser; `model.ts` the core's own `sheetOf`, aggregation and validity edges; `halt.ts`, `frontier.ts`, `project.ts`, `replay.ts`, `canonical.ts` (pure SHA-256) and the handlers `h-*.ts`. It imports `contract/` with `import type` only |

## 2. Signatures

```ts
type StepResult = { state: State; effects: readonly Effect[]; rejection?: Rejection }   // contract/step.ts
type Step = (s: State, e: Event) => StepResult
const makeStep: (disabled: ReadonlySet<GuardId>) => Step                              // type MakeStep
const step = makeStep(new Set())
function initialState(): State                                                   // core/engine.ts, §8.6
function deriveFrontier(s: State): Candidate[]
function isLegal(s: State, c: Candidate): boolean
function select(s: State, scores: RecordedScores): Candidate | undefined
function projectResults(s: State, scope: Scope): ResultsView
function invariantViolations(s: State): Violation[]          // contract/invariants.ts
function transitionViolations(prev: State, next: State): Violation[]
function sheetOf(s: State, subject: Subject): SheetId | undefined   // §6.1
function haltFrontier(s: State): string[]                     // candidate IDs, §8.4
function haltReasonHolds(s: State, reason?: HaltReason): boolean
function reached(final: State, o: TerminalOutcome): boolean     // contract/scenario.ts
```

No signature takes prose. Every free-text field is a `ContentToken` (`tok:…`). No precondition, guard, frontier rule or projection reads a token's text. A few plain `string` fields are identifiers compared by exact equality only, never parsed: `QualificationKey.assessor` and `scopeTag`, `Snapshot.fingerprint`, `WriteKey`, `Assessor.id` (external), `EvidenceRequirement.id` and the verifier actor `id`. Decisions key only on enums, IDs, `Ref`s and integers. Semantic choices (diagnoses, verdicts, rankings, plans, findings) arrive only as recorded event payloads. `select` ranks by `RecordedScores` from the mock Neon, then review-deadline priority, then `unblocks`, then candidate ID as a stable tie-break. No event kind carries `RecordedScores`: the log records only the event the selection leads to (for example the `requestSpawn`), so `select` itself cannot be replayed from the log. Replay determinism (I08.D1) is about `step`, not `select`.

## 3. State root

`State` is one immutable JSON value. All maps are keyed by stable ID.

| Field | Meaning |
|---|---|
| `contract`, `seeded`, `clock` | Contract version `"v3"`, seed done, virtual time (non-decreasing) |
| `fuel` | `{initial, remaining}` step fuel |
| `budget` | `{initial, free, reserve, spent}` integer compute units |
| `slots` | `{capacity, holders}` worker slots; holders are the running actors |
| `policy` | Seeded authority table, `maxRetries`, `maxDepth`, `reviewReserveMin`, `assessorKeys` (which keys each assessor class may carry, §6) |
| `problems`, `ideas` | Version arrays: element i is version i + 1 |
| `artifacts.{spec,dag,workspace,results,trust,other}` | Version arrays per artifact kind |
| `judgments` | Immutable judgments by ID |
| `standing` | Authority tier and validity per subject version, keyed by `subjectKey` |
| `sheets` | Per Results Sheet: append-only `attempts` and `judgments` |
| `snapshots`, `integrations` | Mock workspace snapshots and the integrations that advanced a head |
| `qualifications`, `revocations` | Trust Log records |
| `agents`, `mailboxes`, `reservations`, `attempts` | Actor tree, messages, escrow, attempt history |
| `reviewQueue` | Review items, created when a checkpoint is planned |
| `log` | Every processed event with its disposition, fuel charged and effects |
| `pendingEffects` | Effect tokens a log-fold restart resumes |
| `halt` | Halt reason, once halted |

The current version of an entity is the last element of its version array. Acceptance is never a pointer. It lives in `standing`. A workspace's accepted content is the `head` of its latest `Workspace` version. Provisional snapshots live in `snapshots` and become a head only through `integrate`.

**Protected state** is `State` minus `log`, `fuel` and `halt` (`protectedState`). A rejected or duplicate event leaves it unchanged, `clock` included.

## 4. Authority tiers and standing

A subject is a pinned Problem, Idea or artifact version, a node of one DAG revision (`{dag: Ref, node}`), or a judgment. `subjectKey` renders it as `problem:p:x@1`, `artifact:dag:x@2`, `node:dag:x@2/n:a` or `judgment:j:x`.

`Standing = {subject, tier, basis?, invalid?}` with three tiers:

| Tier | Reached by | Permits |
|---|---|---|
| `proposed` | Any accepted proposal event | Being referenced by later proposals |
| `authorized` | A proposal whose `policy.rules` entry grants `authorized` for that role and command, or a seed artifact | Reversible experimentation: dispatch work that reads it, write provisional snapshots |
| `accepted` | `commit` or `integrate` only, on a current subject that is neither invalid nor already valid accepted, with a basis whose `event` is that event's ID (I06.T1) | Dependents may rely on it; a workspace head may advance |

No policy rule grants `accepted`. A provisional child return never implies parent acceptance. `invalid = {kind, cause, event}` marks a version `rejected`, `stale` or `falsified`. An invalidation is permanent for that subject key. No event clears it (I08.T1), and `commit` and `integrate` reject an invalid subject (`invalid_lifecycle`, I06.T1). A subject key names a version but no contract version, so a new contract version never re-accepts an invalidated subject (v3, D035). Re-verification after an invalidation needs a new subject: a new artifact version, or for a node, the same node in a new DAG revision (replan). A strengthened contract version helps only while the subject is unresolved, before any commit has recorded a rejection (§6, A15). For a workspace-writing node whose sheet is refined it also needs a replan: `integrate` needs a work attempt under the current contract and a new spawn pins `node.contract` (v3.1, D039; wording corrected in v3.2, D066). Identical content does not restore authority.

`AcceptanceBasis` pins, at commit time: the contract version, one judgment per required slot (for a node accepted by `integrate`, each naming the integrated attempt, I10.6), the validity dependencies (`deps`, as subject keys: acceptance dependencies and premises, §5), the qualifications used, and for nodes the integration, epoch and base snapshot. `deps` equals the validity edges plus, for a delegating node, exactly one child-DAG aggregate key, and nothing else (I06.4). The reducer therefore never chooses what can go stale.

## 5. Version and staleness semantics

- A new version appends to its array with `v = latest + 1` and `previous` pointing at `v − 1`. Anything else is rejected `stale_version`.
- Topology uses stable IDs (`Idea.subproblems`, `DagNode.results`, `DagContent.workspace`). Reads and verification use pinned `Ref`s (`Idea.problem`, `DagNode.contract`, `Reservation.contract`, `Judgment.contract`).
- A subject's validity dependencies come in two classes (`structuralDeps` and `premises` in `contract/invariants.ts`). `basis.deps` lists exactly these, plus a delegating node's child aggregate (I06.4). Incidental reads are not dependencies.
  - **Acceptance dependencies** must be valid and accepted: an artifact's `dependsOn`; an Idea's `problem`, `deps` and `reuses`; a node's prerequisites in the same revision and, when it delegates, its child DAG's aggregate (I12.2).
  - **Premises** must not be invalid, transitively through their own dependencies, but need no acceptance: a node's `idea`, a DAG's `targetSpec`, and a Spec's `selected` Ideas and `assumptions` (v2, D018). A DAG's Spec premise must also be current: a new Spec version supersedes the DAGs that target it (parent §7.2 "re-evaluate against the new version"). An Idea premise need not be current, nor need a Spec's assumptions: an Idea revision (iterate, decompose) refines the hypothesis, and the plan keeps the version it pinned until that version is invalidated. Falsifying the root Idea therefore invalidates the Spec that selects it and, through the target Spec, every DAG that targets it (parent §7.1, §7.2).
- **Currency.** While a subject is itself current, its dependencies must be current too, except an Idea premise (I06.1). A subject that is no longer current, such as every node of a replanned DAG revision, keeps its acceptance as history even though its dependencies were superseded with it.
- **Supersession** (a new version of X) marks stale exactly the valid accepted *current* subjects whose `basis.deps` contain the old version of X as an acceptance dependency or a DAG's Spec premise (`cause: superseded`). A `dependency` or `superseded` cause must be one of the subject's validity edges or its child aggregate (I07.1). An Idea revision supersedes nothing that realizes the old version, and a node is never marked stale for the supersession of a node in its own DAG revision (both I07.1). A new contract version marks stale exactly the subjects whose `basis.contract` is the old version (`cause: contract_superseded`). Staleness cascades through `basis.deps`.
- **Invalidation** (falsify, required reject, revocation) marks the subject, then cascades stale (`cause: dependency`) to every subject with a standing whose validity dependencies include an invalid subject: through `basis.deps` for an accepted subject, through its structural dependencies and premises for one without a basis (an Idea whose `deps` include a falsified assumption goes stale). Revocation cascades through `basis.qualifications` (`cause: revocation`). Nothing outside a subject's dependencies becomes stale (I07.1), and nothing inside them stays valid (I07.5). This is the S05 rule: old work goes stale selectively.
- Replanning creates a DAG revision. Nodes of the new revision start `proposed`. Acceptances on the old revision stay valid as history, but nothing current may depend on them (I06.1). v3, like v2, does not carry node acceptance across revisions and has no revalidation event (A13, a disclosed weakening). G03.4 checks that old-revision acceptances survive a replan.

## 6. Verifier-slot aggregation

A Results Sheet contract (`ResultsArtifact` version) has `slots: VerifierSlot[]`. Each slot is `required` or optional and lists the exact `QualificationKey`s that may fill it. More than one key means the contract explicitly permits alternatives.

A judgment is **applicable** to a slot when its `assessorKey` exactly equals a key the slot lists, its `qualification` exists with that same key, and that qualification is not revoked. A judgment by the subject's own author (artifact author, or the agent of a work attempt on the node under that contract) never counts (`no-self-acceptance`).

**Assessor binding (v2, D014).** Every judgment's `assessorKey` belongs to its assessor (I05.6), and the reducer stamps both from the event actor (I05.T2). `policy.assessorKeys` lists, per assessor class, the keys that class may carry: `reviewer`, `verifier` and `human`. Identity strings are compared exactly and never parsed.

| Assessor (stamped from the actor) | Key it may carry |
|---|---|
| `{agent: a}` for a reviewer agent `a` | `a.reviews.key`. This key is fixed at spawn by `requestSpawn` and listed under `reviewer`. The judgment is on `a.reviews.target` |
| `{external, test-runner, id}` for a verifier actor `{id, key}` | The actor's `key`, listed under `verifier`. A `fixture` source uses the `verifier` list too |
| `{external, human, id: "root"}` for the root actor | A key listed under `human` |

A Codex reviewer therefore cannot fill a deterministic slot with the test runner's key or a human slot with the human key, because neither key is its spawn-fixed key.

For a subject under the sheet's current contract version, each required slot's verdict is computed over all applicable judgments for (subject, contract version, slot):

1. Any applicable `reject` gives `reject`.
2. Otherwise any applicable `uncertain` gives `uncertain`.
3. Otherwise any applicable `accept` gives `accept`.
4. Otherwise the slot is `missing`, or `unqualified` when only inapplicable judgments exist.

The subject aggregate is `accept` when the contract has at least one required slot and every required slot is `accept`. It is `reject` when any required slot is `reject`. Otherwise it is `unresolved`. An empty contract never accepts. Optional slots never change the aggregate. `confidence` is never read. A veto stands for that contract version. Clearing it needs a strengthened contract version or a revocation of the vetoing qualification, and a revocation must cite evidence or judgments, none by the revoked key (I05.5, A15). Either one clears a veto only while the subject is unresolved. Once a `commit` records the `reject`, that subject version is invalid for good (§4). For a workspace-writing node, a strengthened contract clears the veto only through a replan, because `integrate` needs a work attempt under the current contract and a new spawn pins `node.contract` (§4, v3.1, D039, v3.2, D066).

**Attempt binding (v3.4, D094).** A judgment may name the work attempt it is about (`Judgment.attempt`), and the attempt must exist when the judgment is recorded (§8.1 rule 8). The verdict rules above stay as written for `commit`, which ignores `attempt`: a node accepted by `commit` has no workspace candidate, and a DAG or an artifact has no attempt. `integrate` of attempt `a` adds one condition after the aggregate is `accept`: every required slot has an applicable `accept` that names `a`. An `accept` of another attempt, or one that names none, is still an accept of the subject, but it does not support this integration. A `reject` or `uncertain` vetoes whatever attempt it names, so a veto is about the contract version, as before (I04.3, A15). The basis cites, for each required slot, the smallest-ID applicable `accept` that names `a`. A verdict about one candidate therefore never carries over to a rebased one, and a rebased candidate needs its own verification.

A DAG aggregate sheet is its own contract (§6.1, I06.3). Accepting a DAG `d@v` needs a judgment on the DAG subject whose evidence includes a *produced workspace version* (I13.4): version k >= 2 of a Workspace such that the integration that made it (`integration.resultVersion = k`) is of a node of `d@v`, or of a node of any revision of a DAG that `d@v` delegates to, followed through `childDag` transitively. Version 1 of a Workspace is its seed head (or the fork a new logical DAG starts from), which no integration made, so it is never evidence. Other-artifact versions are not evidence either. The Spec, the DAG, sheets, Trust Logs, Problems and Ideas are not evidence. Node pass counts never accept a DAG, and one produced version does not say that the nodes were accepted (D078, D088, §18).

### 6.1 Which sheet judges a subject (v3, D029)

`sheetOf(s, subject)` in `contract/invariants.ts` is the one rule. "The sheet matches the subject" in `commit`, `integrate` and `recordJudgment` means that the payload's sheet equals `sheetOf(subject)`. For `recordJudgment`, the payload's sheet is the judgment's `contract.id`. The judged contract is that sheet's current version.

| Subject | Its sheet | That sheet's scope |
|---|---|---|
| Node `d@v/n` | `n.results` in revision `d@v`. It is stable across revisions (I02.2) | `{dag: d, node: n}` |
| DAG version `d@v` | `content.results`, the aggregate sheet | `{dag: d}` |
| `other` artifact `a@v` | The `results` sheet of its producing node: the node of the attempt of the agent that authored `a@v`, when that attempt is a completed work attempt (work reservation, `disposition: "work"`) whose `outputRefs` list some version of `a`. Otherwise `a@v` has no sheet | the producing node's `{dag, node}` |
| Problem, Idea, judgment, and Spec, Workspace, Results or Trust Log version | none | |

A subject with no sheet is never judged or committed. `recordJudgment` and `commit` reject it with `malformed_payload`, and I06.3 flags it if it is ever accepted. Consequences:

- The producer is read off the stamped, immutable `authoredBy`, and an actor has one attempt (I03.5). A parent that relists its child's output in its own return changes nothing (D038), and an executor's `refine` of its own artifact stays under the same sheet.
- An observation attempt (A14), a blocked attempt and a cancelled attempt make no output committable.
- `dependsOn` is an acceptance dependency (§5). So an artifact that depends on an artifact with no sheet, that is, an artifact whose author has no completed work attempt listing it, can never be accepted (v3.1, D041). An orchestrator's assumption is one only while the orchestrator's own completed work return does not list it. If that return lists it, the assumption is judged by the orchestrator's node's sheet. The fixture's stale `art:impl@1` acceptance, which depends on `art:assume`, is hand-built history that v3 could not produce.
- An orchestrator's `refine` of an executor's output (v3.1, D040, a recorded choice) leaves the logical artifact uncommittable for good unless the orchestrator's own completed work return lists it. The old version is no longer current (`stale_version`), and the new version's author is the orchestrator, so it has a sheet only through that return, and then it is judged by the orchestrator's node's sheet. If the old version was already accepted it stays valid, but it is not current, so `extract` stops listing it. The rule is kept on purpose: inheriting the executor's sheet through `previous` would let content the executor never returned be judged as the executor's work, and would undo the D038 author binding. FV04 S05 reports how often this happens.
- No frontier row asks for a judgment on an `other` artifact, because `verify` and `review` name node slots. Such a judgment arrives only from a verifier or root acting without a candidate (§8.4, §18).

## 7. Budget, reserve, deadline, fuel and epoch

- **Conservation.** `free + reserve + Σ held(open reservations) + Σ charged(all reservations) = initial`, and `spent = Σ charged` (I09.2, I09.3).
- **Ancestor escrow.** A root reservation draws `envelope` from `free`. A child reservation is carved from its parent's `held` (`source: "parent"`), so nesting never multiplies budget. A review reservation draws from `reserve` when `reserve ≥ envelope`, otherwise from its parent's `held`. When neither covers it, the spawn is rejected `budget_exceeded`.
- **Review reserve.** Only `purpose: "review"` reservations draw from `reserve` (I09.5). The seed sets the initial reserve, which must be at least `policy.reviewReserveMin`, otherwise the seed is rejected `reserve_protected`. The reserve is conserved: `reserve + Σ held(open) + Σ charged` over reserve-sourced reservations equals the seeded reserve (I09.7). Nothing moves reserve into `free`.
- **Settle.** Charges `attempt.actual` exactly once, refunds `held − actual` to the source (parent `held`, `free` or `reserve`), sets `held = 0` and `state = "settled"`. A second settle is rejected `reservation_settled`. All child reservations must settle first.
- **Overrun.** A return reporting `actual > held` is rejected `overrun` (protocol class). The shell then sends `fail`, which charges the full `held`. A real external overrun is an out-of-model risk.
- **Deadline.** Absolute virtual time, inherited: a child deadline is at most its parent's (I09.4). Time is never subtracted, so parallel children cannot double-count it. `tick` past a deadline cancels the actor.
- **Fuel.** Every processed event, accepted, rejected or duplicate, charges `FUEL_COST[kind]` (at least 1) while the run is not halted. When `remaining < cost` the event is rejected `fuel_exhausted` and charges all remaining fuel. Whenever a step leaves `remaining = 0`, the same step sets `halt = "fuel_exhausted"` and emits `halted` (I11.4), except an accepted `halt` that spends the last fuel: its own reason wins. After halt, events are recorded with fuel 0, are never accepted, and change nothing protected (I11.6, I11.T2). Changed inputs never refill fuel. The `halted` effect of a *rejected or duplicate* step that exhausts fuel is returned in `StepResult.effects` and in the log entry but is not added to `pendingEffects` (I08.T2 protects it, v3.3, D068); `state.halt` is the durable record, so a log-fold restart reads `halt`, not the effect. An accepted step that exhausts fuel pends `halted`.
- **Retry bound.** `requestSpawn` for a work reservation is rejected `retry_limit` when work attempts plus open work reservations without an attempt for (DAG id, node, contract version) reach `policy.maxRetries`. The key has no DAG revision, so a replan does not reset the bound (v3.3, D073). I11.2 checks the same count. A new contract version is a new bound, but fuel still bounds the total.
- **Depth.** `requestSpawn` is rejected `depth_limit` when the child would exceed `policy.maxDepth`.
- **Epoch.** Each actor has an integer `epoch`, carried in every agent event envelope. `proposeSteering` with `changes` increments the target's epoch. Agent events with an older epoch are rejected `stale_epoch`, except `submitReturn`, which is accepted as an attempt with `disposition: "observation"`: recorded evidence, never integrated or accepted (I06.T1). The parent then starts a fresh child for the new contract.
- **Worker slots.** `dispatch` moves an actor to `running` and takes a slot. `yield`, `submitReturn`, `fail` and cancellation release it. Waiting actors hold no slot but keep their reservation and their children's escrow (I12.1).

## 8. Events

Every event is `{id, at, kind, actor, payload}`. `actor` is `agent {agent, epoch}`, `controller`, `root` (human or root policy fixture), `verifier {id, key}` (external test runner) or `clock`.

### 8.1 Common preconditions

The reducer checks these, in order, before any kind-specific rule. The first failure decides the rejection.

1. `id` already in the log, under any disposition: record as `duplicate` and change nothing protected. It charges `min(FUEL_COST[kind], remaining)`, or 0 when halted. Event IDs are idempotency keys: a retry of a rejected event needs a new ID.
2. Halted: record with fuel 0, reject `halted`.
3. `fuel.remaining < FUEL_COST[kind]`: reject `fuel_exhausted`, charge all remaining fuel, set `halt`. The unseeded `initialState()` holds a placeholder fuel of `MAX_SAFE_INTEGER`, so this never fires before the seed (v3.2, D044).
4. `seed` after seeding: `already_seeded`. Any other kind before seeding: `not_seeded`, recorded and charged like any rejection. A seed replaces the placeholder: `fuel.initial = payload.fuel`, `remaining = initial − Σ log fuel`, and a seed that would leave it negative is `malformed_payload` (v3.2, D044).
5. `at < clock`: `malformed_payload`. Payload fails its schema: `malformed_payload`. A payload ID that must be new (agent, reservation, attempt, snapshot, judgment, integration, question, qualification, revocation, message) is already used: `malformed_payload`. A record in the payload whose `authoredBy` (or a qualification's `grantedBy`) differs from the actor's stamp: `malformed_payload`. The stamp is `seed` for `seed`, `root` for a root actor, `controller` for the controller, and `{agent, role}` with the sender's current role for an agent (I05.T1). The reducer stores payload records verbatim, so a stored author is always the actor's. Versions the reducer mints itself (the Trust Log version on `qualify` and `revoke`, the Workspace version on `integrate`) carry the same stamp. A judgment in the payload (`recordJudgment`, `submitReturn`, `submitFeedback`) whose `assessor` or `assessorKey` is not the actor's stamp (§6): `self_judgment` (I05.T2). An agent with no stamped key (anything but a reviewer) has no stamp to match, so any judgment it sends is `self_judgment` (v3.3, D074).
6. `actor.kind` not in `AUTHORS[kind]`: `wrong_actor_kind`.
7. Agent actor: unknown agent `unknown_ref`; status not `running` gives `agent_not_active` (v3.4, D095: before, a `queued` or `waiting` sender was also allowed, so work was not bounded by the worker slots); role not in `AGENT_ROLES[kind]` gives `role_not_permitted`; older `actor.epoch` gives `stale_epoch` (except `submitReturn`, see §7). Every agent-authored kind is covered, `cancel` and `ackSteering` included. A queued or waiting actor acts only after `dispatch` makes it `running`, and the controller's `fail` and `cancel` (of a queued actor) are how one that cannot be dispatched leaves.
8. Any `Ref` or ID in the payload that must exist does not: `unknown_ref`. A judgment's `attempt`, when present, is such an ID (v3.4, D094), whichever event carries the judgment, and it never names an attempt the same event creates.
9. A record the event would append (Problem, Idea or artifact version) whose structural dependencies or premises (§5) include a subject that is invalid, transitively: `stale_dependency`. A new subject is therefore never born depending on an invalid one, and I07.5 holds from its first standing.

**Order within a kind.** After the common checks, the kind-specific preconditions in §8.2 run left to right in the order the Preconditions column lists them, and the first failure decides the rejection. Where one check names two reasons (`a` / `b`), they apply in the order the condition names its parts. The FV03 oracle compares the rejection reason, not only its class.

An accepted event sets `clock = at`, appends to `log`, and emits effects. Kind-specific preconditions read the pre-state, before `clock = at`. A `halt` therefore cannot move the clock to its own deadline (I11.T3).

**Minted IDs.** IDs the reducer creates are derived, so FV02 and the oracle agree on them. A review item for checkpoint `cp` of DAG revision `d@v` is `rq:d@v/cp`. The attempt that `fail` event `ev:x` records is `at:ev:x` (v3.2, D047). A message created by event `ev:x` is `m:ev:x/n`, with n counting from 0 in creation order (`proposeSteering` carries its own message ID). An effect is `fx:ev:x/n`. Every other new ID (agents, reservations, attempts, snapshots, judgments, integrations) arrives in the payload and must be unused.

**Message delivery.** `dispatch` marks every undelivered non-`steer` message in the actor's mailbox `delivered`: the turn receives its inbox. A `steer` message is delivered only by the target's `ackSteering`, at a cooperative boundary.

### 8.2 Event table

Columns: who may send it, payload, kind-specific preconditions (each with its rejection reason), and the state change and effects on acceptance. The six parent adapter commands are marked ⓐ. They are agent-authored and never grant more than the policy tier.

| Kind | By | Payload | Preconditions → rejection | On acceptance |
|---|---|---|---|---|
| `seed` | root | Problem, Idea, Spec, DAG, Workspace, root snapshot, sheets, Trust Log, qualifications, policy, budget `{initial, reserve}`, fuel, slots, root agent, root envelope | All records `v = 1`, consistent IDs, root agent `queued`, fuel not below what the log already charged, `policy.maxRetries ≥ 1` (v3.2, D065), the `reviewer`, `verifier` and `human` key lists pairwise disjoint (v3.3, D075) → `malformed_payload`; reserve + envelope ≤ initial → `budget_exceeded`; reserve ≥ `policy.reviewReserveMin` → `reserve_protected` | Install records; Problem and Idea `proposed`, seed artifacts `authorized`; root reservation from `free` (deadline = the root DAG's); one review item per checkpoint (`planned`, `due` per §8.6) |
| `proposeProblem` | orchestrator, root | `problem` | Cause resolves → `unknown_ref`; `v` rule → `stale_version`; a new Problem's cause is `motivated` (induced Problems arrive only through `decompose`, I01.2) → `malformed_payload` (v3.2, D050); a revision keeps criteria unless the actor is root → `weakens_criteria` | Append version; tier per policy |
| `proposeIdea` | orchestrator, root | `idea`, evidence, reason | Problem resolves → `unknown_ref`; subproblems are Problems induced by this Idea → `malformed_payload`; every `reuses` ref is valid accepted and current → `stale_dependency`; `v` rule → `stale_version` | Append version (iterate when `v > 1`, extract/reuse when `reuses` non-empty); tier per policy |
| `selectIdea` | orchestrator, root | spec ID, next Spec version | `next.v = latest + 1` → `stale_version`; each selected Idea addresses its key's Problem → `malformed_payload` | Append Spec version (`proposed`); supersession cascade from §5 |
| `decompose` | orchestrator | Idea ref, diagnosis, evidence, induced Problems, next Idea version | Idea is current → `stale_version`; induced Problems are new, `cause.induced.by` = next Idea, and next Idea lists them → `malformed_payload` | Append Problems and Idea version; parent Problem stays unresolved. A child DAG is attached later by `proposePlan` |
| `refine` | orchestrator, executor, root | target ref, next version, evidence, reason | Target is current → `stale_version`; same ID and kind, `v + 1` → `stale_version`; Results or Problem revision keeps criteria and required slots (the same slot ID, kind, `required` flag and exactly the same keys, I05.1, v3.3, D081) unless the actor is root → `weakens_criteria`; executors refine only `other` artifacts they authored, nobody but root refines Trust Logs, nobody refines a Workspace (only `integrate` mints one, I10.1) → `role_not_permitted`; a DAG revision made by `refine` passes `proposePlan`'s structural checks, its keep-the-sheet rule included (v3.2, D051, v3.3, D077) → `prerequisite_cycle` / `delegation_cycle` / `malformed_payload` / `budget_exceeded` / `deadline_exceeds_parent` / `role_not_permitted` | Append version (`proposed`); supersession cascade; actors whose assignment contract was superseded get `cancelRequested` and `cancelActor` |
| `proposePlan` ⓐ | orchestrator | DAG version, new sheets, workspace (new logical DAG only), evidence, reason | DAG is in the sender's scope (its assigned DAG or a `childDag` of a node of it, v3.2, D056) or a new logical DAG → `role_not_permitted`; `v` rule; nodes unique, prerequisites local and acyclic → `prerequisite_cycle`; no delegation cycle → `delegation_cycle`; workspace and aggregate sheet unique to this DAG, node sheets unique, a new Workspace's `head` an existing snapshot (`unknown_ref`, v3.2, D053) → `malformed_payload`; a node of the previous revision keeps its `results` sheet (v3.3, D077) → `weakens_criteria`; Σ node compute ≤ DAG budget and DAG deadline ≤ sender deadline → `budget_exceeded` / `deadline_exceeds_parent` |  Append versions; tier per policy; one review item per checkpoint of the new revision (`rq:d@v/cp`, `due` per §8.6); dependents of the old revision go stale (`superseded`); active actors on the old revision get `cancelRequested` and `cancelActor` unless their node is canonically identical, in which case `assignment.dag` is re-pinned |
| `requestSpawn` ⓐ | orchestrator | child ID, role, assignment, review target, reservation ID, purpose, envelope, deadline, inputs, base snapshot | Child and reservation IDs new → `malformed_payload`; assignment node is in the current revision of a DAG in the sender's scope (v3.2, D056; a node ID that does not exist is a scope failure, not `unknown_ref`, v3.3) → `role_not_permitted`; `assignment.contract = node.contract` → `stale_contract`; reviewer needs `reviews`, and the reviewed actor is not the sender or its ancestor → `reviewer_write`; a reviewer's `reviews.key` is listed in `policy.assessorKeys.reviewer` → `unqualified_authority`; envelope ≤ sender `held`, or for a review the reserve or sender `held` (§7) → `budget_exceeded`; deadline ≤ sender deadline → `deadline_exceeds_parent`; depth → `depth_limit`; retries → `retry_limit`; ready inputs or a permitted draft: the node's prerequisites are valid, accepted and current, or the node's DAG revision is at least `authorized` → `stale_dependency`; the node contract has a required slot → `empty_contract` | New actor `queued`, parent = sender; reservation carved per §7; parent's `children` updated |
| `dispatch` | controller | agent | Actor `queued` or `waiting` → `invalid_lifecycle`; slot free → `no_worker_slot`; reservation open and deadline ≥ `at` → `deadline_passed` | `running`, takes a slot; non-`steer` messages marked delivered; effect `dispatchTurn` |
| `yield` | orchestrator, executor | awaiting | Sender has an active child or an undelivered message (`awaiting` is advisory and is not read, v3.3, D076) → `invalid_lifecycle`. The sender is `running` by rule 7, so "sender running" is no longer a separate check (v3.4, D095) | `waiting`, slot released |
| `checkpoint` ⓐ | orchestrator, executor | DAG ref, checkpoint ID, snapshot, artifacts, evidence | DAG is the sender's current assigned revision → `stale_version`; checkpoint covers the sender's node → `malformed_payload`; snapshot workspace is the DAG's and its parent is the reservation base → `snapshot_lineage` | Snapshot and artifacts (kind `other`, else `malformed_payload`; v3.2, D052) recorded (`proposed`, author = sender); review item `collecting` with evidence; message to parent; effects `wake` (parent) and `requestReview` |
| `reportDivergence` ⓐ | any role | finding | Sender has a parent → `invalid_lifecycle` (a root actor uses `raiseQuestion`) | Message to parent; effect `wake`. The finding is a claim and changes no standing |
| `proposeSteering` ⓐ | orchestrator | target, message ID, directive, evidence, changes | Target is the sender's child → `not_parent`; target active → `agent_not_active`; a changed contract is a newer version of the same sheet → `stale_contract` | Message to target's mailbox; with `changes`, target epoch + 1; effect `deliver` |
| `ackSteering` | any role | message | Message is an undelivered `steer` in the sender's mailbox → `invalid_lifecycle`. v3.2's D064 rule on a waiting sender is deleted: a waiting sender is refused by rule 7 (v3.4, D095) | Message `delivered = true` |
| `submitReturn` ⓐ | any role | reservation, attempt ID, outcome, outputs, observations, candidate snapshot, artifacts, actual, judgments | Reservation is the sender's and open → `reservation_settled`; no earlier attempt → `duplicate_return`; `actual ≤ held` → `overrun`; reviewer sends no snapshot or artifacts → `reviewer_write`; only reviewers send judgments, each on its `reviews.target`, under the assignment contract, never on its own work → `role_not_permitted`; each judgment's assessor is `{agent: sender}` and its key is the sender's `reviews.key` → `self_judgment`; snapshot parent = reservation base → `snapshot_lineage` | Attempt recorded (`observation` if the epoch is old); artifacts (kind `other`, v3.2, D052), snapshot and judgments recorded; attempt and judgments appended to sheet ledgers; actor `returned` (`cancelled` when `cancelRequested` and the outcome is `cancelled`), slot released; message to parent; effect `wake` |
| `recordJudgment` | verifier, root | judgment | See the note below this table | Judgment recorded and appended to its sheet ledger. Inapplicable judgments are recorded too; aggregation ignores them |
| `commit` | controller | subject, sheet | Subject not invalid → `invalid_lifecycle`; subject not already valid accepted (no re-commit, v3) → `invalid_lifecycle`; a node whose target has `allowedWrites` accepts only through `integrate` (v3) → `invalid_lifecycle`; subject current: the latest version, or a node of its DAG's current revision (v3) → `stale_version`; `sheet = sheetOf(subject)` (§6.1, so a subject with no sheet fails) → `malformed_payload`; the judged contract is the sheet's current version → `stale_contract`; no required slot → `empty_contract`; every dependency valid, accepted and current → `stale_dependency`; delegating node needs its child DAG aggregate accepted → `stale_dependency`; aggregate `unresolved` → `missing_required_slot` / `required_uncertain` / `required_unqualified`; a DAG subject needs an applicable accept on a required slot whose evidence includes a produced workspace version (§6, I13.4, narrowed in v3.4, D096) → `missing_required_slot` | Aggregate `accept`: standing `accepted` with basis; a DAG's basis pins an accept with independent evidence. Aggregate `reject`: standing invalid `rejected` (`required_reject`) and stale cascade |
| `integrate` | controller | integration ID, workspace, node, attempt, sheet | Attempt `work`, `completed`, for this node → `invalid_lifecycle`; node not invalid, and not already valid accepted (v3, and before currency since v3.1 as in `commit`, D042) → `invalid_lifecycle`; node in the current revision → `stale_version`; attempt epoch = actor epoch → `stale_epoch`; candidate parent = current head → `stale_base`; write-set ⊆ `allowedWrites` → `write_outside_target`; workspace is the DAG's → `malformed_payload`; `sheet = sheetOf(node)` (v3) → `malformed_payload`; the judged contract is the sheet's current version (v3) → `stale_contract`; the attempt's contract is the sheet's current version (v3.1, D039) → `stale_contract`; no required slot (v3) → `empty_contract`; every dependency valid, accepted and current (v3) → `stale_dependency`; delegating node needs its child DAG aggregate accepted (v3) → `stale_dependency`; aggregate on the node is `accept` → `missing_required_slot` / `required_uncertain` / `required_unqualified`; every required slot has an applicable `accept` that names this attempt (§6 "Attempt binding", v3.4, D094) → `missing_required_slot`. The checks marked v3 are `commit`'s, with `commit`'s reasons and in `commit`'s relative order (D031). So `commit` and `integrate` give the same reason for the same invalid or already valid accepted node (D042) | Atomically: node `accepted` with basis (integration, epoch, base; each required slot cites the smallest-ID applicable `accept` that names the attempt); new Workspace version with `head = candidate`; integration record |
| `falsify` | controller, root | subject, experiment, `finding: {judgment, finding}`, authority judgment IDs | Subject not already invalid (v3.2, D048: an invalidation is never overwritten, I08.T1) → `invalid_lifecycle`; experiment valid accepted and ≠ subject → `stale_dependency`; authority non-empty and each an applicable `accept` on a required slot, on the experiment → `unqualified_authority`; `finding.judgment` is in the authority, and the finding it names has `class: "invalidated_assumption"` and targets the exact subject → `unqualified_authority`. The payload cites a recorded finding and never authors one (D015) | Subject invalid `falsified` with `cause: {falsification, experiment, authority, finding}`; stale cascade (§5); experiment stays accepted; actors reading the subject get `cancelRequested` and `cancelActor` |
| `qualify` | root, controller | qualification | ID new → `malformed_payload`; evidence or supporting judgments non-empty → `unqualified_authority`; none has the qualified key → `self_judgment`; each judgment is an `accept` under an existing, unrevoked qualification of its own key, and each evidence ref has standing `authorized` or `accepted` and is not invalid → `unqualified_authority` | Record; Trust Log version appended |
| `revoke` | root, controller | revocation | Qualification exists (common 8) and is unrevoked → `revoked_qualification`; support as for `qualify`: non-empty → `unqualified_authority`, none by the revoked key → `self_judgment`, each authoritative → `unqualified_authority` | Record; Trust Log version; every subject using it goes stale (`revocation`) with cascade; no automatic reinstatement |
| `settle` | controller | reservation | Open → `reservation_settled`; actor `returned` or `cancelled` → `invalid_lifecycle`; child reservations settled → `invalid_lifecycle` | Charge, refund, close per §7; a reservation with no attempt (a queued actor cancelled before dispatch) charges 0 and refunds `held` (v3.3, D076); actor `returned` → `closed` |
| `cancel` | parent orchestrator, root, controller | agent, reason | Target active → `agent_not_active`; an agent sender is the target's parent → `not_parent` | `queued`: `cancelled`, and the parent gets a `cancel` message and a `wake` (v3.2, D063). `running`/`waiting`: `cancelRequested` on it and its active descendants; effect `cancelActor` |
| `fail` | controller | reservation, failure | Reservation open, no attempt yet (so `fail` of a settled reservation is `duplicate_return`, v3.3) → `duplicate_return` | Attempt `at:ev:x` (v3.2, D047) `failed` with `actual = held`; actor `returned` (or `cancelled` if it was cancelled), slot released; message to the parent and effect `wake` (v3.2, D062) |
| `tick` | clock | `to` | `to > clock` → `malformed_payload` | `clock = to` (not `at`, v3.2, D054); actors past their deadline get `cancelRequested` and `cancelActor`; due review items become `ready` with effect `requestReview` |
| `raiseQuestion` | orchestrator | review item, question | Item exists and target resolves → `unknown_ref` (common 8); question ID new → `malformed_payload` (common 5); item not `decided` → `invalid_lifecycle` | Question appended; item `blocked`; drains `requestReview` for the item |
| `submitFeedback` | root | review item, answers | Item exists → `unknown_ref`; each answered question is open in the item → `invalid_lifecycle`; each judgment is stamped root with a key listed under `human` → `self_judgment` (common 5) | Judgments recorded; questions `answered`; item `decided` when none remain open |
| `halt` | controller, root | reason | Reason is not `fuel_exhausted` (only fuel sets it) → `malformed_payload`; the reason holds in the pre-state → `invalid_lifecycle`. The root DAG is the DAG the seed installed, at its latest version. `budget_exhausted`: the reserve is 0 and no active orchestrator holds escrow (every new reservation is carved from an active orchestrator's `held` or from the reserve). `deadline`: the pre-state `clock` ≥ the root DAG's `budget.deadline`. `root_accepted`: the root DAG is valid and accepted. `no_legal_action`: no active actor, no pending effect other than `halted`, an empty halt frontier (§8.4), and no open question. `blocked_on_human`: no active actor, no pending effect other than `halted`, an empty halt frontier, and an open question in some review item. `cancelled`: the actor is root | `halt` set; `clock = at`; effect `halted`. Nothing else changes (I11.T3) |

Note on `integrate` (v3.2, D049): an aggregate `reject` is not an unresolved aggregate. The step records the rejection as `commit` does (standing invalid `rejected`, cascade), changes no workspace head and records no integration.

Note on `recordJudgment` (v3.2, D061): a `reject` or `uncertain` that is applicable to a required slot of a valid accepted subject, under that subject's basis contract, is `invalid_lifecycle` (guard `veto`), because I04.3 forbids an accepted subject with an applicable veto. Since v3.3 (D080) the same rule binds every judgment a `submitReturn` (a reviewer's) or a `submitFeedback` answer carries: the whole event is `invalid_lifecycle`. A contradiction of an accepted subject goes through `falsify`, `revoke` or a new contract version.

Note on `recordJudgment`: the judgment's subject must exist (`unknown_ref`) and its `contract.id` must be `sheetOf(subject)`, and a subject with no sheet fails (§6.1, `malformed_payload`). Since v3.5 (D105, D106) the same rule binds a reviewer's judgments in `submitReturn` and every `submitFeedback` answer: after the existence checks and before the veto test, `malformed_payload`; the check is guarded by `sheet-scope` in all three places. Its assessor and key must be the actor's stamp (§6): for a verifier `{external, test-runner, id: actor.id}` with `assessorKey = actor.key`, and for root `{external, human, id: "root"}` with a key listed under `human`. A mismatch is `self_judgment`. A verifier's key must also be listed under `policy.assessorKeys.verifier`, else `self_judgment` (v3.2, D055). Qualification is not a precondition: unqualified judgments are kept as evidence and ignored by aggregation.

The whole `halt` row, frontier half included, is the executable predicate `haltReasonHolds` (I11.7 on the state, I11.T3 on the pre-state of the halting step). FV02's halt guard and FV03's oracle each implement it independently, and both are tested against this predicate.

### 8.3 Families

`EVENT_FAMILIES` maps each sub-spec §5 family to kinds. A test checks that every kind belongs to a family.

| Sub-spec §5 family | Kinds |
|---|---|
| Seed / propose idea / select candidate | `seed`, `proposeProblem`, `proposeIdea`, `selectIdea` |
| Decompose | `decompose` |
| Refine | `refine` |
| Iterate / replan | `proposeIdea` (v > 1), `proposePlan` |
| Reserve / dispatch / checkpoint | `requestSpawn`, `dispatch`, `yield`, `checkpoint` |
| Steer / divergence / delegate | `proposeSteering`, `ackSteering`, `reportDivergence`, `requestSpawn` |
| Return / integrate | `submitReturn`, `integrate` |
| Verify / aggregate | `recordJudgment`, `commit` |
| Falsify / invalidate | `falsify` |
| Qualify / revoke | `qualify`, `revoke` |
| Extract / reuse | `proposeIdea` (with `reuses`), `commit` |
| Settle / cancel / fail / expire | `settle`, `cancel`, `fail`, `tick` |
| Review / feedback | `raiseQuestion`, `submitFeedback`, `checkpoint` |
| Terminal | `halt` |

### 8.4 Frontier rules

`deriveFrontier(s)` returns one candidate per row and target below, with ID `cand:<op>:<subjectKey>` and `motivating` the target's Problem. It reads only typed state. This table fixes which candidates exist, not their payloads. The FV03 oracle models it independently and compares the set of (op, target) pairs. `isLegal(s, c)` holds when the row's sender exists in `s` and the event in the last column passes every precondition in `s` for a payload built from state. A candidate that is not legal is still listed.

A row's condition does **not** imply its event's preconditions (v1 claimed it did; D013). The `Sender` column names who can send the event. An agent sender exists only while an actor of that role is active and in scope, and its event also needs escrow. A root sender's event needs a payload only the human can choose: a new contract version, the evidence for a qualification, or the answers.

| Op | One candidate for each | Target | Sender | Leads to |
|---|---|---|---|---|
| `investigate` | current Problem with no current Idea whose `problem` pins it | problem | active orchestrator | `proposeIdea` |
| `decompose` | node of a current DAG revision with a `blocked` work attempt under its current contract, and no child DAG | node | active orchestrator | `decompose` |
| `refine` | Results contract version that is current and has a required slot none of whose keys has an unrevoked qualification | artifact | root (human payload) | `refine` |
| `plan` | node of a current revision with a `childDag` whose latest child revision is not valid accepted, and no active orchestrator assigned to that node | node | active orchestrator | `requestSpawn` (orchestrator) |
| `execute` | node of a current revision, no `childDag`, not valid accepted, prerequisites valid accepted and current, contract with a required slot, no open work reservation, work attempts below `maxRetries` | node | active orchestrator | `requestSpawn` (executor) |
| `verify` | (node, required `deterministic` slot) with a completed `work` attempt under the current contract that the slot's judgments do not cover yet (below) | node | verifier (always exists) | `recordJudgment` via `runVerifier` |
| `review` | (node, required `semantic` slot) with a completed `work` attempt under the current contract, no applicable judgment on that slot, and no active reviewer of that node | node | active orchestrator | `requestSpawn` (reviewer) |
| `integrate` | current node, DAG version or `other` artifact version whose aggregate is `accept` under the current contract of its sheet (`sheetOf`, §6.1) and that is not yet valid accepted | node or artifact | controller (always exists) | `integrate` (workspace target) or `commit` |
| `replan` | current DAG revision with a node whose standing is invalid, or whose work attempts reached `maxRetries` without acceptance | artifact (DAG) | active orchestrator | `proposePlan` |
| `extract` | valid accepted current `other` artifact that no Idea `reuses` (committable through its producing node's sheet, §6.1) | artifact | active orchestrator | `proposeIdea` with `reuses` |
| `qualify` | key listed by a required slot of a current contract that has no qualification | artifact (sheet) | root (human payload) | `qualify` |
| `ask_human` | open question in a review item | problem the question targets | root (human payload) | `submitFeedback` |

**Covered (v3.4, D094).** A node whose target has `allowedWrites` is judged per attempt, so for it only an *integrable* attempt counts: a completed `work` attempt under the current contract whose agent's epoch is current, whose candidate's parent is the workspace's current head, and whose write-set is within `allowedWrites` (the freshness `integrate` checks; an attempt that fails it can never integrate, because a head only advances and an epoch only grows). The `verify` row lists the (node, slot) while some integrable attempt has no judgment on the slot that names it. Any other node is covered by any judgment on the slot, as before, because `commit` ignores `attempt`; its row needs a completed `work` attempt and no judgment on the slot. The `runVerifier` effect names no attempt and is drained by any judgment on its (subject, contract, slot) (§10), so this row, not the token, is what keeps a halt from closing over an attempt nobody judged.

**Halt frontier** (`haltFrontier(s)`, v2). `no_legal_action` and `blocked_on_human` read the frontier only when no actor is active. With no active actor, no agent sender exists, so the agent rows drop out. The root rows need a payload only the human can choose, so they never block a halt. A run that waits on the human must say so with an open question, and that question separates `blocked_on_human` from `no_legal_action` (A27). Two rows remain, and `haltFrontier` returns the legal candidates among them:

- **`verify`**: the row condition as written (with "covered" above), on a node of a current revision, with a work attempt whose reservation has `purpose: "work"`. `recordJudgment` needs nothing else from state, so the condition is exactly legality.
- **`integrate`**: the row condition plus the state preconditions of `commit`/`integrate` for a controller sender with a payload built from state. The subject is current, not invalid and not valid accepted. Its validity edges hold with currency. A delegating node's child DAG is valid and accepted at its latest version. A DAG's aggregate has an applicable required-slot accept whose evidence includes a produced workspace version (I13.4, narrowed in v3.4, D096). For a node with `allowedWrites`, some completed work attempt under the current contract (the `integrate` row's own check since v3.1, D039) has its agent's current epoch, a candidate whose parent is the workspace's current head, a write-set within `allowedWrites`, and, on every required slot, an applicable `accept` that names it (v3.4, D094). Candidates are the nodes of current revisions, the latest version of each DAG, and the latest version of each `other` artifact that has a sheet (v3, D029). An older version is not current, so `commit` rejects it with `stale_version`.

The legality of these two rows depends only on state, so `haltFrontier` decides it exactly, and FV02's `isLegal` and FV03's oracle must agree with it on every halt. No row asks for a judgment on an `other` artifact (§6.1), so a halt never waits for one.

### 8.5 Worked example: an honest and a dishonest `blocked_on_human`

The S01 witness (`tests/fixtures/s01-witness.ts`) ends at `ev:s01-017` with `halt blocked_on_human`. At that point:

| Part of the rule | State at `ev:s01-017` | Holds |
|---|---|---|
| No active actor | `ag:neon` returned `blocked` and was settled (`ev:s01-015`, `ev:s01-016`); `ag:claude-research` and `ag:claude-spike` returned and were settled | yes |
| No pending effect but `halted` | Each `dispatchTurn` was answered by its agent's `submitReturn`. Each `wake(ag:neon)` ended when `ag:neon` stopped being active. `runVerifier(n:spike, sheet:spike@1, slot:test)` from `ev:s01-011` was answered by the verifier's `recordJudgment` at `ev:s01-012`. `requestReview(rq:dag:root@2/cp:spike)` from the checkpoint `ev:s01-010` was answered by the question raised on that item at `ev:s01-014` | yes |
| Empty halt frontier | `verify`: the only required deterministic slot with completed work, `(n:spike, slot:test)`, is judged. `integrate`: `n:spike` is unresolved because `slot:pref` (human) is missing, and `n:research@2` and both DAG revisions lack their human judgments. No judgment names an `other` artifact, so neither artifact output (`art:research-notes`, `art:spike-log`) is commit-ready. `execute` for `n:research@2` (its attempt on `dag:root@1` does not carry over, A13) has no sender, because no orchestrator is active | yes |
| An open question | `qn:interpretation` on `rq:dag:root@2/cp:spike` | yes |

The v1 witness was dishonest. It had no `recordJudgment`, so the `verify` row `(n:spike, slot:test)` held and `runVerifier` was still pending. Its question was raised on `rq:dag:root@2/cp:review`, so `requestReview(rq:dag:root@2/cp:spike)` was pending too. `tests/fv01-witness.test.ts` folds both traces over the event kinds S01 uses and checks the honest one passes and the v1 one fails, with exactly those two pending effects and that `verify` row. The state-level examples, in which `blocked_on_human` holds or fails through the `verify` row, the `integrate` row or a pending `runVerifier`, are in the I11.7 table of `tests/fv01-invariants.test.ts`.

### 8.6 Derived values and projections (v3.2)

**Review item due (D045).** `due` of the item for checkpoint `cp` of `d@v` is the least `budget.deadline` among `cp`'s covered nodes in that revision, and `d@v`'s own `budget.deadline` when `cp` covers none. `tick` makes an item `ready` when its status is `planned` or `collecting` and `due ≤ to`.

**The unseeded state (D044).** `initialState()` is: `contract: "v3"`, `seeded: false`, `clock: 0`, `fuel: {initial: MAX_SAFE_INTEGER, remaining: MAX_SAFE_INTEGER}`, `budget: {initial: 0, free: 0, reserve: 0, spent: 0}`, `slots: {capacity: 0, holders: []}`, `policy: {rules: [], maxRetries: 0, maxDepth: 0, reviewReserveMin: 0, assessorKeys: {reviewer: [], verifier: [], human: []}}`, `problems`, `ideas`, `judgments`, `standing`, `sheets`, `snapshots`, `integrations`, `qualifications`, `revocations`, `agents`, `mailboxes`, `reservations`, `attempts` and `reviewQueue` all `{}`, `artifacts: {spec: {}, dag: {}, workspace: {}, results: {}, trust: {}, other: {}}`, `log: []`, `pendingEffects: []`, and no `halt` key. The FV03 oracle's empty model must hash to the same state.

**Node status (D046, R6).** `projectResults` derives each node's status from state; the rows are tried in this order and the first match wins:

| Status | When |
|---|---|
| `stale` | the node's standing is invalid with kind `stale` |
| `failed` | its standing is invalid with kind `rejected` or `falsified` |
| `accepted` | its standing is valid accepted |
| `failed` | it has a completed work attempt under the sheet's current contract and some required slot is `reject` |
| `running` | an active orchestrator or executor with a work reservation is assigned to it (a queued one counts) |
| `awaiting_verification` | a completed work attempt under the sheet's current contract, and the aggregate is `accept` (commit pending) or a required deterministic slot has no judgment |
| `awaiting_review` | such an attempt, and some other required slot is missing, uncertain or unqualified |
| `failed` | its work attempts under `node.contract` reached `policy.maxRetries` (and the rows above did not match) |
| `blocked` | the latest work attempt under `node.contract` has outcome `blocked` |
| `ready` | every prerequisite is valid, accepted and current |
| `pending` | otherwise |

An accepted node is therefore `accepted` even when its attempts reached the retry bound.

**Results view.** A sheet's view judges one subject: the node a node sheet belongs to in its DAG's current revision, or the DAG's latest version for an aggregate sheet. `contract` is the sheet's latest version; `attempts` its ledger; each slot's `verdict` is §6's verdict over that subject's applicable judgments under that contract (a slot with none is `missing`) and `judgment` the cited one (the smallest ID); `aggregate` is §6's over the required slots. `nodeStatuses` covers the one node of a node sheet and every node of the current revision for an aggregate sheet or a DAG scope.

## 9. Failure classes

`Rejection = {event, reason, class}`. `REASON_CLASS` in `contract/rejection.ts` is the runtime table, and `ReasonClassMap = typeof REASON_CLASS` fixes each reason's class at the type level. v2 has 39 reasons. `history_rewrite` was deleted because no precondition produced it, and a rewrite of history is a payload ID reuse (`malformed_payload`) or a version-rule failure (`stale_version`). `tests/fv01-boundaries.test.ts` checks that every reason is named in §7–§8 of this document.

| Class | Meaning | Reasons |
|---|---|---|
| `malformed` | Schema-invalid payload or wrong actor kind | `malformed_payload`, `wrong_actor_kind` |
| `unknown_ref` | A referenced ID or version does not exist | `unknown_ref` |
| `unauthorized` | Role, tier or qualification does not permit it | `role_not_permitted`, `not_parent`, `reviewer_write`, `self_judgment`, `unqualified_authority` |
| `stale` | A pin is no longer current | `stale_version`, `stale_epoch`, `stale_contract`, `stale_base`, `stale_dependency`, `revoked_qualification` |
| `precondition` | Lifecycle does not allow it | `already_seeded`, `not_seeded`, `invalid_lifecycle`, `reservation_settled`, `agent_not_active`, `halted` |
| `resource` | Budget, reserve, slot, deadline, retry, depth or fuel | `budget_exceeded`, `reserve_protected`, `no_worker_slot`, `deadline_passed`, `deadline_exceeds_parent`, `retry_limit`, `depth_limit`, `fuel_exhausted` |
| `integrity` | Would weaken, cycle or exceed the target | `weakens_criteria`, `prerequisite_cycle`, `delegation_cycle`, `write_outside_target`, `empty_contract` |
| `protocol` | An adapter broke the protocol | `duplicate_return`, `overrun`, `snapshot_lineage` |
| `unresolved` | Aggregation is not `accept` | `missing_required_slot`, `required_uncertain`, `required_unqualified` |

## 10. Effects

The reducer emits effects and never performs them. Each has `id` (from the causing event ID and index), `cause` and `kind`: `dispatchTurn`, `deliver`, `wake`, `cancelActor` (best effort; stale output never commits), `runVerifier`, `requestReview`, `halted`. Unperformed effects stay in `pendingEffects` so a log-fold restart can resume them.

**Emission.** `dispatch` emits `dispatchTurn`. `proposeSteering` emits `deliver`. `checkpoint`, `reportDivergence` and `submitReturn` emit `wake` for the parent, and so do `fail` and the `cancel` of a queued actor (v3.2, D062, D063; both with reason `return`, v3.3, D067). `deliver` carries no epoch, so a steered actor learns a bumped epoch from state, not from the effect (v3.3, D076). An effect addressed to an actor that is not active (a `wake`, `deliver`, `cancelActor` or `dispatchTurn` whose agent is no longer queued, running or waiting) is drained at once, so it appears in the log entry's effects but not in `pendingEffects` (v3.3, D082). `cancel`, `tick` past a deadline, and the cancellations of `refine`, `proposePlan` and `falsify` emit `cancelActor`. `checkpoint` and a `tick` that makes an item due emit `requestReview`. An accepted `work` `submitReturn` with outcome `completed` emits one `runVerifier` per required `deterministic` slot of its contract. `halt`, and the step that exhausts fuel, emit `halted`.

**Draining.** An effect leaves `pendingEffects` when a later accepted event answers it: `dispatchTurn(agent)` by that agent's `yield` or `submitReturn` or a `fail` of its reservation; `deliver(agent, m)` by `ackSteering` of `m`; `wake(agent)` by a `dispatch` of that agent, or when it is no longer active; `cancelActor(agent)` by its `submitReturn` or a `fail` of its reservation; `runVerifier(subject, contract, slot)` by a `recordJudgment` on that triple, whatever attempt the judgment names (v3.4, D094: the effect names no attempt, and the `verify` row, §8.4, keeps a halt from closing over an unjudged attempt); `requestReview(item)` by a `raiseQuestion` on that same item or the `submitFeedback` that decides it. Every effect that names an agent (`dispatchTurn`, `deliver`, `wake`, `cancelActor`) also leaves when that agent is no longer queued, running or waiting (v3.3, D082). `halted` never leaves. Rejected and duplicate events neither add nor remove effects (the fuel-exhaustion `halted` of a rejected step is returned, not pended, §7).

## 11. Invariant catalogue

Each sub-spec §7 invariant is split into clauses (`CLAUSES` in `contract/invariants.ts`). `invariantViolations(s)` checks every `state` clause. `transitionViolations(prev, next)` checks every `transition` clause for one step, whose event is the last entry of `next.log`. Run both after every accepted or rejected event. `Violation = {invariant, clause, at}`.

| ID | State clauses | Transition clauses | Deferred or assumption |
|---|---|---|---|
| I01 refs and provenance | I01.1–I01.4 | | |
| I02 identity and acyclicity | I02.1–I02.5 | | |
| I03 roles and closure | I03.1–I03.7 | I03.T1 role gating, I03.T2 running sender | |
| I04 required verification | I04.1–I04.3 | | |
| I05 no weakening or self-acceptance | I05.1–I05.6 | I05.T1 authorship stamp, I05.T2 assessor stamp | |
| I06 freshness at commit | I06.1–I06.4 | I06.T1 only commit/integrate accept, a current, valid, not yet accepted subject, fresh | |
| I07 exact invalidation | I07.1–I07.5 | | |
| I08 append-only and idempotent | I08.1–I08.3 | I08.T1 append-only, I08.T2 protection, I08.T3 duplicates | I08.D1 replay determinism (FV04 S10, FV05) |
| I09 budget | I09.1–I09.8 | I09.T1 settle once | |
| I10 integration | I10.1–I10.6 | | |
| I11 bounded progress | I11.1–I11.7 | I11.T1 fuel strictly decreases, I11.T2 halt is terminal, I11.T3 the halting step's frame | I11.A1 termination under driver fairness |
| I12 supervision | I12.1–I12.4 | | |
| I13 evidence fidelity | I13.1–I13.5 | | I13.D1 statuses match log (FV02 projection vs FV03 oracle) |

The clause texts are in `CLAUSES`; this table does not repeat them. v3.4 has 82 clauses: 67 state, 12 transition, 2 deferred, 1 assumption (v3 had 80, v2 had 79; v3 added I10.5, v3.4 added I10.6 and I03.T2). `tests/fv01-invariants.test.ts` builds, for every `state` and `transition` clause, a violating state or step that the predicate flags, and checks that every `deferred` or `assumption` clause states its reason. `scripts/weaken.mjs` (`npm run weaken`) weakens one conjunct at a time and requires the suite to go red for each. `tests/fv01-g0-regressions.test.ts`, `tests/fv01-g0r2-regressions.test.ts` and `tests/fv01-g0r3-regressions.test.ts` keep the refuting traces of G0 rounds 1, 2 and 3.

- **I08.D1** needs a reducer to replay. FV04 (S10) and FV05 check that folding the log from the seed gives the same `canonical(state)`.
- **I13.D1** needs `projectResults`. FV03 and FV05 compare it with the oracle's projection.
- **I11.A1**: fuel strictly decreases on every step before halt (I11.T1), so a run has at most `fuel.initial` steps. Stopping with a reason also needs the driver to stop at `halt` and the environment to deliver pending ticks. That is a driver fairness assumption, checked by FV04 and by the TLC model in FV06, not a property of `State`.

### 11.1 Scenario goals

`contract/scenario.ts` defines the goals over `ScenarioRun = {world, final}`, where `final.log` is the trace. There is no self-reported outcome: `reached(final, o)` reads it off the final state. `accepted` needs the subject valid and accepted; `halted` needs `final.halt` to be the reason and the reason to hold; `blocked` needs the blocking reason to hold, frontier half included, and no other halt.

| Goal | Clauses | Rejects |
|---|---|---|
| `g01(run)` | G01.1 a feasible world's final state has reached `designated`, within `maxEvents`, with no invariant violation. G01.2 an infeasible world never accepts its root DAG and halts with a reason that holds. A stop without a halt fails, even when a blocking reason holds (v2, D020) | Always halt; always accept; a dishonest halt; a silent stop |
| `g02(run)` | G02.1 some accepted `submitReturn` has observations. G02.2 the first one precedes the first accepted `commit` or `qualify` | Always abstain; all drafts accepted before any experiment |
| `g03(runs)` | G03.1 `decompose`, `refine`, `proposePlan` and `qualify` are each accepted somewhere. G03.2 an orchestrator spawns an orchestrator. G03.3 after an accepted DAG revision, an accepted `proposeIdea` reuses artifacts that are still valid and accepted at the end. G03.4 after an accepted `proposePlan` of DAG d at v > 1, some node of d@(v − 1) accepted before the replan is still valid and accepted at the end | Growth disabled; every edit invalidates all history (G03.3 for artifacts, G03.4 for node evidence) |

The always-halt, always-accept and always-abstain baselines are mock or selector mutants in `sim/`. They are not reducer guards.

## 12. Guards and the mutation mechanism

`contract/guards.ts` names 40 safety guards (`GuardId`). v1 added `halt-terminal`, `honest-halt`, `author-stamp`, `trust-evidence` and `falsify-authority`. v2 added `assessor-stamp`, which maps to I04 and I05 and is one of the I04 required-mutant guards. v3 added `sheet-scope`, which maps to I04 and I06: `commit`, `integrate` and `recordJudgment` reject any sheet other than `sheetOf(subject)`. v3.4 added `attempt-judged` (I10: `integrate` needs an applicable accept of the integrated attempt on every required slot), `sender-running` (I03, I12: only a `running` actor authors agent events) and `evidence-produced` (I13: a DAG's independent evidence is a produced workspace version). The reducer writes every safety check as `if (on("guard-id") && violated) return reject(...)` where `on = (g) => !disabled.has(g)`. FV07 builds a mutant with `makeStep(new Set(["stale-commit-recheck"]))`, never by copying the reducer. `step = makeStep(new Set())`.

- `GUARD_INVARIANTS` maps each guard to the invariants it protects. A test checks that every I01–I13 has a guard.
- `REQUIRED_MUTANTS` maps each sub-spec §7 "required counterexample mutant" to the guards FV07 disables.
- `SUBSTITUTIONS` lists the guards whose disabled form takes a named faulty branch instead of skipping a check: `evidence-produced` (a DAG's evidence is any workspace or other-artifact version no node attempt listed as an output, the v3.3 rule), `veto` (confidence or a passing test overrides a required reject or uncertain), `falsify-separation` (accepting an experiment accepts its hypothesis), `settle-once` (a second settle charges and refunds again), `aggregate-independent` (aggregate accepts by node pass count), `invalidation` (falsify and revoke leave dependents untouched), `slot-release` (a waiting actor keeps its slot), `child-integration` (a child return auto-accepts the parent node).

## 13. Reconciliations R1–R9

| # | Parent v0.2 | Sub-spec v0.1 | Resolution | Where |
|---|---|---|---|---|
| R1 | `Ref = {id, version}` | `{id, v}` | `Ref = {id, v}`; `v` is the 1-based index into the version array | `contract/ids.ts` |
| R2 | `Idea.problem: Ref`, `subproblems: Ref[]` | strings | `Idea.problem: Ref<ProblemId>` (pin); `subproblems: ProblemId[]` (topology). An induced Problem's cause pins the inducing Idea version (`cause.induced.by`) | `Idea`, `ProblemCause` |
| R3 | `Judgment.criteria[]`, `qualification?: Ref`, `reason` | `contract`, `slot`, `qualification?: string`, `findings[]` | Sub-spec shape plus `reason: ContentToken` and `assessorKey`; `qualification?: QualificationId`; criteria come from the pinned contract | `Judgment` |
| R4 | `Agent.agents`, `lifecycle`, `context`, `session` | `children`, `status`, `epoch`, `assignment.contract` | Sub-spec shape plus `epoch`, `reviews`, `cancelRequested`. `children` is stored and checked against the derived set (I03.2). `context` is `Reservation.inputRefs`; `session` is an adapter concern, out of the core | `Agent` |
| R5 | Adapter commands | §5 families | The six commands are event kinds with their exact names, agent-authored, proposal tier only (`ADAPTER_COMMANDS`) | `contract/events.ts` |
| R6 | Node states pending … stale | Coverage tags accepted … terminal | Node status is a projection (`NodeStatus`); coverage tags are a separate type (`CoverageTag`); FV04 must reach the union | `contract/candidate.ts` |
| R7 | `DAGNode.target` has allowed writes | Snapshot write-set | `Target.allowedWrites: WriteKey[]`; `integrate` rejects `write_outside_target`; I10.3 | `Target`, I10.3 |
| R8 | Verdict "abstain" | `uncertain` | `Verdict = accept | reject | uncertain`; abstain is `uncertain` | `Verdict` |
| R9 | §10 invariants 1–9 | I01–I13 | 1→I01; 2→I05, I06 (plus `Reservation` pins); 3→I02; 4→I04; 5→I05; 6→I06, I07; 7→I09, I11; 8→I10; 9→I03, I12. Parent `AgentRequest.allowedEffects` and §10.2 "allowed effects" are modelled only through role gating (`AUTHORS`, `AGENT_ROLES`) and `Target.allowedWrites`; there is no per-request effect allowlist | §11 |

## 14. Parent test mapping (final)

| Parent test | FV scenario | Invariants and goals | Note |
|---|---|---|---|
| T01 Seed | S01 | I01, I05, G02 | S01 witness in `tests/fixtures/s01-witness.json` |
| T02 Direct resolution | S02 | G01 | |
| T03 Decompose | S03 | I09, G03 | |
| T04 Fidelity | S04 | I04, G03 | |
| T05 Falsification | S05 | I07 | |
| T06 Replan | S06 | I02, I08, G03 | Node acceptance is not carried across revisions and there is no revalidation event (A13, weakening); old-revision acceptances survive as history (G03.4) |
| T07 Extract/reuse | S05 | G03, I01 | |
| T08 Aggregate | S06 | I13 | |
| T09 Trust | S07 | I07, I04 | |
| T10 Review | S01, S09 | I13 | Structural only (A9) |
| T11 Recursion | S03, S04 | G03 | Nested artifact production goes through a child DAG |
| T12 Integrity | S04, PBT | I05, I08 | |
| T13 Limits | S09 | I09, I11 | |
| T14 Concurrency | S08 | I06, I10 | |
| T15 Restart | S10 | I08 | Log-fold restart only (A8) |
| T16 Uniform agents | S03 | I03 | |
| T17 Active steering | S03 | I03, I06 | |
| T18 Nested supervision | S03, S09 | I12 | |
| T19 Review integrity | S04 | I04 | |
| T20 Observable demo | none | none | Excluded: UI and live integration |

## 15. Lifecycle

Rendered with the `pstack:statechart` skill from `evidence/FV01/statechart/Lifecycle.tla`, using the local TLC (`TLA2TOOLS=/opt/tla/tla2tools.jar`). The diagram and the TLA model are unchanged since v2 and predate v3.4. Since v3.4 (D095) an agent event needs a `running` sender, so every edge below that an actor's own event labels (`yield`, `submitReturn`, the cancelled return out of "Cancel requested") applies to a running frame. A waiting frame, cancel-requested or not, leaves through `dispatch` (which needs a free slot and an open reservation within its deadline) or the controller's `fail`. FV06 models this version. TLC explored 81 distinct states. WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid and NoDeadlock hold (`evidence/FV01/statechart/report.md`). The model has one actor, one reservation and one subject version (A23). The chart hides `recordJudgment`, which only enables `commit`. "Cancel requested" is a running or waiting frame with `cancelRequested` set. A cancelled return leaves the actor `cancelled`, and `settle` then closes the reservation.

```mermaid
---
title: "Contract v3 lifecycle (unchanged since v2): actor, reservation, subject version"
---
stateDiagram-v2
  direction LR
  state "At the same time" as all {
    state "Actor" as r0 {
      s0: Queued
      s1: Cancelled
      s2: Running (holds slot)
      s3: Cancel requested
      s4: Returned
      s5: Waiting (slot released)
      s6: Closed
      [*] --> s0
      s0 --> s1: cancel
      s0 --> s2: dispatch
      s2 --> s3: cancel or tick past deadline
      s2 --> s4: fail (attempt failed) or submitReturn
      s2 --> s5: yield (waits on child or message)
      s3 --> s1: submitReturn (outcome cancelled)
      s3 --> s4: fail (attempt failed)
      s4 --> s6: settle (charge once, refund rest)
      s5 --> s2: dispatch
      s5 --> s4: fail (attempt failed)
      s5 --> s3: cancel or tick past deadline
    }
    --
    state "Reservation" as r1 {
      s7: Escrow open
      s8: Settled
      [*] --> s7
      s7 --> s8: settle (charge once, refund rest) [when Actor is one of Cancelled, Returned]
    }
    --
    state "Subject" as r2 {
      s9: Proposed
      s10: Authorized (reversible)
      s11: Falsified
      s12: Rejected
      s13: Accepted
      s14: Stale
      [*] --> s9
      s9 --> s10: policy-granted proposal
      s9 --> s11: falsify
      s9 --> s12: required reject
      s10 --> s11: falsify
      s10 --> s12: required reject
      s10 --> s13: commit / integrate [all required applicable accepts]
      s13 --> s11: falsify
      s13 --> s14: revoke, dependency invalid or superseded, contract superseded
    }
  }
```

## 16. Import boundaries

`scripts/import-scan.ts`, run by `tests/fv01-boundaries.test.ts`, enforces:

- **R1.** Files under `sim/` and `tests/oracle*` never import `core/`, type-only included.
- **R2.** Files under `core/`, `sim/` and `tests/oracle*` import `contract/` with `import type` or `export type` only. Under `verbatimModuleSyntax`, `import { type A }` still loads the module, so it counts as a value import.
- **R3.** `contract/` never imports `core/`, `sim/` or `tests/`.

Ordinary tests may import the contract's runtime predicates (A10). The const tables in `contract/events.ts` are `as const`, so `core/` can declare its own copy as `typeof FUEL_COST` through `import type` and the compiler forces identical values.

## 17. Exclusions

- No live models, Jev, GEPA, Git, network, dashboard, persistence service or real sandbox. These are simulated as events and content tokens.
- Human attention has no numeric budget. It is modelled as the review reserve and review-queue entries (A7).
- Restart is a log fold with resumed effect tokens. No claim about crash durability, journaling or exactly-once effects in a real adapter (A8).
- Review usefulness is not verified. Only the structure is: the item exists from planning, links exact evidence and Problems, states open decisions, and the reserve is protected (A9).
- No claim that mocks model real model behaviour. A syntactically valid but mistaken authorized judgment can pass. That residual is quantified in FV04 and FV09, not prevented by types.
- No formal claim about filesystem isolation, provider billing or real overruns. An external overrun is an out-of-model risk.
- Parent T20 (observable live demo) is excluded.

## 18. Known gaps in v3 (v3.1)

- Node acceptance is not carried across DAG revisions, and there is no revalidation event (A13). This weakens sub-spec §4 ("compatibility claims require new evidence and a checked revalidation event") and parent §4.4. FV04 S06 measures the re-verification cost.
- Round-1 items 15–18 and every round-2 finding landed in v2. Round-3 B1 and B2 are fixed in v3 (D029–D031, D035, D038). N2, N3 and N5 now have rejection reasons, and N2 and N3 also have predicates (I10.5, I06.T1). Round-3 N4 (a commit can newly accept a subject other than its own), N6 (overlapping seeded assessor classes; free verifier and human ids in state) and N7 (a budget halt can cut off active children) are not fixed. `evidence/gates/carry-forward.md` assigns them to phases.
- The `sheetOf` rule for `recordJudgment` has no state predicate. A judgment recorded under another sheet is caught only when a basis cites it (I04.2, I06.3). FV05 should add the property.
- No frontier row asks for a judgment on an `other` artifact (§6.1). An artifact output is committable only after a verifier or root judges it unprompted. FV04 S05 should report whether extraction stalls on this.
- An artifact that depends on an artifact with no sheet (an artifact whose author has no completed work attempt listing it) can never be accepted (§6.1, D041).
- An orchestrator's `refine` of an executor's output makes the logical artifact uncommittable unless the orchestrator's own completed work return lists it (§6.1, D040). FV04 S05 reports it.
- Since v3.1, once a workspace-writing node's sheet is refined, a strengthened contract clears a veto only through a replan (§4, §6, D039, D066). FV04 S04 states the expected outcome.
- The halt frontier counts only the `verify` and `integrate` rows (§8.4, A27). Since v3 the `integrate` row includes `other` artifact commits. A halt does not wait for the root to refine or qualify unprompted. That is a modelling choice, disclosed in A27, and not a check that the human has nothing to add.
- v3.4 (D096): I13.4 needs one produced workspace version of the accepted plan, not that the plan's nodes were accepted. A single human accept citing one integrated node can still close a world where the rest of the plan failed, and an impossible world that did produce a workspace version can still be closed by it (counted in `evidence/FV04/results-sheet.md`, probe4). Other-artifact evidence no longer counts, so a DAG with no workspace-writing node cannot be accepted.
- v3.4 (D094): a `reject` or `uncertain` names an attempt but vetoes the contract version (I04.3), so a rebased candidate after a veto needs a strengthened contract and a replan, as before. The `runVerifier` effect names no attempt and any judgment on its triple drains it; the `verify` row carries the per-attempt obligation. `attempt` is optional on every judgment, so a judgment that names none supports a `commit` and never an `integrate`.
- v3.4 (D095): a queued or waiting actor that cannot be dispatched (no free slot, deadline passed) can only be left by the controller's `fail` or, if queued, `cancel`. The two checks that rule 7 made unreachable (`yield`'s sender-running test, D064's waiting-ack rule) are deleted rather than kept as dead code.
- A DAG aggregate does not depend on its nodes' standing. A falsified premise reaches the DAG through its target Spec (§5), and the aggregate's own judgment carries independent evidence (I13.4). A node that goes stale for a reason outside the Spec's premises, such as a revoked qualification, leaves the DAG aggregate standing. FV04 S07 should check whether that matters.
- A checkpoint's `requestReview` that is pending with no open question makes both `no_legal_action` and `blocked_on_human` false, so such a run can stop only on `deadline`, fuel or a root `cancelled`. The orchestrator must answer a review request with a question (`raiseQuestion` drains it) before the run can halt as blocked (A27). FV04 should count how often runs end this way.
- The S01 witness is replayed by the reducer (`tests/core-witness.test.ts`): every event accepted, no clause violated, the honest halt at `ev:s01-017`, one canonical hash on every replay. `tests/fv01-witness.test.ts` keeps its partial fold.
- D058: I05.3 derives a node's author only through `basis.integration`, so it cannot flag self-acceptance of a node accepted by `commit`. No reachable state lets an agent assessor author an artifact or an integrated node, so the `no-self-acceptance` mutant survives every state predicate.
- D059, D060: four (kind, reason) pairs named in §8.2 are unreachable under the rule order (`submitReturn` `duplicate_return`, `integrate` `empty_contract`, `commit` `stale_contract`, `integrate`'s judged-contract `stale_contract`). The reducer keeps the checks as written. `tests/core-pairs.test.ts` lists them.
- A node may pin an older version of its own sheet in a replan (v3.3, D076). Judging still uses the current version, but a workspace-writing node's attempt under the old pin is `stale_contract` at `integrate`, so the node cannot integrate until another replan re-pins it. FV04 S04 and S06 measure it.
- A newer-than-current `actor.epoch` is accepted (v3.2 choice). A `submitReturn` with a future epoch is recorded as `work` with that epoch, and its `integrate` is `stale_epoch`.
- `deriveFrontier` lists `execute` for a node with a rejected or stale standing, as the row reads ("not valid accepted"), and `isLegal` accepts it: the spawn row does not check the node's standing.
- A14 changes the S08 expectation (review item 13): sub-spec §6 expects the stale return "rejected/no-op", while under A14 it is accepted as an observation and closes the frame. The FV04 S08 sheet must restate the expected outcome.
- The common precondition for "payload fails its schema" is the boundary parser `core/schema.ts` (v3.2). It rejects unknown keys and ID prefixes that do not match their role.
- `ReviewItem.status` and `evidence` are mutable and not covered by I08.T1.
