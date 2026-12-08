# Coordination log

The coordinator records DAG state here, one row per dispatch, return, gate and commit.

Exit condition: FV09 is done, G4 has been reviewed by an independent agent, the verdict (GO / REVISE / BLOCKED / PARTIAL) is recorded honestly, the viewer is built and checked, and `npm run verify` passes at the final commit. A REVISE or BLOCKED verdict completes the run; do not drive toward GO.

| When | Node | Event | Notes |
|---|---|---|---|
| 2026-12-07 | — | Sheets v1 pinned | evidence/FV0x/results-sheet.md |
| 2026-12-07 | FV01 | dispatched | opus poteto-agent |
| 2026-12-07 | FV01 | returned, verified (tsc 0, 103/103), committed 34cd41e | |
| 2026-12-07 | G0 | reviewer dispatched (opus) at 34cd41e | |
| 2026-12-07 | G0 | REVISE, 5 blocking; review committed 5eecdc6; FV01 revision dispatched | |
| 2026-12-07 | FV01r | returned, verified (tsc 0, 180/180, weaken 59/59), committed 5babb4f; G0 re-review dispatched | |
| 2026-12-07 | G0r2 | REVISE B1-B3 (+N1-N8); committed 5d102eb; FV01 revision 2 dispatched | |
| 2026-12-07 | FV01r2 | verified (tsc 0, 267/267, weaken all killed), committed d0e96a5; G0 r3 dispatched | |
| 2026-12-07 | G0r3 | REVISE B1 (sheet for output artifacts) B2 (integrate invalid subject); committed 5262470; FV01 rev3 dispatched | |
| 2026-12-07 | FV01r3 | verified (tsc 0, 284/284, weaken 139/139), committed f6b879f; G0 r4 dispatched | |
| 2026-12-07 | G0r4 | REVISE 1 blocking (integrate lacks current-contract-version check); committed 33e59ac. Coordinator decision: r5 review scoped to the r4 fix diff; any remaining reducer/oracle disagreements are caught empirically by FV03 oracle vs FV02 differential checks | |
| 2026-12-07 | FV01r4 | verified (tsc 0, 286/286, weaken 141/141), committed d395c5f; G0 r5 (diff-scoped) dispatched | |
| 2026-12-07 | G0 | PASS (r5) at 6650f72; FV02 + FV03 dispatched in parallel | |
| 2026-12-07 | FV03 | returned; own lane 67/67 verified; committed 550292e (lane files only). Early differential vs core: 0 disagree, 1 probable core bug D-FV03-18 | |
| 2026-12-07 | FV02 | verified (tsc 0, 903/903, weaken all killed); differential vs oracle 18941 agree / 0 verdict disagree / 60 effect-projection divergences / 115 abstain; committed 76c5a98; FV04 dispatched | |
| FV04 | coordinator reran typecheck, test (1076), fv04:scenarios, weaken: all pass; committed; G1 dispatched |
| G1 r1 | REVISE (evidence/gates/G1-review.md). Decisions: B1/D084 option (a), fix before FV05: Judgment carries the attempt it judged, integrate checks it, new clause I10.6. B2/D078/D088: FV04 sheet claim re-pinned v2 (root acceptance is independent, not implied by nodes); D078/D088 go to the FV09 thesis list. Also batched into the same round, because each changes the shape FV05/FV06 will model: D083 (only `running` actors author agent events), NB4 (seed head / unproduced workspace counted as independent evidence; log as new defect). FV04-r2 dispatched. |
| FV04-r2 | coordinator reran typecheck, test (1142), fv04:diff (21852/0), fv04:scenarios, weaken: all pass. Decision: accept literal I13.4 narrowing (S06c rewritten; D088 partly closed for replan). Committed; G1 r2 (diff-scoped) dispatched |
| G1 r2 | PASS (evidence/gates/G1-review-r2.md). FV05 and FV06 dispatched in parallel; FV05 owns core/, FV06 logs disagreements without patching core. |
| PIVOT | User supplied v0.6 specs (docs/updated-improved-specs/). v1 frozen at G1 PASS: FV05 wrapping up (reduced), FV06 done on worktree branch (unreviewed), G2 never run. FV07–FV09 superseded. v0.6 prototype first: design docs/v06/design.md (lessons L1–L12 from v1); core+world+replay builder and viewer builder dispatched in parallel under v06/. Verification DAG for v0.6 written after the prototype is in the user's hands. |
| FREEZE | v1 baseline: FV05 committed (reduced/partial; 2400 seqs, 5 open failures D104/D108/D110-D112), FV06 merged (4 TLC configs pass, 17/17 witnesses, Lean budget conservation, D114 reserve-carving). G2 never run. Tagged v1-baseline. |
| DEMO CAP | User capped scope for a demo. Core committed e856b24 (497-frame replay + 3634-frame scale run, K1–K8 every frame, 308 tests). Dashboard committed 1ef46b5 (verified headless). Builders stopped. Handoff in STATUS.md. Next: rebuild properly after the demo. |
