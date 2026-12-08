# G1 review, round 2: Full mocked lifecycle is executable

## Independent agent review (not human)

Reviewer: a fresh Claude agent that wrote no FV02, FV03 or FV04 code and no earlier review. Commit reviewed: `674be72`, clean tree. Scope: `git diff f413b0d 674be72`, and whether that diff clears the round-1 findings in `evidence/gates/G1-review.md`. Inputs: that review, the last two rows of `evidence/coordination-log.md`, the pinned claim v2 in `evidence/FV04/results-sheet.md`, and the v3.4 changelog, §6 "Attempt binding", §8.2 and §18 of `docs/contract-v3.md`. I checked the builder's Evidence and Status sections against my own runs and did not take them on trust.

## Verdict: PASS

Both blocking findings from round 1 are cleared.

- **B1 (D084) is cleared.** `integrate` now refuses an attempt that has no applicable accept naming it on a required slot. I tried nine ways to integrate an attempt that no required-slot judgment named. The reducer refused every one, and the oracle agreed on every event.
- **B2 is cleared by claim v2.** The Evidence and Status sections are honest against v2.
- **D083 is closed.** No agent event kind gets past the running-sender rule.
- **D096 works as pinned.** Probe4 now closes 0 of 8 infeasible worlds.

One residual remains. A world with one integration can still be closed by a single human accept. Claim v2 and §18 cover it, so it is reported below and does not block. The non-blocking findings are for the FV05 and FV06 briefs. None of them refutes a sentence of claim v2.

## What I ran at `674be72`

- `npm run typecheck`: no output, exit 0.
- `npm test`: `Test Files 40 passed (40)`, `Tests 1142 passed (1142)`, 24.56 s.
- `npm run fv04:diff`: exit 0. `evidence/FV04/differential.md` was rewritten byte for byte and `git status` stayed clean. Its total row is `| **Total** | 2262 | 21852 | 21852 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |`.
- `npm run fv04:scenarios`, run in a scratch copy: `OK: 23 scenario runs, S10 ok; coverage gaps: none`, 2 min 33 s. Only `S10.md` and `S10-stress-summary.json` changed, and only in timing fields (elapsed time, ms per event, and the cost table). No other number changed.
- The oracle import boundary. `scripts/import-scan.ts` has no CLI. It runs as `tests/fv01-boundaries.test.ts`, which passes (8 of 8). In a scratch copy I added `import { subjectKey } from "../../core/model.js"` to `tests/oracle/apply.ts`. The test then failed with rule `R1`, so the check works. Every import in `tests/oracle/` is `../../contract/*` (type-only), a file in the same folder, or `vitest`.
- I did not run `npm run weaken`, as briefed. The coordinator reports 155 of 155 weakenings killed at this head.

Each probe is a scratch file run with `npx tsx`. I changed no repository file except this review. The appendix lists the sources.

## Check 1: B1 / D094 is cleared

The S08 trace (`evidence/FV04/traces/S08.json`) shows:

- `verifyE1` accepts `at:e1`.
- `integrateE1` is REFUSED `stale_base`.
- `retE2` creates `at:e2`.
- `integrateE2Stale` is REFUSED `missing_required_slot`.
- `verifyE2` accepts and names `at:e2`.
- `integrateE2` is accepted.

S08 negative 2 drops `verifyE2`. In my replay of all 45 negatives, it is refused `missing_required_slot` and does not reach the designated outcome, because `n:e` is now a required outcome. All 45 negatives are refused with the expected reason, with 0 clause violations. These rows still reach the designated outcome, as round 1 found, and each is disclosed under v2:

- S03 negatives 1 to 3 and the S05 extraction negative: the root is accepted, but not all required outcomes are.
- S04 negative 1: the early gate is re-established later.

Probe A and probe D try to integrate a candidate that no required-slot judgment names. Each probe was compared with the oracle.

