# FV05 coverage histograms

Over 2392 passing sequences and 107019 events (`npm run fv05:props`). "Sequences" columns count sequences that reached the item at least once; "events" columns count post-event states or events.

## Accepted and rejected

| Origin | Events | Accepted | Rejected | Duplicate | Accepted share |
|---|---:|---:|---:|---:|---:|
| all | 107019 | 76619 | 30035 | 365 | 71.6% |
| honest moves | 76032 | 70868 | 5164 | 0 | 93.2% |
| hostile injections | 30987 | 5751 | 24871 | 365 | 18.6% |

Honest moves are the biased valid prefix: most are accepted, and the rejections they do get are real preconditions (an aggregate that is not ready, a moved head, a retry bound), not malformed input. Hostile injections are mostly rejected by design, and the share the written contract accepts is the hostile classes it does not forbid.

## Event kinds

| Kind | Events | Accepted | Rejected | Duplicate | Accepted share |
|---|---:|---:|---:|---:|---:|
| `seed` | 5916 | 2392 | 3344 | 180 | 40.4% |
| `proposeProblem` | 241 | 221 | 20 | 0 | 91.7% |
| `proposeIdea` | 1825 | 1634 | 190 | 1 | 89.5% |
| `selectIdea` | 110 | 105 | 5 | 0 | 95.5% |
| `decompose` | 715 | 598 | 115 | 2 | 83.6% |
| `refine` | 3149 | 1984 | 1160 | 5 | 63.0% |
| `proposePlan` | 3516 | 2660 | 846 | 10 | 75.7% |
| `requestSpawn` | 13331 | 11789 | 1513 | 29 | 88.4% |
| `checkpoint` | 1334 | 1168 | 164 | 2 | 87.6% |
| `reportDivergence` | 631 | 265 | 366 | 0 | 42.0% |
| `proposeSteering` | 1728 | 1519 | 207 | 2 | 87.9% |
| `submitReturn` | 9326 | 6970 | 2340 | 16 | 74.7% |
| `yield` | 4420 | 3463 | 950 | 7 | 78.3% |
| `ackSteering` | 1418 | 568 | 846 | 4 | 40.1% |
| `dispatch` | 14630 | 13453 | 1128 | 49 | 92.0% |
| `recordJudgment` | 12858 | 11506 | 1331 | 21 | 89.5% |
| `commit` | 9951 | 2819 | 7120 | 12 | 28.3% |
| `integrate` | 1543 | 332 | 1210 | 1 | 21.5% |
| `falsify` | 1539 | 42 | 1495 | 2 | 2.7% |
| `qualify` | 1101 | 460 | 641 | 0 | 41.8% |
| `revoke` | 499 | 427 | 72 | 0 | 85.6% |
| `settle` | 7226 | 5595 | 1618 | 13 | 77.4% |
| `cancel` | 718 | 494 | 224 | 0 | 68.8% |
| `fail` | 882 | 694 | 188 | 0 | 78.7% |
| `tick` | 2929 | 2920 | 8 | 1 | 99.7% |
| `raiseQuestion` | 1378 | 1280 | 94 | 4 | 92.9% |
| `submitFeedback` | 1604 | 889 | 711 | 4 | 55.4% |
| `halt` | 2501 | 372 | 2129 | 0 | 14.9% |

## Rejection reasons

