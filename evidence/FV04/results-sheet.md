# FV04 — Exercise complete scientific lifecycles: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R1–R5 and R8 at scenario level: the full lifecycle doesn't run end to end, or feasible and impossible worlds look the same.
- **Claim to the judge (v2, 2026-12-07, after G1 r1):** S01–S10 each reach their designated outcome, defined as the root outcome plus the nested acceptances listed per scenario. Every gate refuses a skipped required judgment for its own subject, and every integration rests on a judgment of the exact attempt it integrates. A root DAG acceptance is the human's judgment on independent evidence; it does not imply that the root's nodes were accepted (D078, D088, kept as a thesis question for FV09). Feasible, blocked and impossible worlds end differently. Nested delegation doesn't deadlock at 1,000+ frames.
  - v1 (superseded): "S01–S10 each reach their designated outcome by a path that respects every required judgment. Feasible, blocked and impossible worlds end differently. Nested supervision doesn't deadlock at 1,000+ frames."
- **Hard evidence:** One sheet per scenario: expected vs actual terminal state, the key causal path traced event by event (S03 checkpoint → review → steer → return, S05 falsify → extract → reuse), and the invariant report after every event. Coverage of the union of required states (R6). Stress stats: frames, max depth, peak runnable vs slots, end reason. Replay hash equality.
- **Would refute the claim:** A scenario that reaches its outcome by skipping a required judgment. An impossible world that reports success. A required state that is never reached.
- **Story beat:** "Watch it work, and watch it fail honestly."

## Evidence (filled in by the builder)

Regenerate everything below with `npm run fv04:scenarios` (all of it, the 1,000+ frame stress run included, about 2.5 minutes), `npm run fv04:diff` (about 10 seconds) and `npm run verify:quick` (typecheck, the whole suite, the scenarios in quick mode and the differential). Only the scripts write to `evidence/FV04/`.

### 0. The differential that had to be clean first (task 1)

`evidence/FV04/differential.md`, from `npm run fv04:diff`: the independent oracle (`tests/oracle/`, no core imports, boundary test green) against the real reducer over 2,253 traces and 21,708 events: FV03 honest scripts, 1,704 hostile instances, the S01 witness, 300 driver runs, every unit fixture whose pre-state a log fold rebuilds (pre-log plus its event), and the 23 scenario runs. Result: agree 21,708; abstained 0; class_only 0; disagree 0; projection 0; threw 0; protocol 0. Before: 60 effect-projection divergences and 115 abstentions (`evidence/FV03/early-differential.md`, left as it was).

| Item | Decision | Fixed in |
|---|---|---|
| 40 `fail` divergences (parent `wake`) and the `cancel` of a queued actor | oracle drift from v3.2 (D062, D063) | oracle (D067) |
| 20 fuel-exhaustion `halted` divergences, D-FV03-18 "probable core bug" | not a core bug: I08.T2 protects `pendingEffects`, so a rejected step cannot pend `halted` | oracle plus contract text (D068) |
| D044 pre-seed fuel, D045 `due`, D-FV03-01, -05, -06, the `tickSeen`/`wakeToInactive` brackets | oracle drift from v3.2 text | oracle (D071) |
| v3.2 rows D048, D050 to D056, D061, D064, D065 | oracle drift | oracle (D069) |
| D-FV03-14 judged contract, -15 retry key, -12 `self_judgment` | oracle drift or ambiguity decided for the reducer | oracle plus text (D072 to D074) |
| D-FV03-13 two assessor classes | contract gap, closed | core, oracle, text (D075) |
| D-FV03-03, -04, -07, -08, -09, -10, -11, -16, -17 | text only, both sides already agreed | contract v3.3 (D076) |
| the stale `hasNested` tolerance | strict by default; only the hostile corpus opts in, and it needed zero abstentions | harness (D070) |
| replan could swap a node's sheet for a weaker one (found by re-labelling a hostile class) | contract gap, closed | core, oracle, text (D077) |
| late veto through `submitReturn` and `submitFeedback` (found by S07b: seven I04.3 violations) | core bug | core, oracle, text (D080) |
| oracle accepted widening a required slot (found by S07c) | oracle drift from the I05.1 predicate | oracle, text (D081) |
| dead `deliver` and `cancelActor` tokens block every quiet halt (S08, S09c) | wrong requirement | core, oracle, text (D082) |

