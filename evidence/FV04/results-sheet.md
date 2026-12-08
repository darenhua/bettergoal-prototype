# FV04 — Exercise complete scientific lifecycles: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R1–R5 and R8 at scenario level: the full lifecycle doesn't run end to end, or feasible and impossible worlds look the same.
- **Claim to the judge (v2, 2026-12-07, after G1 r1):** S01–S10 each reach their designated outcome, defined as the root outcome plus the nested acceptances listed per scenario. Every gate refuses a skipped required judgment for its own subject, and every integration rests on a judgment of the exact attempt it integrates. A root DAG acceptance is the human's judgment on independent evidence; it does not imply that the root's nodes were accepted (D078, D088, kept as a thesis question for FV09). Feasible, blocked and impossible worlds end differently. Nested delegation doesn't deadlock at 1,000+ frames.
  - v1 (superseded): "S01–S10 each reach their designated outcome by a path that respects every required judgment. Feasible, blocked and impossible worlds end differently. Nested supervision doesn't deadlock at 1,000+ frames."
- **Hard evidence:** One sheet per scenario: expected vs actual terminal state, the key causal path traced event by event (S03 checkpoint → review → steer → return, S05 falsify → extract → reuse), and the invariant report after every event. Coverage of the union of required states (R6). Stress stats: frames, max depth, peak runnable vs slots, end reason. Replay hash equality.
- **Would refute the claim:** A scenario that reaches its outcome by skipping a required judgment. An impossible world that reports success. A required state that is never reached.
- **Story beat:** "Watch it work, and watch it fail honestly."

## Evidence (filled in by the builder, round 2 after G1 r1)

Regenerate everything below with `npm run fv04:scenarios` (all of it, the 1,000+ frame stress run included, about 2.5 minutes), `npm run fv04:diff` (about 10 seconds) and `npm run verify:quick` (typecheck, the whole suite, the scenarios in quick mode and the differential). Only the scripts write to `evidence/FV04/`.

Round 2 changed the core's shape in three places, each logged in `evidence/defects.md` before it was fixed: D094 (a judgment names the attempt it judged, and `integrate` needs an accept of the integrated attempt), D095 (only a `running` actor authors an agent event, G1's D083) and D096 (I13.4 counts only a workspace version an integration of the plan produced). Contract v3.4 (`docs/contract-v3.md`, changelog first) writes all three. Sections 0 to 7 below are the round 2 state; where a number came from round 1 and was not regenerated it says so.

### 0. The differential: round 2, then round 1

**Round 2.** The v3.4 rules were written twice from the v3.4 text, by two writers who did not read each other's code: the reducer (`core/`) by this builder, and the oracle (`tests/oracle/`) by a separate agent that was told not to open `core/` and reports it did not (its report lists every function it changed and nine places where the text was silent or ambiguous). The first differential run after both existed: `evidence/FV04/differential.md`, 2,262 traces, 21,852 events, agree 21,852; abstained 0; class_only 0; disagree 0; projection 0; threw 0; protocol 0. The corpora are the same as round 1 (FV03 honest scripts 40 traces, hostile instances 1,704, the S01 witness, 300 driver runs, 194 unit fixtures, the 23 scenario runs).

What the agreement is worth. The rules it covers (rule 7, rule 8 for a judgment's `attempt`, the new last `integrate` precondition, the `verify` row, the halt frontier's `integrate` row, the narrowed I13.4 and the two deleted checks) are exercised by 9 new unit fixtures (one more rewritten), S06c, S08 and S09j, not by the 8,508-instance hostile catalogue, which has no class for them. The oracle agent read `contract/invariants.ts` (its `haltFrontier`, `acceptsAttempt` and I13.4 predicate) as the executable spec, and this builder wrote those predicates, so the readings the predicates fix are one author's. The agent's nine ambiguity reports each match the reducer's reading (an unspecified revision of an intermediate DAG: any; "smallest ID": string order; an attempt with no candidate: not integrable; a `reject` aggregate under `integrate`: recorded, no binding check; the `attempt` need only exist, it is not checked against the judged node). One of the two choices where the ledger and the text differ is a wording slip in the ledger: D096's row says "the current revision of a DAG it delegates to", contract §6 and all three implementations follow any revision (a revision list only grows, so the evidence stays valid as the child is replanned).