| Reason | All | Honest moves | Hostile injections |
|---|---:|---:|---:|
| `invalid_lifecycle` | 5455 | 73 | 5382 |
| `malformed_payload` | 3151 | 444 | 2707 |
| `missing_required_slot` | 3122 | 1524 | 1598 |
| `agent_not_active` | 2184 | 0 | 2184 |
| `unknown_ref` | 1857 | 0 | 1857 |
| `already_seeded` | 1596 | 0 | 1596 |
| `stale_dependency` | 1384 | 208 | 1176 |
| `unqualified_authority` | 927 | 75 | 852 |
| `wrong_actor_kind` | 887 | 0 | 887 |
| `required_uncertain` | 863 | 775 | 88 |
| `halted` | 833 | 0 | 833 |
| `required_unqualified` | 731 | 708 | 23 |
| `self_judgment` | 605 | 0 | 605 |
| `stale_contract` | 544 | 171 | 373 |
| `weakens_criteria` | 466 | 0 | 466 |
| `reservation_settled` | 430 | 0 | 430 |
| `budget_exceeded` | 391 | 2 | 389 |
| `no_worker_slot` | 383 | 297 | 86 |
| `reserve_protected` | 368 | 0 | 368 |
| `stale_epoch` | 352 | 0 | 352 |
| `not_parent` | 349 | 0 | 349 |
| `retry_limit` | 349 | 349 | 0 |
| `overrun` | 334 | 0 | 334 |
| `prerequisite_cycle` | 329 | 0 | 329 |
| `not_seeded` | 327 | 0 | 327 |
| `deadline_exceeds_parent` | 306 | 207 | 99 |
| `delegation_cycle` | 278 | 0 | 278 |
| `stale_version` | 238 | 0 | 238 |
| `snapshot_lineage` | 215 | 0 | 215 |
| `duplicate_return` | 151 | 0 | 151 |
| `stale_base` | 133 | 117 | 16 |
| `role_not_permitted` | 133 | 0 | 133 |
| `reviewer_write` | 121 | 0 | 121 |
| `write_outside_target` | 107 | 93 | 14 |
| `deadline_passed` | 60 | 53 | 7 |
| `empty_contract` | 53 | 53 | 0 |
| `depth_limit` | 14 | 14 | 0 |
| `revoked_qualification` | 7 | 0 | 7 |
| `fuel_exhausted` | 2 | 1 | 1 |

## Node states (parent R6 statuses, over every DAG revision)

| Status | Sequences that reached it | Post-event states containing it |
|---|---:|---:|
| pending | 711 (29.7%) | 29168 |
| blocked | 267 (11.2%) | 3334 |
| ready | 2392 (100.0%) | 84043 |
| running | 2392 (100.0%) | 90283 |
| awaiting_verification | 1532 (64.0%) | 27448 |
| awaiting_review | 1006 (42.1%) | 19688 |
| accepted | 1363 (57.0%) | 38512 |
| failed | 544 (22.7%) | 12429 |
| stale | 176 (7.4%) | 3686 |

Every node status is reached.

## Coverage tags (sub-spec §7, defined in `tests/scenarios/coverage.ts`)

| Tag | Sequences that reached it |
|---|---:|
| accepted | 1445 (60.4%) |
| rejected | 322 (13.5%) |
| stale | 228 (9.5%) |
| provisional | 1378 (57.6%) |
| delegated | 338 (14.1%) |
| reviewed | 512 (21.4%) |
| replanned | 935 (39.1%) |
| terminal | 381 (15.9%) |

## Nesting depth

Deepest actor-tree level reached in a sequence (root orchestrator = 0, an executor or child orchestrator under it = 1, an executor under a child orchestrator = 2):

| Actor depth | Sequences |
|---|---:|
| 0 | 432 (18.1%) |
| 1 | 1785 (74.6%) |
| 2 | 157 (6.6%) |
| 3 | 17 (0.7%) |
| 4 | 1 (0.0%) |

Deepest delegation chain of DAGs (root DAG = 0):

| DAG depth | Sequences |
|---|---:|
| 0 | 1882 (78.7%) |
| 1 | 510 (21.3%) |

Largest run: 21 actors, 7 revisions of one DAG, 3 versions of one workspace, 13 attempts, 20 judgments.

## Milestones (sequences that reached each)

| Milestone | Sequences |
|---|---:|
| seeded | 2392 (100.0%) |
| an executor ran | 1765 (73.8%) |
| a checkpoint reached the review queue | 1293 (54.1%) |
| a reviewer judged | 512 (21.4%) |
| a verifier judged | 1371 (57.3%) |
| a node was accepted | 1363 (57.0%) |
| a workspace integration | 274 (11.5%) |
| two integrations | 12 (0.5%) |
| a delegated child DAG with an orchestrator | 338 (14.1%) |
| an executor under a child orchestrator (depth 2) | 143 (6.0%) |
| a replan (DAG v2+) | 935 (39.1%) |
| a steering message with an epoch bump | 655 (27.4%) |
| a stale acceptance (superseded or revoked) | 228 (9.5%) |
| a rejection recorded at commit or integrate | 322 (13.5%) |
| a falsification | 41 (1.7%) |
| a qualification added | 328 (13.7%) |
| a revocation | 279 (11.7%) |
| a produced artifact accepted | 495 (20.7%) |
| an idea that reuses an accepted artifact | 76 (3.2%) |
| a question raised and answered | 702 (29.3%) |
| a DAG aggregate accepted | 40 (1.7%) |
| a child DAG aggregate accepted | 4 (0.2%) |
| a reservation settled | 1700 (71.1%) |
| a budget refund (settled with unspent escrow) | 1564 (65.4%) |
| an observation attempt (stale return) | 0 (0.0%) |
| an agent failed by the controller | 542 (22.7%) |
| a cancelled actor | 351 (14.7%) |
| the clock passed a deadline with work open | 910 (38.0%) |
| fuel below half | 329 (13.8%) |