| Probe | Trace | Result |
|---|---|---|
| P1 | The stale `at:e1` is judged, then rebased to `at:e2` and integrated with no new verification | `missing_required_slot`. The halt frontier owes `verify (n:e, slot:test)` and does not list `integrate n:e` |
| P2 | The rebased executor reuses attempt ID `at:e1` with a new snapshot | The return is `malformed_payload`, and `integrate at:e1` is `stale_base` |
| P3 | The rebased executor reuses snapshot ID `ss:e1` with a new parent | The return is `malformed_payload`. `ss:e1.parent` stays `ss:0` |
| P4 | A judgment names `at:e2` before `at:e2` exists | The judgment is `unknown_ref`, and the later integrate is `missing_required_slot` |
| P5 | Two required slots: test names `at:e2`, lint names the stale `at:e1` | `missing_required_slot` |
| D3 | Required test and review slots: the review names the stale `at:e1`, the test names `at:e2` | `missing_required_slot` |
| P6 | The accept names no attempt | The judgment is accepted, and the integrate is `missing_required_slot` |
| P7 | An accept on `n:e` names another node's attempt (`at:a1`) | The judgment is accepted (the attempt only has to exist), and the integrate is `missing_required_slot` |
| P9 | The same attempt is integrated a second time | `invalid_lifecycle` |
| D1 | A workspace-writing node is accepted through `commit` with only the stale accept | `invalid_lifecycle`, because such a node accepts only through `integrate` (§8.2 `commit` row) |
| D2 | One required slot and one optional slot: the optional slot names another attempt | Accepted. Only required slots bind, as §6 states. The core's `slotResults` filters to required slots (`core/model.ts:247`), and the oracle agrees |

Every probe has 0 clause violations, and the oracle agrees on every event.

Guard-disabled run. I ran the scenario DSL on `makeStep` with `attempt-judged` disabled. S08 then shows 41 events that violate I10.6, and the oracle agrees on only 33 of 74 events. So the clause check and the oracle comparison both catch the missing guard.

## Check 2: D083 / D095

Rule 7 is one generic check at `core/engine.ts:77`. It runs for every event with `actor.kind === "agent"` after the schema, ID and stamp checks and before any kind-specific code: `a.status !== "running"` gives `agent_not_active`. The oracle writes the same rule separately (`tests/oracle/rules.ts:215`). `yield` and `ackSteering` lost the per-kind status tests that this check makes unreachable. Since no agent event reaches kind-specific code without passing rule 7, no event kind can get past it.

Probe B. I took every accepted agent-authored event in the 23 scenario traces and replayed it from its pre-state, with the sender forced to `queued`, then `waiting`, then `returned`. The reducer refused 633 of 633 replays `agent_not_active`. They cover 13 kinds: ackSteering, cancel, checkpoint, decompose, proposeIdea, proposePlan, proposeSteering, raiseQuestion, refine, reportDivergence, requestSpawn, submitReturn and yield. `proposeProblem` and `selectIdea` appear in no trace. My hand-built payloads for them failed the schema check (rule 5, which comes first), so for those two kinds the evidence is the generic check at line 77, not a run. This probe gives no oracle result. Its oracle column was a harness artefact: `compareWithOracle` builds a fresh oracle model, and I handed only the reducer a forged mid-trace state. For the oracle side, the evidence is the following run. With `sender-running` disabled, S09c and S09j violate I03.T2 (1 and 3 events), and the oracle diverges (12 of 22 and 3 of 25 events agree). `tests/oracle/v34.test.ts:206` also tests queued and waiting senders for each agent kind.

## Check 3: I13.4 narrowing (D096)

Probe4 verbatim: 0 of 8 infeasible worlds close. In S09a, b, c, f, h, i and k the human's accept is recorded, but the commit is `missing_required_slot` and `halt root_accepted` is `invalid_lifecycle`. S09d had already halted on fuel. Every one of the eight worlds has 0 integrations and 1 `ws:root` version. The builder also reports two other evidence choices (the latest workspace version, and every version at once). I did not run those. Their result follows from those counts, so I label it inferred.

Probe C part 2 is a new world. It is impossible, with two workspace nodes. `n:ok` integrates (`ws:root@2`). The test runner rejects `n:x`, and its integrate records the rejection. Then neon returns `blocked`.

- **2a.** The human accepts `dag:root@1` citing `ws:root@2`. The commit is ACCEPTED and `halt root_accepted` is ACCEPTED, with 0 clause violations and the oracle agreeing on 19 of 19 events. Only the scenario goal check flags it (`G01.2: impossible world accepted its root DAG`).
- **2b.** The same world with the seed head cited: the commit is `missing_required_slot`.
- **2c.** An identical replan to `dag:root@2`, with nothing re-run and `ws:root@2` (produced under `dag:root@1`) cited: the commit is `missing_required_slot`.

So one produced version still lets a single human accept close an impossible world. This is residual, not blocking. Claim v2 says that a root acceptance is the human's judgment on independent evidence and does not imply that the nodes were accepted. Contract §18 (`docs/contract-v3.md:670`) and results-sheet §7a state this exact case.

Guard-disabled run. With `evidence-produced` disabled, S06c violates I13.4 (12 events), and the oracle diverges (19 of 31 events agree).

## Check 4: oracle independence