**Round 1 (kept).** `evidence/FV04/differential.md` of round 1 brought the 60 effect-projection divergences and 115 abstentions of `evidence/FV03/early-differential.md` to zero; the decisions are D067 to D082 (`evidence/defects.md`, contract v3.3). No predicate, clause or test was weakened.

### 1. One sheet per scenario, expected versus actual, key paths, invariant report

Sheets: `evidence/FV04/scenarios/S01.md` to `S10.md`. Event logs (replayable JSON, with each event's disposition, fuel and effects, the marks and the final state hash): `evidence/FV04/traces/`. Summary: `evidence/FV04/outcomes.md`. Every scenario run: designated outcome reached, 0 state-clause or transition-clause violations after every event (the 82 clauses plus the own-subject rule), the oracle agrees on every event and every projection, G01 holds. 669 events in the 23 runs.

| Scenario | Designated terminal state | Actual | Events | Negatives refused |
|---|---|---|---|---|
| S01 bootstrap | blocked, `blocked_on_human` | reached | 19 | 2/2 |
| S02 direct | root DAG accepted | reached, no decompose, refine or replan | 13 | 2/2 |
| S03 nested | root accepted, plus `n:login`, the child aggregate and the delegating `n:auth` accepted | reached | 41 | 4/4 |
| S04 fidelity | root accepted after two replans, plus the node | reached | 47 | 4/4 |
| S05 falsification, reuse | root accepted, plus spike, library, extraction, build | reached | 56 | 4/4 |
| S06, S06b strategy | accepted, accepted | reached | 38, 55 | 3/3, 1/1 |
| S06c strategy | root accepted after one of two nodes of its revision was re-run, plus two refusals (a commit on pass-1 evidence, D096) | reached; n:b of dag:root@2 never ran | 31 | 2/2 |
| S07 trust | blocked, `blocked_on_human`, plus `n:doc`, the counterexample artifact and `dag:root@1` accepted (the world is feasible but ends waiting for a human) | reached | 50 | 4/4 |
| S07b, S07c | root accepted (regressions for D080, D081) | reached | 25, 19 | 1/1, 1/1 |
| S08 races | root accepted, plus `n:a`, `n:b`, `n:e`, `n:c@2`, `n:d@2` each accepted through a judgment of the attempt it integrated | reached | 74 | 4/4 |
| S09a impossible objective | halted `no_legal_action` | reached, root never accepted | 21 | 2/2 |
| S09b tiny budget | halted `budget_exhausted` | reached | 14 | 1/1 |
| S09c deadline | halted `deadline` | reached; a queued actor's own cancelled return is refused (D095) | 22 | 1/1 |
| S09d fuel | halted `fuel_exhausted` | reached | 17 | 1/1 |
| S09e no worker slots | root accepted | reached; the negative is a refusal now (D095) | 24 | 1/1 |
| S09f deep nesting | halted `no_legal_action` | reached | 25 | 1/1 |
| S09g review reserve | root accepted | reached | 23 | 2/2 |
| S09h, S09i | halted `deadline`; `blocked_on_human` | reached | 13, 11 | 1/1, 1/1 |
| S09j slots bound work | root accepted, with three queued-actor events refused `agent_not_active` on the way | reached; 0 accepted events from an actor never dispatched | 25 | 2/2 |
| S09k abort | halted `cancelled` | reached | 6 | 0/0 |

Feasible, blocked and impossible worlds end differently: success (`root_accepted`), blockage (`blocked_on_human` in S01, S07, S09i) and honest failure (`no_legal_action`, `budget_exhausted`, `deadline`, `fuel_exhausted`, `cancelled`), and an impossible world never accepts its root (G01.2). Probe4 of the G1 review, rerun (section 7a): 0 of the 8 infeasible worlds can be closed with a root acceptance by one scripted human accept, under three ways of choosing the evidence.

**S08, shown as it is.** Five workspace nodes race on one base. `n:e`'s first candidate `at:e1` (base `ss:0`) is judged `accept` and its integrate is `stale_base`. Its rebased candidate `at:e2` (base `ss:b2`) is then refused `missing_required_slot` on that stale judgment (the sheet's measures: the halt frontier lists `verify (n:e, slot:test)` and does not list `integrate n:e` at that point), is judged afresh, and integrates; `n:e`'s basis cites the judgment that names `at:e2`, and two judgments exist on `n:e`, one per candidate. Negative 2 drops the fresh verification and keeps the stale judgment: the rebased integrate is refused, `n:e` is never accepted, and since `n:e` is now a required outcome the designated outcome is not reached. Round 1 showed this row as a refusal while the same probe integrated on the stale judgment (D084); that hole is closed (D094, I10.6).