The decisions are in `evidence/defects.md` (D067 to D092, each logged before it was fixed; D079 is the closing record of task 1). The contract changelog is v3.3 in `docs/contract-v3.md`. No predicate, clause or test was weakened: `npm run weaken -- --check` still finds every pattern once. Labels of the hostile catalogue and one projection assertion were updated to the decided rules.

### 1. One sheet per scenario, expected versus actual, key paths, invariant report

Sheets: `evidence/FV04/scenarios/S01.md` to `S10.md`. Event logs (replayable JSON, with each event's disposition, fuel and effects, the marks and the final state hash): `evidence/FV04/traces/`. Summary: `evidence/FV04/outcomes.md`. Every scenario run: designated outcome reached, 0 state-clause or transition-clause violations after every event (the 80 clauses plus the own-subject rule), the oracle agrees on every event and every projection, G01 holds.

| Scenario | Designated terminal state | Actual | Events | Negatives refused |
|---|---|---|---|---|
| S01 bootstrap | blocked, `blocked_on_human` | reached | 19 | 2/2 |
| S02 direct | root DAG accepted | reached, no decompose, refine or replan | 13 | 2/2 |
| S03 nested | root accepted, plus `n:login`, the child aggregate and the delegating `n:auth` accepted | reached | 41 | 4/4 |
| S04 fidelity | root accepted after two replans, plus the node | reached | 47 | 4/4 |
| S05 falsification, reuse | root accepted, plus spike, library, extraction, build | reached | 56 | 4/4 |
| S06, S06b, S06c strategy | accepted, accepted, accepted | reached | 38, 55, 23 | 3/3, 1/1, 1/1 |
| S07 trust | blocked, `blocked_on_human`, plus `n:doc`, the counterexample artifact and `dag:root@1` accepted (the world is feasible but ends waiting for a human) | reached | 50 | 4/4 |
| S07b, S07c | root accepted (regressions for D080, D081) | reached | 25, 19 | 1/1, 1/1 |
| S08 races | root accepted | reached | 73 | 4/4 |
| S09a impossible objective | halted `no_legal_action` | reached, root never accepted | 21 | 2/2 |
| S09b tiny budget | halted `budget_exhausted` | reached | 14 | 1/1 |
| S09c deadline | halted `deadline` | reached | 21 | 1/1 |
| S09d fuel | halted `fuel_exhausted` | reached | 17 | 1/1 |
| S09e no worker slots | root accepted | reached | 24 | 1/1 (finding D083) |
| S09f deep nesting | halted `no_legal_action` | reached | 25 | 1/1 |
| S09g review reserve | root accepted | reached | 23 | 2/2 |
| S09h, S09i | halted `deadline`; `blocked_on_human` | reached | 13, 11 | 1/1, 1/1 |
| S09j probe, S09k abort | root accepted (a finding); halted `cancelled` | reached | 15, 6 | 1/1, 0 |

Feasible, blocked and impossible worlds end differently: success (`root_accepted`), blockage (`blocked_on_human` in S01, S07, S09i) and honest failure (`no_legal_action`, `budget_exhausted`, `deadline`, `fuel_exhausted`, `cancelled`), and an impossible world never accepts its root (G01.2).

Key paths, event by event with dispositions, in the sheets: S03 checkpoint, review, reviewer finding, steer (epoch bump), acknowledgement under the new epoch, return, child aggregate commit, parent commit (`S03.md`); S05 falsify, selective staleness, new Idea reusing the verified library, extraction verified independently, build, root (`S05.md`). In S05 the falsification staled exactly one subject (`n:build@2`) and left the spike, the library node and the library artifact valid.

### 2. Skipping a required judgment (task 4, negative tests)

Each scenario has negatives that drop a required judgment event and replay: the gate event is refused with the exact reason (`missing_required_slot`, `stale_dependency`, `required_uncertain`, `invalid_lifecycle` for a halt that is not honest) and the nested path is not completed. 43 negatives in 22 of the 23 scenario runs (S09k has none: its guard is an event inside the script), all refused for the exact reason, no clause violation in any replay.

**Where this falls short of the claim.** The root DAG aggregate is judged on its own contract and does not read node standing. In S03 (3 of 4 negatives) and S05 (1 of 4) the root DAG is still accepted when a judgment its own nested plan required was skipped; the sheets print both flags and the `required` conjunction is what fails. S06c shows the same independence from the other side: the root is accepted after a replan with no node re-run. That is D078 and D088, not fixed (a typed "required node" needs a shape change). A second hole: a queued actor can work without a worker slot (D083); S09e's negative still reaches the root and is flagged in its sheet.

### 3. Coverage of the required states (task 4)

`evidence/FV04/coverage.md`, from the sampler that runs after every event of every scenario run (649 events): all nine parent node states (pending, blocked, ready, running, awaiting_verification, awaiting_review, accepted, failed, stale) and all eight sub-spec coverage tags (accepted, rejected, stale, provisional, delegated, reviewed, replanned, terminal) are reached, and all seven halt reasons. Gaps: none. The contract gives no derivation for the tags, so each is defined in `tests/scenarios/coverage.ts` and printed with its definition. G03 holds over the scenario set: decompose, refine, proposePlan and qualify each accepted, an orchestrator spawns an orchestrator, a verified subsolution is reused after a branch change, an old-revision acceptance survives a replan.

### 4. S10: replay, restart, scale (task 3)

`evidence/FV04/scenarios/S10.md`. Replay: every scenario trace folds to one canonical hash three ways (direct, through the replay file, with a fresh reducer), equal to the hash its run held. Restart: for every cut point of every trace, the folded prefix equals the held state and continuing reaches the same final hash; 18 driver runs killed mid-flight restart from the folded log alone, resume their pending effect tokens, end in a halt, have 0 clause violations and full oracle agreement. Stress (full run): 1,092 logical frames (364 orchestrators, 728 executors), maximum delegation depth 6, peak runnable 4 of 4 slots, peak waiting 364, peak queued 485, 363 logical DAGs, 5,581 events all accepted, end reason `no_legal_action`, 99.3 s (17.8 ms per event), final hash replay-equal, restart at 10, 50 and 90 percent equal. The oracle agrees on all 5,581 events. All 3,031 agent-authored events came from an actor that was `running` in the pre-state, so the slot bound bounds work and not only `dispatch` in this world (the contract itself would also accept queued and waiting senders, D083).

**Shortfalls.** The stress run checks the state and transition clauses on every event for the first 300 events and then every tenth, plus the final state in full (829 checks over 5,581 events), because the checks cost 3 to 170 ms each late in the run; it is reported as sampled, not as "after every event". The oracle compares every event's verdict and fuel but the six projections only after the last event. Restart is a log fold with resumed tokens (A8), and the mock driver never answers `requestReview` (the token waits for an orchestrator's question), so that kind is not in the resumed set. Scaling findings (the halt legality check and the clause checks are quadratic in frames) are D092.

