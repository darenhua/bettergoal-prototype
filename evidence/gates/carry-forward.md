# Carry-forward from gate G0

This file lists what later phases inherit from G0. It comes from the "Carry forward" list, the non-blocking findings and the §18 table of `evidence/gates/G0-review-r3.md`, after FV01 revision 3 (contract v3, defects D029–D036). Each item says whether v3 already wrote the rule, so the phase only implements it, or whether the item is still open.

Labels:

- **v3 text.** Contract v3 states the rule, with its reason. The phase must implement it.
- **v3 predicate.** A clause in `contract/invariants.ts` checks it and has a violating example. The phase must keep it green.
- **Open.** No contract text or predicate covers it yet. The phase owns it.

## FV02 (reducer)

| Item | Source | Status |
|---|---|---|
| Implement `integrate` with `commit`'s checks, in the order and with the reasons in contract §8.2: node not invalid and not valid accepted (`invalid_lifecycle`), `sheet = sheetOf(node)` (`malformed_payload`), contract current (`stale_contract`), no required slot (`empty_contract`), dependencies valid, accepted and current, and the child DAG accepted (`stale_dependency`) | r3 B2 (D031) | v3 text; I06.T1 predicate for the invalid pre-state |
| Reject a `commit` of a node whose target has `allowedWrites` (`invalid_lifecycle`) | r3 N2 (D032) | v3 text; I10.5 predicate |
| Reject a re-commit of a valid accepted subject (`invalid_lifecycle`) | r3 N3 (D033) | v3 text; I06.T1 predicate |
| Reject a `commit` of a non-current subject (`stale_version`) | D035 | v3 text; I06.T1 predicate |
| Reject a DAG `commit` with no applicable required-slot accept citing independent evidence (`missing_required_slot`) | r3 N5 (D034) | v3 text; I13.4 predicate |
| Implement `sheetOf` (contract §6.1) for `commit`, `integrate` and `recordJudgment`, and the guard `sheet-scope` | r3 B1 (D029, D036) | v3 text; I06.3 predicate for accepted subjects |
| Accept only the event's own subject: a `commit` of X must not also accept Y | r3 N4 (`probe-r3.mts` P3) | Open. Contract §8.2 implies it but no predicate flags P3 |
| Write the schema parser for "payload fails its schema" | contract §18 | Open |
| Replay the S01 witness and confirm the honest `blocked_on_human` halt at `ev:s01-017` | contract §18, r3 §18 table | Open. Checked so far only by a partial fold |

## FV03 (simulator and oracle)

| Item | Source | Status |
|---|---|---|
| Compare exact rejection reasons. The rows the review said to wait for (B2, N3, N5) are now written | r3 "Can FV02 and FV03 start in parallel?" | v3 text |
| Model `sheetOf` independently. Add the artifact half of the `integrate` frontier row: the latest version of each `other` artifact that has a sheet | r3 B1 (D029) | v3 text; `haltFrontier` covers it |
| Rejection cases to generate: a `commit` of a workspace-writing node, a re-commit, and a DAG `commit` without independent evidence | r3 N2, N3, N5 | v3 text |
| Hostile reviewer mocks that try the round-2 impersonations: wrong key, wrong target | r3 carry-forward | v3 predicate (I05.6, I05.T2). Mocks are open |
| A mock that cites an `uncertainty` finding in a `falsify` payload | r3 carry-forward | v3 predicate (I07.2). Mock is open |
| A seed whose policy lists one key under two assessor classes | r3 N6 (`probe-r3.mts` P5) | Open. The seed precondition "classes are disjoint" is not written |
| Free verifier `id` and human `id` in state: a test-runner judgment with another verifier id, a human-source judgment with id `mallory` | r3 N6 (`probe-r3.mts` P7, P7b) | Open in state. I05.T2 pins both at the transition. Fix candidate: human `id` is `root` in I05.6 |

## FV04 (scenarios)