Key paths, event by event with dispositions, in the sheets: S03 checkpoint, review, reviewer finding, steer (epoch bump), acknowledgement under the new epoch, return, child aggregate commit, parent commit (`S03.md`); S05 falsify, selective staleness, new Idea reusing the verified library, extraction verified independently, build, root (`S05.md`); S08 the race and the rebased `n:e` (`S08.md`); S09j the refused queued-actor events and the honest path in turns (`S09.md`). In S05 the falsification staled exactly one subject (`n:build@2`) and left the spike, the library node and the library artifact valid.

### 2. Skipping a required judgment (negative tests)

Each scenario has negatives that drop a required judgment event and replay: the gate event is refused with the exact reason (`missing_required_slot`, `stale_dependency`, `required_uncertain`, `invalid_lifecycle` for a halt that is not honest, `no_worker_slot` for a dispatch past the slot bound) and the nested path is not completed. 45 negatives in 22 of the 23 scenario runs (S09k has none: its guard is an event inside the script), all refused for the exact reason, no clause violation in any replay. The round 1 count was 43; S06c and S09j each gained one.

**Where this falls short of the claim.** The pinned claim (v2) says a root DAG acceptance is the human's judgment on independent evidence and does not imply that the root's nodes were accepted. The rows that show it: in S03 (3 of 4 negatives) and S05 (1 of 4) the root DAG is still accepted when a judgment its own nested plan required was skipped (the sheets print both flags), and S06c accepts the root with `n:b` of its revision never run. That is D078 and D088, not fixed here and kept as a thesis question for FV09 (a typed "required node" needs a shape change). Round 2 narrowed it a little: a root now needs at least one workspace version an integration of its plan produced (D096), so a replan with no node re-run can no longer be accepted on pass-1 evidence. It does not need every node. The two holes G1 found in round 1's evidence, D083 (a queued actor can work without a worker slot; S09e negative 1 and S09j encoded it) and D084 (S08), are closed; both are refusals now.

### 3. Coverage of the required states

`evidence/FV04/coverage.md`, from the sampler that runs after every event of every scenario run (669 events): all nine parent node states (pending, blocked, ready, running, awaiting_verification, awaiting_review, accepted, failed, stale) and all eight sub-spec coverage tags (accepted, rejected, stale, provisional, delegated, reviewed, replanned, terminal) are reached, and all seven halt reasons. Gaps: none. The contract gives no derivation for the tags, so each is defined in `tests/scenarios/coverage.ts` and printed with its definition. G03 holds over the scenario set: decompose, refine, proposePlan and qualify each accepted, an orchestrator spawns an orchestrator, a verified subsolution is reused after a branch change, an old-revision acceptance survives a replan. The review-item status `decided` is never reached in any run (not part of R6).

### 4. S10: replay, restart, scale