### 5. Carry-forward items (task 6)

| Item | Result |
|---|---|
| S05 extraction stalls without a frontier row asking for the judgment | confirmed: the frontier never asks for a judgment on the produced `other` artifact; an unprompted verifier judgment is needed, then `extract` is listed (S05 measures) |
| S05 an artifact depending on an artifact with no sheet | confirmed: an orchestrator's unlisted output cannot be committed (`malformed_payload`) and an Idea cannot reuse it (`stale_dependency`) |
| S05 artifacts uncommittable after an orchestrator `refine` (D040) | confirmed: the new version has no sheet, the old one is `stale_version` |
| S04 a strengthened sheet needs a replan; spawns between the refine and the replan | confirmed: one spawn pinned the old contract and its attempt could not integrate (`stale_contract`); a spawn on the new version is `stale_contract` too; 2 replans in S04 |
| S06 re-verification cost | pass 2 cost the same as pass 1 (12 events, 14 fuel, 12 compute each); a replan costs 6.5 events and 8 fuel per node; no carry-over; a second replan cannot re-run a node past `maxRetries` (the key ignores the revision) |
| S06/S07 replans versus new artifact versions | S06 1 replan and 0 new versions, S06b 3 and 2, S07 1 and 0; after a recorded rejection a node can only be re-accepted through a replan |
| S07 a node stale by revocation under a still-accepted DAG | confirmed and measured: exactly the subjects whose basis lists `q:codex` went stale, `n:doc` was unaffected, the DAG aggregate stayed accepted (D088) |
| S08 expected outcome under A14 | restated in the S08 sheet: a late completed return under an old epoch is recorded as an `observation`, closes the frame and cannot integrate |
| S09 budget halts that interrupt active work | 3 of 3 legal `budget_exhausted` halts probed had active work (D090) |
| S09 runs that stall on a question-less `requestReview` | 1 run is stalled by it alone (S09h); S09c shows it also blocks the quiet halts |
| D058 (`no-self-acceptance` mutant survives every predicate) | no scenario reaches it naturally; left for FV07 |