| Item | Source | Status |
|---|---|---|
| S05: run the causal path falsify, extract, reuse through committed artifact outputs. Report whether extraction stalls because no frontier row asks for a judgment on an `other` artifact | r3 B1, contract v3 §6.1, §18 | Closed (FV04). `evidence/FV04/scenarios/S05.md` key path and measures: extraction stalls until an unprompted verifier judgment on the artifact exists, then `extract` is listed; results-sheet §5 row 1 |
| S05: an artifact that depends on an artifact with no sheet, such as an orchestrator's assumption, can never be accepted. Report whether this blocks reuse | contract v3 §6.1 | Closed (FV04). `evidence/FV04/scenarios/S05.md`: an unlisted orchestrator output cannot be committed (`malformed_payload`) and an Idea cannot reuse it (`stale_dependency`); results-sheet §5 row 2 |
| S06: measure the re-verification cost (no acceptance carry-over, no revalidation event) | A13 | Closed (FV04). `evidence/FV04/scenarios/S06.md` measures: pass 2 costs the same 12 events, 14 fuel and 12 compute as pass 1; results-sheet §5 row 5 |
| S06/S07: after a rejecting commit or `contract_superseded` staleness, only a new artifact version or a replan re-accepts. Measure how often that forces a replan | D035, A15 | Closed (FV04). `evidence/FV04/scenarios/S06.md` (S06, S06b) and `S07.md`: after a recorded rejection a node re-accepts only through a replan; results-sheet §5 row 6 |
| S07: a node goes stale by revocation while its DAG aggregate stays accepted | contract §18, r3 §18 table | Closed (FV04). `evidence/FV04/scenarios/S07.md`: exactly the subjects whose basis lists `q:codex` went stale, `n:doc` was unaffected, the DAG aggregate stayed accepted (D088); results-sheet §5 row 7 |
| S08: restate the expected outcome under A14 (stale return accepted as an observation) | A14, r3 §18 table | Closed (FV04). `evidence/FV04/scenarios/S08.md` restates it: a late completed return under an old epoch is an `observation` and cannot integrate; results-sheet §5 row 8 |
| S09: count budget halts that interrupt active work (`budget_exhausted` holds with 91 units free and two active orchestrators holding nothing) | r3 N7 (`probe-r3.mts` P6) | Closed (FV04). `evidence/FV04/scenarios/S09.md` variant b: 3 of 3 legal `budget_exhausted` halts probed had active work (D090); results-sheet §5 row 9 |
| S09: count runs that stall on a question-less `requestReview` | contract §18, A27 | Closed (FV04). `evidence/FV04/scenarios/S09.md` variants c and h: one run is stalled by it alone (S09h) and S09c shows it also blocks the quiet halts; results-sheet §5 row 10 |
| D058: the `no-self-acceptance` mutant survives every state predicate (I05.3 derives a node's author only through `basis.integration`, so it cannot see self-acceptance of a node accepted by `commit`) | contract §18, `evidence/defects.md` D058 | Deferred to FV07. No FV04 scenario reaches it naturally (no agent assessor authors an artifact or an integrated node); results-sheet §5 last row |

## FV05 (property tests)

| Item | Source | Status |
|---|---|---|
| Property: a workspace-writing node is accepted only with an integration | r3 N2 | Closed (FV05). I10.5 holds after every event of every generated sequence (`evidence/FV05/manifest.md`); no new clause |
| Property: only the event's own subject is newly accepted | r3 N4 | Closed (FV05). Promoted from `tests/core-harness.ts` to transition clause I06.T2 (contract v3.5), with a violating example and weakening P06; holds on every generated sequence |
| Property: an accepted subject's basis contract is its own sheet | r3 B1 item 4 | Closed (FV05). I06.3 holds after every event of every generated sequence |
| Property: every recorded judgment's `contract.id` is `sheetOf(subject)` | contract v3 §18 | Closed (FV05). New state clause I13.6. It failed at once: a `submitFeedback` answer and a reviewer's `submitReturn` judgment were filed under sheets that do not judge their subject (D105, D106). Fixed in the core (`sheet-scope` now covers all three judgment channels), the oracle and the contract text (v3.5); weakening P12 |
| `ReviewItem.status` and `evidence` immutability: both are mutable and outside I08.T1 | contract §18, r3 §18 table | Closed (FV05). New transition clause I08.T4, written from the §8.2 rows (checkpoint, tick, raiseQuestion, submitFeedback are the only events that move an item); three violating examples, weakenings P07 to P09; 0 violations on generated sequences |
| I08.D1 replay determinism and I13.D1 projection fidelity, once the reducer exists | contract §11 | Run (FV05). Every generated sequence is folded twice, folded from the state's own log, and folded from canonical JSON lines, all hash equal; the five oracle projections are compared after every event. The catalogue rows stay `deferred` (they are not state or transition predicates) |
| Run `npm run weaken` in isolation. It rewrites `contract/` files in place, so no test, probe or watcher may run in the same checkout at the same time | r3 N8, process note | Not run by FV05 (the coordinator runs it alone). `node scripts/weaken.mjs --check`: all 167 patterns apply exactly once. P01 to P03 were killed in a scratch copy; P04 to P12 were not exercised |

## FV07 (mutants)

| Item | Source | Status |
|---|---|---|
| A mutant that disables `sheet-scope` (`makeStep(new Set(["sheet-scope"]))`) and is killed by I06.3 | r3 B1 (D036) | v3 guard; mutant run is open |
| `stale-commit-recheck` now also covers `integrate`'s invalidity and currency checks. Its mutant must be killed through I06.T1 on an `integrate` step | r3 B2 (D031) | v3 text; mutant run is open |

## Additions from G0 round 4 (contract v3.1, D039–D042)

From "Additions to the carry-forward list" in `evidence/gates/G0-review-r4.md`, after FV01 revision 4. The rows above stay as written. Where a row above and a row here disagree, the row here wins. The S05 row above about "an orchestrator's assumption" now reads "an artifact whose author has no completed work attempt listing it" (D041).

| Phase | Item | Source | Status |
|---|---|---|---|
| Contract | Pick the attempt-contract rule and write it. Chosen: fix 1, the row matches the frontier. `integrate` requires the attempt's contract to be the sheet's current version (`stale_contract`); N-C and N-B are regressions. The N1 bullet and the N2 rewording are in §6.1 and §18 | r4 B1, N1, N2 (D039–D041) | Done in v3.1; I06.T1 predicate; `tests/fv01-g0r4-regressions.test.ts` |
| FV02 | `isLegal(integrate)` must equal membership in `haltFrontier` on N-B and N-C. Under v3.1 both are illegal (`stale_contract`) and absent from the frontier | r4 B1 (D039) | v3.1 text; I06.T1 predicate |
| FV03 | The `commit` and `integrate` precondition orders stay distinct in general, but since v3.1 both check "not invalid, not already valid accepted" before currency, so the same invalid node gets `invalid_lifecycle` from both. Do not share one helper unless it keeps each row's full order | r4 N3 (D042) | v3.1 text |
| FV03 | Generate the sheet-refine-after-work path (N-B, N-C) as a frontier and halt case: empty frontier, `blocked_on_human` holds, `integrate` rejected `stale_contract` | r4 B1 (D039) | v3.1 text; `haltFrontier` covers it |
| FV04 | S04: when a sheet is strengthened after a workspace node's work completed, the expected outcome is a replan (a new spawn pins `node.contract`), not an `integrate` with the old attempt | r4 B1 (D039), contract §4, §6, A15 | Closed (FV04). `evidence/FV04/scenarios/S04.md`: the spawn on v2 is `stale_contract`, the spawn on v1 produces an attempt that can never integrate, and 2 replans were needed; results-sheet §5 row 4 |
| FV04 | S05: report artifacts made uncommittable by an orchestrator `refine` of an executor's output | r4 N1 (D040), contract §6.1 | Closed (FV04). `evidence/FV04/scenarios/S05.md`: the new version has no sheet and the old one is `stale_version` (D040); results-sheet §5 row 3 |
| FV07 | The `stale-commit-recheck` mutant must be killed on an `integrate` whose attempt is under an old contract version (I06.T1) | r4 B1 (D039) | v3.1 predicate; mutant run is open |

## Additions from G0 round 5 (independent review of the v3.1 diff)

From `evidence/gates/G0-review-r5.md` (verdict PASS). None of these blocks G0.

| Phase | Item | Source | Status |
|---|---|---|---|
| Contract | Correct the trigger of the v3.1 replan rule. In §4, §6, A15, §18 and the D039 changelog row, replace "once a workspace-writing node's work has completed" with "once a workspace-writing node's sheet is refined", and drop "steering reaches only an active actor". `node.contract` is pinned in the DAG revision, `requestSpawn` pins it, `refine` cancels superseded actors, and no event changes an actor's contract | r5 F1 | Open (text) |
| FV04 | S04: expect a replan after any strengthening of a workspace node's sheet, including one made before work starts. Count spawns made between the refine and the replan, because their attempts can never integrate | r5 F1 | Closed with one disclosed gap (FV04). `evidence/FV04/scenarios/S04.md` counts 1 spawn between the refine and the replan (`spawnStalePin`) and `S08.md` shows `spawnUnderNewContract`. The literal case "refine before any work starts" is not scripted: S04 refines after work and S08 refines with work in flight; the mechanism is the same (G1 review non-blocking 5) |
| FV05 | Property or clause: an agent spawned in a DAG revision has `assignment.contract = node.contract`. No predicate checks it today (r5 V1b is clean), and since v3.1 it decides whether a refined workspace node can integrate | r5 F2 | Closed (FV05). New state clause I03.8 and new guard `spawn-contract-pin` on the `requestSpawn` check, which had none (D107); weakenings P01, P02 (both killed in a scratch copy) |
| FV03 | Generate a `requestSpawn` whose assignment contract is not `node.contract` (expected `stale_contract`) | r5 F2 | Open |
| FV05 | I06.T1 `integrate`: add conjuncts for attempt `completed`, attempt for the payload's node, and reservation purpose `work`, which the row or `haltFrontier`'s `workAttempts` require. Each needs a violating example | r5 F3 | Closed (FV05). Three conjuncts added after the matched W1, Y01 and Y02 lines, each with a violating example; weakenings P03 to P05 (P03 killed in a scratch copy, P04 and P05 not exercised) |

## Additions from G1 round 1 (contract v3.4, D094 to D096)

From `evidence/gates/G1-review.md` and the coordinator's decisions in `evidence/coordination-log.md`. The rows above stay as written. FV05 and FV06 read this before they model I10, I03 and I13.

| Phase | Item | Source | Status |
|---|---|---|---|
| FV05 | Properties: an integrated node's basis names the integrated attempt for every required slot (I10.6); an accepted agent-authored event had a running sender (I03.T2); a DAG's independent evidence is a produced workspace version of its plan (I13.4, narrowed). Each has a violating example and a guard (`attempt-judged`, `sender-running`, `evidence-produced`) | D094, D095, D096 | Run (FV05). The three predicates hold after every event of every generated sequence, with hostile classes `x_stale_verdict`, `x_queued_sender`, `x_seed_head_evidence` and `x_stale_version_evidence` generating the cases the G1 r2 review said the catalogue lacked. The property fails when each guard is disabled (`tests/pbt/props.test.ts`) |
| FV05 | Property: a quiet halt (`no_legal_action`, `blocked_on_human`) never leaves a node that writes a workspace with an integrable completed attempt that no judgment on a required deterministic slot names (the `verify` row). The `runVerifier` effect names no attempt and any judgment on its triple drains it, so the row, not the token, carries this | D094, contract §8.4 "Covered", §10 | Closed (FV05). New state clause I11.8, stated from attempts and judgments without the halt frontier; one violating example (coupled with I11.7); weakenings P10, P11 (not exercised) |
| FV06 | The TLA model of workers must follow rule 7 as written in v3.4: only a `running` actor authors an agent event, so a waiting or queued actor leaves through `dispatch` or the controller's `fail`. The FV01 lifecycle chart is unchanged and predates this | D095, contract §15 | v3.4 text |
| FV06 | Model an `integrate` of attempt `a` as needing, for every required slot, an accept that names `a`; a veto (`reject`, `uncertain`) stays contract-wide. Do not model a verdict keyed by (node, contract, slot) alone | D094 | v3.4 text |
| FV07 | Mutants for the three new guards, each killed by the predicate that names it: `attempt-judged` (I10.6), `sender-running` (I03.T2), `evidence-produced` (I13.4) | D094 to D096 | v3.4 guards; mutant runs open |
| FV09 | Thesis questions that stay open: D078 and D088 (a root acceptance does not say its plan's nodes were accepted; v3.4 needs one produced workspace version of the plan, not all of them), and the residual of D096 (a single human accept citing a version produced by one integrated node closes a world whose other nodes failed; S06c exhibits it) | D078, D088, D096 | Open; S06c |
| FV09 | A veto names an attempt but stands for the contract version, so a rebased candidate after a `reject` needs a strengthened contract and a replan | D094, contract §18 | Open |

## Additions from FV05 (frozen as the v1 baseline)

| Phase | Item | Source | Status |
|---|---|---|---|
| Contract (coordinator) | D104: I07.2 reads an authority judgment's applicability against the current revoked set. After `falsify` and a later `revoke` of the experiment's key, the falsified subject stays falsified (§4, I08.T1) and I07.2 flags it. Decide: move the conjunct to a transition clause on `falsify`, or reverse the falsification | `evidence/defects.md` D104; `evidence/FV05/failures/D104.jsonl` | Open. Not narrowed |
| Contract (coordinator) | D108: a reviewer's accept may name another agent's attempt (G1 r2 non-blocking 1). Tighten `submitReturn` (`reviews.agent` set: the attempt must be that agent's) or keep the label claimed | `evidence/defects.md` D108; `evidence/FV05/failures/D108.jsonl` | Open. Not fixed (FV06's v3.4 model does not contain it) |
| FV06 | Contract v3.5 changes the oracle and reducer on three points FV06's model may touch: `submitReturn` and `submitFeedback` now refuse a judgment filed under a sheet that is not `sheetOf(subject)` (`malformed_payload`); falsify's cancellation reads assignment as well as inputs (D103); `cancelActor` is emitted once per actor for every emitter (D099) | `docs/contract-v3.md` v3.5 changelog | Open for FV06 to read |
| FV07 | Mutants for `spawn-contract-pin` and for the extended `sheet-scope` (a `submitFeedback` answer, a reviewer's return), each killed by I03.8 or I13.6; mutant for I06.T2 is `child-integration` off | contract v3.5 guards | Mutant runs open |
| FV09 | A `checkpoint` of a `decided` review item sets it `collecting` again (§8.2 row, now pinned by I08.T4): a late checkpoint reopens a decided question. Decide whether that is intended | `contract/invariants.ts` I08.T4 | Open |