`evidence/FV04/scenarios/S10.md`. Replay: every scenario trace folds to one canonical hash three ways (direct, through the replay file, with a fresh reducer), equal to the hash its run held. Restart: for every cut point of every trace, the folded prefix equals the held state and continuing reaches the same final hash; 18 driver runs killed mid-flight restart from the folded log alone, resume their pending effect tokens, end in a halt, have 0 clause violations and full oracle agreement.

**Scope of the stress run, stated plainly.** It is nested delegation with wait and wake: orchestrators spawn orchestrators and executors, yield, return and settle, on one fixed schedule. It contains no checkpoint, no review, no steering, no judgment, no integrate and no commit, so there is no checkpoint or review at depth. Supervision events at depth appear only in S03 (depth 2), and the review-request stall of S09h is not in this world. "Nested delegation does not deadlock at 1,092 frames" means exactly that.

Stress (full run): 1,092 logical frames (364 orchestrators, 728 executors), maximum delegation depth 6, peak runnable 4 of 4 slots, peak waiting 364, peak queued 485, 363 logical DAGs, 5,581 events all accepted, end reason `no_legal_action`, final hash replay-equal, restart at 10, 50 and 90 percent equal. The oracle agrees on all 5,581 events (every verdict and fuel charge; the six projections only after the last event). All 3,031 agent-authored events came from an actor that was `running` in the pre-state, which contract §8.1 rule 7 now requires (D095) and I03.T2 checks, so the slot bound bounds work and not only `dispatch`.

**Shortfalls.** The state and transition clauses are checked on the first 300 events and then every tenth, plus the final state in full: **829 of 5,581 events**, because the checks cost 3 to 170 ms each late in the run. It is reported as sampled, never as "after every event". Every event kind the run contains is checked at least once (seed 1, dispatch 159, proposePlan 135, requestSpawn 209, yield 81, submitReturn 122, settle 121, halt 1, as counted in the G1 review). Restart is a log fold with resumed tokens (A8), and the mock driver never answers `requestReview`, so that kind is not in the resumed set. Scaling findings (the halt legality check and the clause checks are quadratic in frames) are D092.

### 5. Carry-forward items

All rows below are Closed in `evidence/gates/carry-forward.md`, with these pointers, except D058, which is Deferred to FV07.

| Item | Result |
|---|---|
| S05 extraction stalls without a frontier row asking for the judgment | confirmed: the frontier never asks for a judgment on the produced `other` artifact; an unprompted verifier judgment is needed, then `extract` is listed (S05 measures) |
| S05 an artifact depending on an artifact with no sheet | confirmed: an orchestrator's unlisted output cannot be committed (`malformed_payload`) and an Idea cannot reuse it (`stale_dependency`) |
| S05 artifacts uncommittable after an orchestrator `refine` (D040) | confirmed: the new version has no sheet, the old one is `stale_version` |
| S04 a strengthened sheet needs a replan; spawns between the refine and the replan | confirmed: one spawn pinned the old contract and its attempt could not integrate (`stale_contract`); a spawn on the new version is `stale_contract` too; 2 replans in S04. The literal case "refine before any work starts" is not scripted (S04 refines after work, S08 with work in flight); the mechanism is shown (G1 non-blocking 5) |
| S06 re-verification cost | pass 2 cost the same as pass 1 (12 events, 14 fuel, 12 compute each); a replan costs 6.5 events and 8 fuel per node; no carry-over; a second replan cannot re-run a node past `maxRetries` (the key ignores the revision) |
| S06/S07 replans versus new artifact versions | S06 1 replan and 0 new versions, S06b 3 and 2, S07 1 and 0; after a recorded rejection a node can only be re-accepted through a replan |
| S07 a node stale by revocation under a still-accepted DAG | confirmed and measured: exactly the subjects whose basis lists `q:codex` went stale, `n:doc` was unaffected, the DAG aggregate stayed accepted (D088) |
| S08 expected outcome under A14 | restated in the S08 sheet: a late completed return under an old epoch is recorded as an `observation`, closes the frame and cannot integrate |
| S09 budget halts that interrupt active work | 3 of 3 legal `budget_exhausted` halts probed had active work (D090) |
| S09 runs that stall on a question-less `requestReview` | 1 run is stalled by it alone (S09h); S09c shows it also blocks the quiet halts |
| D058 (`no-self-acceptance` mutant survives every predicate) | Deferred to FV07: no scenario reaches it naturally |