The oracle imports no `core/` code, and the planted-import test above shows that the scanner catches one. I compared the v3.4 helpers side by side. The oracle's `acceptsNaming` (`tests/oracle/model.ts`) is written per slot and returns the cited judgments. The core's version (`core/model.ts`) is a single `every`/`some` predicate over `SlotResult`. The core's `delegatedTo` is recursive, and the oracle's `delegatedDags` is an explicit work-list.

The oracle's helpers are not copied from `core/`. They are close to copies of `contract/invariants.ts`, though. The oracle's `delegatedDags` (`seen`/`out`/`todo.pop()`) and the attempt filter in its frontier's `integrable` match `delegatedDags` and the `integrable` filter in `contract/invariants.ts` almost line for line. The builder wrote those contract predicates. Results-sheet §0 and §7a disclose this. The reducer and the oracle are independent as code. Their agreement on the v3.4 rules is still only two readings of one author's predicates (non-blocking 3).

## Check 5: B2, and whether Evidence and Status are honest

- **Claim v2.** The coordinator wrote v2 with a version number and a date, kept v1 as superseded, and logged the edit (`coordination-log.md`, row "G1 r1"). Its wording is round 1's suggested wording plus the attempt-binding sentence. Round 2 makes that sentence true.
- **Evidence numbers.** I checked these against my runs and found no gap: 1,142 tests, 2,262 traces and 21,852 events at 0 disagreements, 23 runs, 45 of 45 negatives refused, S06c at 31 events, S08 at 74, probe4 at 0 of 8, and S10 equal except for timing.
- **Shortfalls.** Results-sheet §2 and §7a state each shortfall against v2: S03, S05, S06c and S07 for D078 and D088, and the one-integration residual, worded as "a property of those scripts, not of the rule". The stress section still says the run is delegation only and that its clause checks are sampled.
- **S06c rewrite.** The rewrite is disclosed. The script note (`tests/scenarios/s06.ts`) says that the variant used to be the D088 exhibit, with no node re-run. `evidence/FV04/scenarios/S06.md` describes the new path and its refused first commit. The D096 decision row predicted the change ("S06c ... refused, so it changes"), and the coordinator logged it ("S06c rewritten"). Non-blocking 5 covers two small wording gaps.

## Blocking findings

None.

## Non-blocking findings

1. **Attempt binding is a claimed label.** Probe P8 shows it. A reviewer is spawned with `reviews: { agent: "ag:e1", target: n:e }` on base `ss:0`. It returns an accept that names `at:e2`, the rebased candidate of a different executor (`ag:e2`, on base `ss:a1`). The test runner also names `at:e2`, and `integrate at:e2` is ACCEPTED. I10.6 holds, the oracle agrees, and no clause is violated. The reducer checks that the attempt exists (rule 8), and that a reviewer's judgment has the reviewer's target subject and contract (`core/h-actors.ts:216-218`). It does not check the attempt against `reviews.agent` or against the reviewer's base. For an external test runner nothing structural can be checked. For a reviewer, the reducer does hold the assignment. This does not refute v2, because the integration rests on a judgment that names its attempt. Smallest tightening, if FV05 wants it: when `reviews.agent` is set, a reviewer's `attempt` must belong to that agent, else `role_not_permitted`.
2. **I10.6 binds only workspace-writing nodes.** A node accepted by `commit` (no `allowedWrites`) still counts an accept from any attempt, by design (§6 "commit ignores attempt"). FV05 and FV06 should state I10 with that scope, not as "every acceptance".
3. **Agreement is two readings, not three.** The v3.4 oracle helpers mirror `contract/invariants.ts` (check 4), and the reducer's author wrote those predicates. Results-sheet §0 lists nine ambiguities that the oracle agent resolved. All nine match the reducer's reading. Agreement on those nine points is therefore weak evidence.
4. **Thin coverage of the new rules.** Each new guard is caught by one or two scenarios: `attempt-judged` by S08 only, `sender-running` by S09c and S09j, and `evidence-produced` by S06c. The hostile catalogue has no class for any of them (disclosed). The weakenings and unit fixtures carry the rest. FV05's generators should produce stale verdicts, queued senders and seed-head evidence.
5. **Small wording gaps.** The D088 row in `evidence/defects.md` still describes the old S06c ("the root is accepted after a replan with no node re-run"). D098 explains that open rows stay unedited, but a reader of D088 alone gets the old behaviour. Results-sheet §1 describes the new S06c without one sentence saying that the round-1 exhibit was replaced.
6. **The DSL defaults the judged attempt.** `Run.judgedAttempt` (`tests/scenarios/dsl.ts:178`) names the node's latest completed work attempt when a script names none. Scripts other than S08 get the binding by default. That is a reasonable model of "what the assessor was shown". It also means a scenario can bind to an attempt its author never thought about. This is a harness property, not a reducer property.
7. **Not probed.** Whether a produced workspace version still counts under I13.4 after its integrated node is later falsified or revoked. I read the predicate, and it does not look at the node's standing. FV05 should state whether that is intended.