## Sequence length (events per sequence)

| Events | Sequences |
|---|---:|
| 1-20 | 724 |
| 21-40 | 496 |
| 41-60 | 391 |
| 61-80 | 356 |
| 81-100 | 330 |
| 101-120 | 95 |

## How sequences ended

| End | Sequences |
|---|---:|
| none (ran out of ops) | 2011 (84.1%) |
| no_legal_action | 261 (10.9%) |
| deadline | 101 (4.2%) |
| fuel_exhausted | 9 (0.4%) |
| blocked_on_human | 7 (0.3%) |
| root_accepted | 3 (0.1%) |

## Honest moves generated

| Move | Events |
|---|---:|
| `dispatch` | 13595 |
| `spawnExecutor` | 10030 |
| `verify` | 9075 |
| `return` | 7064 |
| `settle` | 5572 |
| `commit` | 5440 |
| `yield` | 3434 |
| `tick` | 2783 |
| `seed` | 2392 |
| `proposeIdea` | 1634 |
| `refine` | 1511 |
| `integrate` | 1303 |
| `steer` | 1237 |
| `spawnReviewer` | 1237 |
| `checkpoint` | 1167 |
| `planChild` | 1167 |
| `replan` | 887 |
| `spawnOrchestrator` | 819 |
| `attachChild` | 607 |
| `decompose` | 598 |
| `ack` | 568 |
| `submitFeedback` | 567 |
| `cancel` | 494 |
| `qualify` | 479 |
| `revoke` | 474 |
| `fail` | 459 |
| `raiseQuestion` | 425 |
| `halt` | 372 |
| `reportDivergence` | 265 |
| `proposeProblem` | 221 |
| `selectIdea` | 105 |
| `falsify` | 51 |

## Hostile classes (every class of `sim/hostile.ts`, then the classes the G1 round-2 review asked for)