### 6. Defects found by the scenarios

Fixed in round 2, each logged first: D094 (core, oracle, contract v3.4, I10.6, guard `attempt-judged`), D095 (core, oracle, contract v3.4, I03.T2, guard `sender-running`), D096 (core, oracle, contract v3.4, the narrowed I13.4, guard `evidence-produced`). Fixed in round 1: D075, D077, D080 (core), D081 (oracle), D082 (core). Reported, not fixed, each with its route: D078 and D088 (aggregate independence, FV09 thesis), D085 (a no-op refine resets the retry bound), D086 (revocation rolls nothing back, a revoked key can still buy a reviewer), D087 (G01.2 reads only the latest revision), D089 (the review reserve is gated by a label), D090 (a budget halt can cut off active children), D091 (the frontier lists a replan that cannot help), D092 (cost). D097 records two oracle behaviours the oracle's author fixed to match the text (a `reject`-aggregate subject listed as an `integrate` candidate by the halt frontier, and the first-inserted instead of the smallest-ID accept cited in a basis); it was logged after the fix, and no corpus event reached either path. The closing record of this round is D098.

### 7a. What the evidence does not show

- **Independence of the oracle.** The v3.4 rules are independent of the reducer's code (section 0) but not of this builder's reading of the contract: the oracle agent read the contract's predicates, which this builder wrote. The rules of round 1 (D075, D077, D080, D082, the v3.2 drift fixes and `planIdentity`) were written on both sides in one sitting, so agreement on them is not independent evidence. The oracle keeps explicit `U(...)` markers for identity details the contract writes only as "unique"; no corpus event reached one (0 abstentions).
- **The root acceptance.** Pinned claim v2 says it does not imply the nodes were accepted, and the evidence agrees (S03, S05, S06c, S07). Probe4 of the G1 review (a human accept citing a workspace version, then `commit` and `halt root_accepted`, in each infeasible world): verbatim, citing the seed head `ws:root@1`, 0 of 8 worlds close (S09a, b, c, f, h, i, k refuse the commit `missing_required_slot`; S09d is already halted on fuel); citing the latest version of the DAG's workspace, 0 of 8; citing every workspace version and every other-artifact version in state at once, 0 of 8. The count is 0 because none of the eight worlds ever integrated a node, so no workspace version beyond the seed head exists. That is a property of those scripts, not of the rule: one integrated node under the plan is enough for one human accept to close a world whose other nodes failed (S06c shows it in a feasible world), and no S09 script has such a world.
- **Scripted mocks.** Every semantic choice in S01 to S09 is the script's. These worlds show what the reducer permits and refuses, not what real models would do. The scenario DSL names the judged attempt where a script depends on it (S08) and otherwise defaults a node judgment to the node's latest completed work attempt under the contract, which is what a real test run or reviewer is shown.
- **The hostile catalogue is unchanged.** It has no class for stale verdicts, queued senders or seed-head evidence; those rules are exercised by unit fixtures and scenarios. 8,508 instances over 100 seeds, 0 mismatches.
- **A veto outlives its candidate.** A `reject` names an attempt but vetoes the contract version (I04.3), so a rebased candidate after a reject needs a strengthened contract and a replan, as before (§18).
- **Evidence regenerated by this phase that other phases own.** `evidence/FV03/hostile-histogram.md` and `import-graph.md`, `evidence/FV02/guard-sites.md` (40 guards) and `transition-coverage.md` (core edits). `evidence/FV03/early-differential.md` is untouched.
- The scenarios in `npm test` are deterministic and fast; the 1,000+ frame record is only in `npm run fv04:scenarios`. `npm run verify:quick` leaves `S10.md`, its trace and `outcomes.md` alone.

