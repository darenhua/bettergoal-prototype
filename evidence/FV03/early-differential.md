# FV03 early differential: the oracle against `core/step.ts` as it stood at the time of the run

Informational. FV02 was still changing `core/` when this ran, and the oracle's interpretations of ambiguous contract text are logged in `evidence/defects.md` (rows `D-FV03-nn`). FV04 and FV05 run the real differential; this shows the harness works against a real reducer and where the two first disagree.

Run: `npx tsx scripts/fv03-differential.ts 300`. 2005 traces (20 seeds of hostile instances and honest scripts, the S01 witness, 300 driver runs, half of them hostile), 19116 events.

Outcomes per event: agree 18941, abstained 115, class_only 0, disagree 0, projection 60, threw 0, protocol 0. Traces that diverged: 60.

## Divergences (grouped by first divergence per trace)

- 40 trace(s): projection on fail: control control.effects: oracle . Example: script race seed 1 at event 11 (ev:h12): control control.effects: oracle ["dispatchTurn|ag:claude||||||","dispatchTurn|ag:neon||||||"], reducer ["dispatchTurn|ag:claude||||||","dispatchTurn|ag:neon||||||","wake|ag:neon||||||return"]
- 20 trace(s): projection on commit: control control.effects: oracle . Example: seed 1 resource_exhaustion (fuel runs out, then the run is halted) at event 1 (ev:x-resource_exhaustion-s1-f1): control control.effects: oracle ["halted|||||||fuel_exhausted"], reducer []

## Abstentions (the oracle states no verdict the reducer could contradict)

An abstention is either a reducer `malformed_payload` on an event with nested records (the schema parser is not written, contract §18) or a rejection by a check the oracle brackets as unmodelled.

- 87 x halt: oracle accept~invalid_lifecycle, reducer reject:invalid_lifecycle
- 20 x proposePlan: oracle accept~malformed_payload|stale_dependency, reducer reject:malformed_payload
- 8 x submitReturn: oracle accept, reducer reject:malformed_payload