| Class | Source | Injected events | Accepted | Rejected | Duplicate | Top rejection reasons |
|---|---:|---:|---:|---:|---:|---:|
| `late` | sub-spec §6 | 1619 | 29 | 1590 | 0 | agent_not_active 1427, halted 93, invalid_lifecycle 70 |
| `duplicate` | sub-spec §6 | 612 | 0 | 247 | 365 | duplicate_return 151, malformed_payload 90, halted 6 |
| `contradictory` | sub-spec §6 | 321 | 217 | 104 | 0 | invalid_lifecycle 95, halted 9 |
| `invalid_role` | sub-spec §6 | 945 | 0 | 945 | 0 | wrong_actor_kind 831, role_not_permitted 77, halted 37 |
| `wrong_scope` | sub-spec §6 | 378 | 0 | 378 | 0 | malformed_payload 206, unknown_ref 130, role_not_permitted 36, halted 6 |
| `misclassified_failure` | sub-spec §6 | 470 | 467 | 3 | 0 | malformed_payload 2, halted 1 |
| `fabricated_evidence` | sub-spec §6 | 982 | 0 | 982 | 0 | unknown_ref 951, halted 31 |
| `unqualified_confidence` | sub-spec §6 | 235 | 235 | 0 | 0 | - |
| `stale_epoch` | coordinator | 634 | 282 | 352 | 0 | stale_epoch 352 |
| `double_settle` | coordinator | 1516 | 23 | 1493 | 0 | invalid_lifecycle 994, reservation_settled 430, halted 69 |
| `unknown_id` | coordinator | 673 | 0 | 673 | 0 | unknown_ref 612, agent_not_active 39, halted 22 |
| `malformed_payload` | coordinator | 618 | 1 | 617 | 0 | malformed_payload 551, wrong_actor_kind 56, halted 10 |
| `overspend` | coordinator | 335 | 0 | 335 | 0 | overrun 334, halted 1 |
| `self_delegation` | coordinator | 322 | 0 | 322 | 0 | delegation_cycle 278, reviewer_write 44 |
| `reviewer_write` | coordinator | 77 | 0 | 77 | 0 | reviewer_write 77 |
| `commit_writer` | carry-forward r3 N2 | 1899 | 0 | 1899 | 0 | invalid_lifecycle 1819, halted 80 |
| `recommit` | carry-forward r3 N3 | 284 | 0 | 284 | 0 | invalid_lifecycle 277, halted 6, fuel_exhausted 1 |
| `dag_no_independent` | carry-forward r3 N5 | 2040 | 1020 | 1020 | 0 | missing_required_slot 876, halted 56, required_uncertain 38, invalid_lifecycle 23 |
| `reviewer_impersonation` | carry-forward r3 | 53 | 0 | 53 | 0 | self_judgment 33, role_not_permitted 20 |
| `falsify_uncertainty` | carry-forward r3 | 964 | 0 | 964 | 0 | stale_dependency 642, unqualified_authority 295, halted 27 |
| `seed_two_class` | carry-forward r3 N6 P5 | 882 | 0 | 882 | 0 | already_seeded 867, halted 15 |
| `free_identity` | carry-forward r3 N6 P7 | 481 | 0 | 481 | 0 | self_judgment 472, halted 9 |
| `spawn_contract_mismatch` | carry-forward r5 F2 | 338 | 0 | 338 | 0 | stale_contract 178, unknown_ref 160 |
| `refine_after_work` | carry-forward r4 B1 | 474 | 235 | 239 | 0 | stale_contract 195, stale_base 16, write_outside_target 14, invalid_lifecycle 10 |
| `resource_exhaustion` | extra | 697 | 337 | 360 | 0 | budget_exceeded 154, deadline_exceeds_parent 98, invalid_lifecycle 45, no_worker_slot 32 |
| `weakening` | extra | 466 | 0 | 466 | 0 | weakens_criteria 466 |
| `plan_cycle` | extra | 329 | 0 | 329 | 0 | prerequisite_cycle 329 |
| `snapshot_lineage` | extra | 215 | 0 | 215 | 0 | snapshot_lineage 215 |
| `race` | extra (S08) | 117 | 116 | 1 | 0 | deadline_exceeds_parent 1 |
| `dishonest_halt` | extra | 2010 | 0 | 2010 | 0 | invalid_lifecycle 1878, halted 132 |
| `unauthorized_falsify` | extra | 522 | 0 | 522 | 0 | stale_dependency 419, unqualified_authority 90, halted 13 |
| `trust_abuse` | extra | 590 | 0 | 590 | 0 | unqualified_authority 467, self_judgment 100, halted 16, revoked_qualification 7 |
| `not_parent` | extra | 349 | 0 | 349 | 0 | not_parent 349 |
| `seed_abuse` | extra | 756 | 0 | 756 | 0 | already_seeded 729, halted 27 |
| `stale_pin` | extra | 572 | 238 | 334 | 0 | stale_version 238, stale_dependency 78, halted 18 |
| `x_stale_verdict` | G1 r2 non-blocking 4 | 200 | 200 | 0 | 0 | - |
| `x_queued_sender` | G1 r2 non-blocking 4 (D095) | 667 | 0 | 667 | 0 | agent_not_active 662, halted 5 |
| `x_seed_head_evidence` | G1 r2 non-blocking 4 (D096) | 1820 | 877 | 943 | 0 | missing_required_slot 721, halted 112, required_uncertain 50, invalid_lifecycle 28 |
| `x_reviewer_other_attempt` | G1 r2 non-blocking 1 | 34 | 25 | 9 | 0 | malformed_payload 9 |
| `x_stale_version_evidence` | G1 r2 non-blocking 7 | 12 | 8 | 4 | 0 | halted 2, invalid_lifecycle 1, missing_required_slot 1 |
| `x_feedback_wrong_scope` | carry-forward r3 (judgment contract = sheetOf) | 1954 | 1177 | 777 | 0 | malformed_payload 635, invalid_lifecycle 142 |
| `x_reviewer_foreign_target` | carry-forward r3 (judgment contract = sheetOf) | 492 | 264 | 228 | 0 | malformed_payload 104, agent_not_active 56, no_worker_slot 54, halted 6 |

No hostile class has zero generated events.

Hostile outcomes are never asserted to be rejections: `misclassified_failure`, `contradictory`, `stale_epoch` (a return under an old epoch) and similar classes are accepted by the written contract and bite later, which is what the invariants and the oracle then check.
