---
name: reducer-event-orderings
description: Recheck the FV06 TLA+ model of the fv-prototype reducer (formal/tla/Reducer.tla) against the TypeScript core. Use after any change to core/h-actors.ts, core/h-verify.ts, core/facts.ts, core/model.ts, core/halt.ts or core/engine.ts, after a contract change to §6 to §8 of docs/contract-v3.md, or when asked whether every ordering of spawn, dispatch, return, settle, cancel, steer, judge, integrate, commit and revoke still keeps I04, I06, I07, I09, I10, I11 and I12.
---

# Reducer event orderings (FV06)

## What is verified

`formal/tla/Reducer.tla` is a finite model of `core/` `step(state, event)` for one concrete world, `scripts/fv06-world.ts`. TLC explores every interleaving of the modelled events within these bounds:

- Up to 8 spawnable actors in total, at most 3 per config: a1, a2, a3 and rv on n:a, b1 and b2 on n:b, o2 on the delegating node n:d, and c1 on dag:c's n:c, under o2.
- 3 worker slots, `maxRetries` 2, and one steer per target.
- Every return reports actual 1.
- One revocation, of `q:vitest`.

The configs live in `CONFIGS` in `scripts/fv06-tlc.ts`.

Two kinds of guarantee come out of it:

1. **The model.** TLC proves the invariants and action properties in `Reducer.tla` for all reachable states of each config. The invariants are named `I04_*` and so on after `contract/invariants.ts`. The action properties are `I06_T1`, `I09_T1` and `I11_T2`.
2. **Model ↔ core.** `scripts/fv06-replay.ts` replays every TLC trace on the real reducer, one event per step. After each step it compares a projection of the reducer state with the TLA state, and it runs the reducer's own clause predicates (`tests/core-harness.ts` `stepViolations`). `formal/tla/MAPPING.md` maps each action to its handler and line.

What is NOT verified:

- Fuel (I11.1, I11.3, I11.4, I11.6).
- Deadlines and `tick`.
- `proposePlan`, `refine` and replanning, so I02 is a static check and I12.3 is not checked at all.
- `falsify`, uncertain verdicts and reviewer judgments.
- Halts other than `root_accepted` and `budget_exhausted`.
- Liveness under fairness. Only `NotStuck` is checked: an active run always has an enabled step.

## Coverage record

| Check | Covers (file: function) |
|---|---|
| actor lifecycle, slots, escrow | `core/h-actors.ts`: `requestSpawn`, `retryCount`, `dispatch`, `yieldTurn`, `proposeSteering`, `ackSteering`, `submitReturn`, `settle`, `cancel`, `fail` |
| judgments, acceptance, invalidation | `core/h-verify.ts`: `vetoesAccepted`, `recordJudgment`, `judge`, `basisOf`, `recordRejection`, `dependencyChecks`, `commit`, `integrate`, `revoke`, `halt`; `core/facts.ts`: `cascade`; `core/model.ts`: `slotResults`, `aggregateOf`, `citesIndependentEvidence` |
| halt | `core/halt.ts`: `haltPreHolds` (`root_accepted`, `budget_exhausted`) |

**Sync commit: `8b88335`.** At this commit the model was confirmed to describe the code above. Move this forward only after `npm run fv06:tlc` and `npm run fv06:replay` both pass at the new commit, and only after you have read the diff of the covered functions against `formal/tla/MAPPING.md`.

## Does my change touch it?

```sh
git diff --stat 8b88335 -- core/h-actors.ts core/h-verify.ts core/facts.ts core/model.ts core/halt.ts core/engine.ts docs/contract-v3.md
```

Any output means rerun both commands below.

## Run

```sh
npm run fv06:tlc       # all: check, witness, walk, mutant, finding (about 8 min on 8 cores; check-deleg is 4.8M states)
npm run fv06:tlc -- witness walk mutant finding   # everything but the exhaustive checks, about 2 min
npm run fv06:replay    # replays evidence/FV06/traces/*.json on the reducer, then writes coverage.json; under a minute
```

Outputs go to `evidence/FV06/tlc/` (`summary.json`, one `.out` and `.cfg` per run) and `evidence/FV06/traces/` (`manifest.json`, `replay-results.json`). TLC is `/opt/tla/tla2tools.jar` (see `TOOLCHAIN.md`).

## Read the results

- `PASS check-*`: the faithful model satisfies every invariant. A `FAIL` names the invariant and leaves a trace in `evidence/FV06/tlc/check-*.out`.
- `REACHED W_*`: the witness state is reachable. `VACUOUS W_*` (exit 0) means the state is unreachable. Every invariant whose antecedent needs that state is then vacuous, so find out which change made it unreachable before you trust any PASS. `EXPECTED_VACUOUS` in `scripts/fv06-tlc.ts` lists the witnesses known to be unreachable in this world, each with its reason. If one of them becomes reachable, the script fails as well.
- `WALKED walk-*`: TLC simulation produced a random 25-step behaviour under a fixed seed, which the replay then checks.
- `CAUGHT mutant-*`: disabling that guard breaks the named invariant, so the check can fail. `MISSED` means the invariant no longer guards that code.
- `FOUND finding-*`: a logged defect (`evidence/defects.md`) is still present. `GONE` means it was fixed. Remove it from `FINDINGS` and log the recheck.
- `AGREE` in the replay: every step was accepted (on the guard-disabled reducer for a mutant) and the projections matched. For a mutant, the reducer flagged the same clause, and the faithful `step` refused the bad event or left the mutant trace cleanly.
- `DIFFER`: the model and the core disagree. Read the first differing field.

Read every trace and chart with the pstack `/statechart` skill. It shows each violation as its shortest path in plain words, and it draws the state graph when a check passes. The chart configs and views are in `formal/tla/statechart/`, and `formal/tla/ChartRace.tla` bounds the state space for charting.

## Bug or modelling error?

Replay decides. If TLC finds a violation in the faithful model, replay its trace (add it to `FINDINGS` with the config). If every event is accepted by the real `step` and the reducer flags the same clause, it is a core or contract defect. Log it in `evidence/defects.md` with the trace, and do not weaken the invariant. If the reducer refuses an event the model allowed, or the projections differ, the model is wrong. Fix `Reducer.tla` to follow the handler, and update `MAPPING.md`.

## Updating after an intended change

1. Change the action in `Reducer.tla` to match the new handler. Keep the action order of checks equal to the handler's.
2. If a payload changes, update `toEvent` in `scripts/fv06-replay.ts`. If the world changes, update `scripts/fv06-world.ts`.
3. Update `MAPPING.md`.
4. Rerun both commands. Every witness must be REACHED, every mutant CAUGHT, and every replay AGREE.
5. Move the sync commit.