### 7. Commands, with their real output

```
$ npm run typecheck
> tsc --noEmit -p .
(no output, exit 0)

$ npm test
 Test Files  40 passed (40)
      Tests  1142 passed (1142)
   Duration  24.25s

$ npm run fv04:scenarios
OK: 23 scenario runs, S10 ok; coverage gaps: none

$ npm run fv04:diff
Total | 2262 | 21852 | 21852 | 0 | 0 | 0 | 0 | 0 | 0 | 0
```

```
$ npm run weaken        (run once, alone, last; contract/ is byte-identical afterwards)
...
V36 frontier: verify row dropped: KILLED  Tests ...
V43 frontier: integrate ignores workspace freshness and attempt binding: KILLED  Tests ...
V46 aggregate: the work's own agent may accept: KILLED  Tests ...
V51 I13.4 any ref is independent evidence: KILLED  Tests ...
Z01 I10.6 dropped: KILLED  Tests ...
Z02 I10.6 any named attempt suffices: KILLED  Tests ...
Z03 I03.T2 dropped: KILLED  Tests ...
Z04 I03.T2 a queued or waiting actor may act (v3.3): KILLED  Tests ...
Z05 I13.4 the seed head counts: KILLED  Tests ...
Z06 I13.4 any revision of the DAG counts: KILLED  Tests ...
Z07 I13.4 a delegated DAG's versions never count: KILLED  Tests ...
Z08 I13.4 delegation is followed one level only: KILLED  Tests ...
Z09 verify row: any judgment covers an attempt of a workspace-writing node: KILLED  Tests ...
Z10 verify row: an attempt that can never integrate still owes a judgment: KILLED  Tests ...
Z11 halt integrate row needs no judgment of the attempt: KILLED  Tests ...
Z12 acceptsAttempt: an accept of any attempt counts: KILLED  Tests ...
Z13 acceptsAttempt: the accept need not be applicable: KILLED  Tests ...
Z14 acceptsAttempt: the work's own author may judge it: KILLED  Tests ...
every weakening turns the suite red
(155 of 155 weakenings KILLED, 0 SURVIVED, 0 patterns missing; 21:52 to 22:58; the 18 entries above are the ones this round added (Z01 to Z14), re-pointed to the lines that now hold the rule (V36, V43, V51) or re-killed with a new test after V46 survived once; the other 137 are unchanged)
```

## Status

READY FOR G1 RE-REVIEW (round 2). The three decisions of the coordinator's G1 r1 row are done: D094 (a judgment names the attempt it judged; `integrate` needs an accept of the integrated attempt; clause I10.6), D095 (only a `running` actor authors an agent event; clause I03.T2) and D096 (I13.4 counts only a workspace version an integration of the plan produced), in contract v3.4, the reducer, the separately written oracle, the mocks and the scenarios. typecheck, test (1,142), `npm run fv04:scenarios` (23 runs, 669 events, 0 violations after every event, S10 ok, no coverage gaps) and `npm run fv04:diff` (21,852 events, 0 disagreements) pass; weaken passes (155 of 155 weakenings killed, `contract/` byte-identical afterwards, typecheck and test rerun green). S01 to S10 each reach their designated terminal state, feasible, blocked and impossible worlds end differently, every required state is reached, S08 now needs a fresh verification of `at:e2` and its negative 2 is a refusal, and 0 of the 8 infeasible worlds close with one scripted human accept under three ways of choosing the evidence.

What stays open, as the pinned claim v2 says: a root DAG acceptance is the human's judgment on independent evidence and does not imply the root's nodes were accepted (D078, D088; S03, S05, S06c, S07 show it). D096 narrows it, it does not close it. The stress run is nested delegation with no checkpoint, review, judgment or commit, and its clause checks are sampled (829 of 5,581 events). The v3.4 oracle rules are independent of the reducer's code but not of this builder's reading of the contract predicates. Also open: D085 to D092, and D058 (Deferred to FV07).