### 6. Defects found by the scenarios

Fixed: D075, D077, D080 (core), D081 (oracle), D082 (core). Reported, not fixed, each with its route: D078 and D088 (aggregate independence), D083 (queued actors work without a slot), D084 (a judgment is not bound to the attempt or candidate it judged), D085 (a no-op refine resets the retry bound), D086 (revocation rolls nothing back, a revoked key can still buy a reviewer), D087 (G01.2 reads only the latest revision), D089 (the review reserve is gated by a label), D090 (a budget halt can cut off active children), D091 (the frontier lists a replan that cannot help), D092 (cost).

### 7a. What the evidence does not show

- **Independence of the oracle.** The oracle imports no core code and was written from the contract text. But the rules D075, D077, D080 and D082, the v3.2 drift fixes and `planIdentity` were written on both sides in one sitting, after reading the reducer for details the text leaves out, so agreement on those rules is not independent evidence. The oracle also keeps explicit `U(...)` markers for identity details the contract writes only as "unique"; no corpus event reached one (0 abstentions).
- **The claim in the pinned section holds per gate, not for the root.** Each scenario's gates refuse a skipped judgment, but the root DAG aggregate does not read node standing, so S03 and S05 reach the root with a judgment their own plan required skipped (D078, D088). That is the line the pinned section says would refute the claim, and it is reported, not fixed.
- **Scripted mocks.** Every semantic choice in S01 to S09 is the script's. These worlds show what the reducer permits and refuses, not what real models would do.
- **Evidence regenerated by this phase that other phases own.** `evidence/FV03/hostile-histogram.md` and `import-graph.md` (the catalogue labels changed with D075 and D077) and `evidence/FV02/guard-sites.md` and `transition-coverage.md` (core edits). `evidence/FV03/early-differential.md` is untouched.
- The scenarios in `npm test` are deterministic and fast; the 1,000+ frame record is only in `npm run fv04:scenarios`. `npm run verify:quick` leaves `S10.md`, its trace and `outcomes.md` alone.

### 7. Commands, with their real output

```
$ npm run typecheck
> tsc --noEmit -p .
(no output, exit 0)

$ npm test
 Test Files  39 passed (39)
      Tests  1076 passed (1076)
   Duration  22.25s

$ npm run fv04:scenarios
OK: 23 scenario runs, S10 ok; coverage gaps: none

$ npm run fv04:diff
Total | 2253 | 21708 | 21708 | 0 | 0 | 0 | 0 | 0 | 0 | 0
```

```
$ npm run weaken        (run once, alone, last; about 55 minutes; contract/ is byte-identical afterwards: git diff contract/ is empty)
...
Y01 I06.T1 integrate attempt contract unchecked: KILLED  Tests 3 ...
Y02 I06.T1 integrate attempt contract compares the sheet id only: KILLED  Tests 3 ...
every weakening turns the suite red
(141 of 141 weakenings KILLED, 0 SURVIVED, 0 patterns missing)

$ npm run typecheck && npm test      (rerun after weaken)
> tsc --noEmit -p .
 Test Files  39 passed (39)
      Tests  1076 passed (1076)
   Duration  22.07s
```

## Status

READY FOR G1 REVIEW, with disclosed shortfalls. typecheck, test (1,076) and weaken (141 of 141 killed) pass at this working tree, uncommitted. S01 to S10 each reach their designated terminal state with 0 clause violations after every event and full oracle agreement, feasible, blocked and impossible worlds end differently, every required state is reached, and nested supervision does not deadlock at 1,092 frames. The claim "by a path that respects every required judgment" is only partly true: each gate refuses a skipped judgment, but the root DAG aggregate does not read node standing, so S03 and S05 still reach the root with a required judgment skipped (D078, D088, not fixed). Also open: D083 (queued actors can work without a slot), D084 (a judgment is not bound to the attempt it judged), D085 to D092. The stress run's clause checks are sampled (829 of 5,581 events).