## Items the FV05 and FV06 briefs must carry

- I10.6 as written: binding applies to `integrate` only, on required slots only, and a `reject` or `uncertain` vetoes the contract version whatever attempt it names (§6, §18).
- `Judgment.attempt` is a claimed label. Its only structural check is that the attempt exists. A model of "verified the exact candidate" must not assume more (non-blocking 1).
- Rule 7 now requires `running`, with I03.T2. A TLA model of N worker slots that follows this rule does bound work.
- I13.4 needs one produced workspace version of `d@v` or of a delegated DAG (any revision, transitively), not every node. A single human accept still closes an impossible world that produced one (probe C 2a). G01.2 catches it at the scenario level, and the reducer does not. D078 and D088 stay on the FV09 thesis list.
- The oracle and the reducer agree on v3.4 as two readings of the builder's predicates (non-blocking 3).
- Carried from round 1 and unchanged: the stress run is delegation only and sampled (829 of 5,581 events), D085 to D092 are open, and D058 is deferred to FV07.

## Appendix: probe sources

Run from the root of a scratch copy at `674be72` with `npx tsx <file>`. For the guard-disabled runs, `tests/scenarios/dsl.ts` in the copy gets round 1's one-line swap of `step` for `makeStep(new Set(process.env.DISABLE...))`, and is then run with `DISABLE=<guard>`. The source files are kept at `/tmp/claude-1000/-home-ubuntu-code-coding-agent/05345679-d0a5-444b-affb-82cecee7e424/scratchpad/probe/` (`pA.ts`, `pB.ts`, `pC.ts`, `pD.ts`, `p1.ts`, `p3.ts`). That directory is temporary, so the core of each probe is summarised here.

- **pA.ts (P1 to P9).** It seeds two workspace nodes, `n:a` (test) and `n:e` (variable slots), with `maxRetries: 3`. `ag:a1` and `ag:e1` return on `ss:0`. `n:a` is verified with `attempt: "at:a1"` and integrated (head `ss:a1`). Each probe then continues as in the check 1 table. For example, P8 spawns `ag:rv` with `role: "reviewer"`, `purpose: "review"`, `base: "ss:0"` and `reviews: { agent: "ag:e1", target: n:e, key: KEY.codex }`, dispatches it, then spawns `ag:e2` on `ss:a1`, which returns `at:e2`. `ag:rv` returns `judgments: [r.review("ag:rv", n:e, sheet:e@1, "accept", [], { attempt: "at:e2" })]`, then the test runner judges with `attempt: "at:e2"`, then `integrate at:e2`. Every probe ends with `compareWithOracle(step, r.events)`.
- **pB.ts.** For each trace in `evidence/FV04/traces/*.json` except the stress summary, it folds the log with `step`. For each accepted event with `actor.kind === "agent"`, it re-steps the event from `{ ...prev, agents: { ...prev.agents, [id]: { ...a, status } } }` for `status` in `queued`, `waiting` and `returned`, and tallies the rejection reasons by kind.
- **pC.ts.** Part 1 is round 1's `probe4.ts`, unchanged. Part 2 seeds `n:ok` and `n:x` (test slots, with writes `ok` and `x`). It integrates `n:ok` (`ig:ok`, giving `ws:root@2`), rejects `at:x1` and integrates it (recording the rejection), optionally replans to an identical `dag:root@2`, and lets neon return `blocked` and settle. Then `r.human(dag@v, sheet:root@1, "slot:human", "accept", [ws:root@cite])`, `commit` and `halt root_accepted`, with `g01` evaluated on `feasible: false`.
- **pD.ts.** D1 commits workspace-writing `n:e` on the stale accept. D2 adds an optional deterministic `slot:opt` whose accept names `at:e1`, while the required test slot names `at:e2`. D3 has the reviewer name `at:e1` and the test name `at:e2`. D4 is the inconclusive queued `proposeProblem` and `selectIdea` attempt (its payloads were `malformed_payload`).
- **p1.ts.** Round 1's `probe.ts`, printing only the scenarios that fail to reach their outcome, have violations, or disagree with the oracle.
- **p3.ts.** Round 1's `probe3.ts`, plus a count of refused negatives (45 of 45).
