# G1 review: Full mocked lifecycle is executable

## Independent agent review (not human)

Reviewer: a fresh Claude agent that wrote no FV02, FV03 or FV04 code and no earlier review. Commit reviewed: `db0b7f6` ("FV04: S01-S10 scenarios, differential to zero, core fixes D075/D077/D080/D082"), clean tree. Inputs: the pinned section of `evidence/FV04/results-sheet.md`, `docs/fv-plan.md` § FV04, `docs/fv-subspec.md`, `docs/contract-v3.md` (v3.3), `core/`, `sim/`, `tests/`, `scripts/fv04-*.ts`, `evidence/defects.md` (D067 to D093) and `evidence/gates/carry-forward.md`. My job was to refute the pinned FV04 claim.

## Verdict: REVISE

Everything runs, and the checks are not vacuous. The first sentence of the claim fails as pinned, in two places. Neither failure is a reducer bug against contract v3.3. Both are gaps between the pinned sentence and what the contract guarantees. One of them, D084, is also a contract gap against sub-spec I10 and I13. A user of the real system would hit it, because code that was never tested can be integrated. The gate clears after the coordinator records a versioned edit of sentence 1 and a written decision on D084 that FV05 and FV06 read before they model I10. A reducer fix for D084 is recommended but not required for G1.

## What I ran (my own runs at `db0b7f6`)

- `npm run typecheck`: `tsc --noEmit -p .`, no output, exit 0.
- `npm test`: `Test Files 39 passed (39)`, `Tests 1076 passed (1076)`, 22.58 s, exit 0.
- `npm run fv04:diff`: `Total | 2253 | 21708 | 21708 | 0 | 0 | 0 | 0 | 0 | 0 | 0`, no divergences, no abstentions, exit 0. It rewrote `evidence/FV04/differential.md` byte for byte. `git status` stayed clean.
- `npm run fv04:scenarios` ran in a scratch copy of the tree, because it rewrites `evidence/FV04/`. Output: `OK: 23 scenario runs, S10 ok; coverage gaps: none`, exit 0, 2 min 31 s. Only `S10.md` and `S10-stress-summary.json` changed, and only in timing fields: elapsed 103.9 s against 99.5 s, and the cost table. The final hash, frames, events, peaks and every other number are identical.
- I did not run `npm run weaken`, as briefed. The coordinator reports 141 of 141 killed at this head.

Probes I wrote and ran in the scratch copy (not committed, and no repository file was changed):

- **Guard-disabled reducer under the scenario DSL.** I swapped `step` in `tests/scenarios/dsl.ts` for `makeStep(new Set([guard]))` and ran every scenario in lenient mode.
  - `child-integration` off: S03 shows 13 events with clause violations (I04.1, I06.4, I12.2, I06.T1), and the oracle diverges at a projection.
  - `veto` off: S04, S07 and S07b violate I04.2 and I04.3 (2, 19 and 11 events), and the oracle disagrees.
  - `aggregate-independent` off: the oracle disagrees in 8 scenarios, and none reaches its outcome.
  - `epoch-check` off: the oracle diverges in S08.
  - The vitest suites `tests/scenario-s0*` go red for each of these guards and for `stale-commit-recheck` and `required-verifier`.
  - Result: the check after every event and the oracle comparison are not vacuous.
- **Every negative replayed.** 43 negatives in all. The gate is refused with the expected reason in all 43. These still reach the designated outcome: S03 negatives 1 to 3 and the S05 extraction negative (root DAG accepted, nested `required` not reached), S04 negative 1 (an early gate that the path re-establishes later, disclosed), and S09e (D083, disclosed). Nothing else is hidden behind `required`.
- **Root commits per world.** No infeasible world (S09a, b, c, d, f, h, i, k) commits any `dag:root` version.
- **Infeasible worlds with a human accept added.** In each infeasible world I appended one human accept of the latest root DAG, citing the untouched seed workspace `ws:root@1`, then a `commit` and `halt root_accepted`. All three events were accepted with 0 clause violations in S09a, b, c, f, h, i and k. S09d is already halted on fuel.
- **Stress quick shape with `slot-release` off.** The run stalls at event 45 with 21 actors active, reports 35 I12.1 violations, and the oracle diverges. The intact run reaches `no_legal_action` with 120 frames, 4 of 4 slots and 613 of 613 events agreeing. The stall detector works.

## Blocking findings

### B1. S08's positive path integrates a candidate that no judgment was about (D084)

Evidence:

The S08 trace (`evidence/FV04/scenarios/S08.md`, key path "probe", rows 1 to 6) and the script agree:

- `ev:s08-014` (`retE1`, `tests/scenarios/s08.ts`) returns candidate `ss:e1`, based on `ss:0`.
- `ev:s08-016` (`verifyE1`, `s08.ts:84`) records the test runner's accept on `dag:root@1/n:e` under `sheet:e@1`. At that point `ss:e1` is the only candidate.
- `ev:s08-019` (`integrateE1`, `s08.ts:87`) is refused `stale_base`.
- `ev:s08-033` (`retE2`) returns the rebased candidate `ss:e2` on `ss:b2`.
- `ev:s08-034` (`integrateE2`, `s08.ts:107`) is ACCEPTED. No judgment was recorded after `ss:e2` existed. The sheet's measures say so: "rebased integrations accepted on a judgment recorded before the rebased candidate existed: 1", "judgments on n:e at its integration (all made on the stale ss:0 candidate): 1", and "runVerifier pending for n:e after its integration: 1".
- A second test-runner accept for `n:e` (`verifyE2late`, `s08.ts:170`) arrives later, after `n:e` is already accepted. It drains the pending `runVerifier`. It is not tied to `ss:e2` either, and it plays no part in the acceptance.
- `ss:e2` is the parent of `ss:d1` (`s08.ts:153`), and `ss:d1` is the parent of `ss:c3` (`s08.ts:159`). So `ws:root@6`, the evidence for the human's accept of `dag:root@2` (`s08.ts:176`), contains a candidate that was integrated before any judgment about it existed.
- `n:e` is one of the 3 nodes in the G03.4 measure "revision-1 nodes accepted before the replan and still valid accepted".

Cause:

- `Judgment` has no attempt or candidate field (`contract/records.ts:109-122`).
- Slot results select judgments by subject key, contract and slot only (`core/model.ts:217`).
- Contract I10.1 to I10.5 (`contract/invariants.ts:87-91`) have no clause for the sub-spec I10 obligation "conflicting writes require new verification" (`docs/fv-subspec.md` §7, I10 row). The sub-spec I13 obligation "sheet references exact attempt" fails for judgments in the same way.
- The reducer follows the contract. This is a contract gap, not a reducer bug.

Why it refutes the claim: S08's designated path contains an acceptance whose required test judgment is about a different candidate. In substance, the required judgment of the integrated code was skipped. That is the first "would refute" line. The results sheet then counts S08 negative 2 ("skip the only n:e judgment (made on the stale candidate): the rebased integrate is refused") among the 43 refused negatives, but that row demonstrates the hole rather than closing it.

Smallest fix that clears G1: the coordinator records, in `evidence/coordination-log.md`, that contract v3.3 I10 and I13 are narrower than the sub-spec on candidate binding. The S08 sheet shows negative 2 as a finding row (`finding: "D084"`), as S09e does. The record must also choose one of two options before G2:

- (a) The reducer fix below lands before FV05 starts, so FV05 and FV06 verify I10 as the sub-spec states it.
- (b) The fix waits for FV08. FV05 states I10 as the sub-spec does, that property fails on the current reducer, and G2 reports I10 as open with D084 as the counterexample. G2 does not count I10 as verified.

I recommend (a). Under (b), FV06's TLA model would have to encode either the reducer's weaker rule or a property that fails on purpose.

Recommended fix, small but a shape change: add `attempt` to `Judgment` for nodes whose target has `allowedWrites`. `integrate` then requires each required slot's cited judgment to name the integrated attempt, else `missing_required_slot`. Add a clause I10.6 with a violating example, and model the same rule in the oracle. S08's probe flips to refused, and the script re-judges `ss:e2`.

### B2. Sentence 1 fails as pinned at the root (D078, D088)

Evidence:

- `evidence/FV04/scenarios/S03.md`, negative table: rows 1 to 3 print "Designated reached: yes". My replay of every negative agrees, and so does S05's extraction negative.
- The vitest negatives pass only because they assert `reachedAll` (`tests/scenarios/check.ts:39`). `reachedAll` (`tests/scenarios/dsl.ts:208`) conjoins a builder-added `required` list, while `worldOf` (`dsl.ts:210`) gives G01 only `designated`.
- S06c accepts the root after a replan with no node re-run. In S07, `dag:root@1` is accepted while `n:doc` is still running, and it stays accepted after `n:impl` goes stale. S07 itself ends `blocked_on_human`.
- The builder's own status line says the claim "is only partly true".

Cause: the DAG aggregate is judged on its own sheet only (`core/h-verify.ts:45-55`, `judge`). The design is deliberate and has written backing:

- Contract §6 (`docs/contract-v3.md:263`) and §18 (`contract-v3.md:654`) state it.
- The parent spec says a DAG sheet "can be evaluated at checkpoints before all nodes finish" (`docs/parent-spec-v0.2.md:398`).
- The sub-spec says "No implicit all node passes = root done" (`fv-subspec.md` §5).
- The sub-spec I12 obligation "parent cannot close accepted until required child integration" is clause I12.2 (`contract/invariants.ts:104`), at the delegating node, and the reducer holds it: S03 `refuseCommitAuth` is `stale_dependency`.

So D078 is neither a reducer bug nor a clause gap. It is a claim that says more than the contract guarantees. No required slot of any committed subject was skipped. What fails is the reading that "root accepted" implies that the plan's judgments ran.

Smallest fix that clears G1: a versioned coordinator edit of sentence 1, logged in `evidence/coordination-log.md`. Suggested wording: "S01 to S10 each reach their designated outcome, defined as the root outcome plus the nested acceptances listed per scenario, and every gate refuses a skipped required judgment for its own subject. A root DAG acceptance is the human's judgment on independent evidence. It does not imply that the root's nodes were accepted (D078, D088)." No core change before G2. Keep D078 on the FV09 thesis list.

## Non-blocking findings

1. **D083: queued and waiting actors may work.** Rule 7 accepts any event from an actor whose status is `queued`, `running` or `waiting` (`core/engine.ts:77`, `core/model.ts:15`). The contract permits this (§8.1 rule 7), so it is a contract gap against the §15 chart and the sub-spec's "bounded runnable slots". It refutes no pinned sentence. The stress run measures 3,031 of 3,031 agent-authored events from `running` senders (`scripts/fv04-s10.ts:100-109`), and the stress driver only takes turns from `dispatchTurn` effects. S09e negative 1 and S09j encode the hole as passing expectations, so a fix will turn them red, which is the intended signal. Put D083 in the FV05 and FV06 briefs, because a TLA model of "two workers" that follows rule 7 would not bound work.
2. **Stress sampling.** Clause checks are sampled: 829 of 5,581 events, the first 300 events and then every tenth. Every event kind in the run is checked at least once: seed 1, dispatch 159, proposePlan 135, requestSpawn 209, yield 81, submitReturn 122, settle 121, halt 1. The sampling does not weaken the deadlock claim. The reducer judges every event, the oracle compares every verdict and fuel charge, the loop's stall branch runs on every pass, and the final halt is reducer-accepted. It only qualifies "invariant report after every event" for S10.
3. **What the stress run covers.** The run contains only delegation events. It has no checkpoint, review, steering, judgment or commit, and it follows one fixed schedule. "Nested supervision does not deadlock at 1,092 frames" therefore means nested delegation with wait and wake. Supervision events at depth appear only in S03 (depth 2). S09h shows a review-request stall that the stress world leaves out.
4. **Infeasible worlds and the human.** No infeasible script reports success. The reducer would accept a root in 7 of the 8 infeasible worlds, given one scripted human accept that cites the seed workspace `ws:root@1` (`probe4.ts` in the appendix). I13.4 counts a workspace version that no node attempt produced as independent evidence, and that includes the untouched seed head. Sentence 2 therefore holds because the mock human judges differently, which is the residual that the plan already names. Route the weak independence rule to FV05 and FV09.
5. **Carry-forward bookkeeping.** Every FV04 row in `carry-forward.md` (8 G0 rows, r4 S04 and S05, r5 S04) has evidence in results-sheet §5, and the numbers match the sheets: S06 pass 2 at 12 / 14 / 12, S09b "3 of 3" legal budget halts with active actors, S09h with one question-less `requestReview`, S04 with 1 spawn between the refine and the replan. `carry-forward.md` still marks all of them `Open`. The r5 item "including one made before work starts" is not scripted literally: S04 refines after work, and S08 refines with work in flight. The mechanism is shown (S04 `spawnStalePin`, S08 `ag:c2` and `spawnUnderNewContract`). D058 is explicitly deferred to FV07. The coordinator should mark the rows closed or deferred.
6. **Coverage.** The R6 union (nine node states, eight tags) and all seven halt reasons are reached. The builder defines the tag predicates in `tests/scenarios/coverage.ts:14-23`. None is trivially true, and `reviewed` and `provisional` are the narrowest. The review-item status `decided` is never reached in any run, so no human answer ever closes a review. That status is not part of R6.
7. **Feasibility labels.** S01 (feasible) and S09i (infeasible) both end `blocked_on_human`. The worlds differ by designated outcome, not by the label, which is consistent with G01.
8. **Oracle independence.** As the builder discloses, D075, D077, D080 and D082 were written on both sides in one sitting, so agreement on those rules is not independent evidence. My guard-disabled probes show the oracle does catch the disabled guards it models.

## Pinned claim, sentence by sentence

| Pinned text | Status | Basis |
|---|---|---|
| "S01–S10 each reach their designated outcome" | Holds | 23 of 23 runs reach it in my rerun, and S10 is ok |
| "by a path that respects every required judgment" | Fails as pinned | Root level, S03 and S05 negatives (B2, D078, D088), and S08's positive path (B1, D084). It holds per subject for every commit and integrate except S08 `integrateE2` |
| "Feasible, blocked and impossible worlds end differently" | Holds, with a qualification | Success, `blocked_on_human` and five honest halt reasons. No infeasible world commits a root. The difference comes from the scripted human, not from the reducer (non-blocking 4) |
| "Nested supervision doesn't deadlock at 1,000+ frames" | Holds, with a qualification | 1,092 frames, depth 6, 4 of 4 slots, peak 364 waiting, `no_legal_action`, 5,581 of 5,581 events agree with the oracle, the replay hash and restart cuts are equal, and the stall detector is non-vacuous. The run is delegation only, on one schedule (non-blocking 3) |
| Hard evidence: per-scenario sheets, key paths, invariant report after every event | Holds for S01 to S09. Sampled for S10 | Checked 41 of 41 in S03 and 73 of 73 in S08. I read the S03 full trace and the S08 probe path, and the S03 and S05 key paths are traced. The guard probes turn both checks red |
| Hard evidence: coverage of R6 | Holds | `coverage.md`, no gaps |
| Hard evidence: stress stats and replay hash equality | Holds | `S10.md`. My rerun matches except for timing |
| Refuter: "a scenario that reaches its outcome by skipping a required judgment" | Met | B1 and B2 |
| Refuter: "an impossible world that reports success" | Not met in the scripts | It is met conditionally if the mock human accepts (non-blocking 4) |
| Refuter: "a required state that is never reached" | Not met | All R6 states are reached |

## What would make this PASS

1. The coordinator edits sentence 1 as in B2, with a version number and a log line.
2. The coordinator records the D084 decision as in B1, choosing option (a) or (b), and the S08 sheet shows its negative 2 as a finding.
3. Optional: update `carry-forward.md`, add D083 to the FV05 and FV06 briefs, and give non-blocking 4 a ledger row. The seed workspace counting as independent evidence under I13.4 has no row in `evidence/defects.md`.

## Appendix: probe sources

Each probe ran from the root of a scratch copy of the tree at `db0b7f6`, with `npx tsx <file>`. Probes 1 and 5 also need a one-line change in the copy, so that a reducer with guards disabled replaces `step`:

```
# probe 1: tests/scenarios/dsl.ts; probe 5: tests/scenarios/stress.ts
sed -i 's#^import { initialState, step } from "../../core/step.js";#import { initialState, makeStep } from "../../core/step.js";\nconst step = makeStep(new Set((process.env.DISABLE ?? "").split(",").filter(Boolean) as never[]));#' <file>
# run with DISABLE=<guard id>, for example DISABLE=veto
```

`probe.ts` (1, the guard-disabled scenario run, lenient mode):

```ts
import { runScenario } from "./tests/scenarios/dsl.js";
import { loadScenarios } from "./tests/scenarios/index.js";
const SCENARIOS = (await loadScenarios()).defs;
for (const def of SCENARIOS) {
  const r = runScenario(def, { lenient: true });
  const v = r.run.violations;
  const clauses = [...new Set(v.flatMap((x: any) => x.violations.map((y: any) => y.clause)))];
  console.log(`${def.id}${def.variant ?? ""} reached=${r.reached} checked=${r.run.checked}/${r.events.length} violEvents=${v.length} clauses=${clauses.join(",")} oracleAgree=${r.oracle.counts.agree} first=${r.oracle.first?.outcome ?? "-"}`);
}
```

`probe2.ts` (2, the root commits per world):

```ts
import { runScenario } from "./tests/scenarios/dsl.js";
import { loadScenarios } from "./tests/scenarios/index.js";
for (const def of (await loadScenarios()).defs) {
  const r = runScenario(def);
  const acc = Object.entries(r.final.standing).filter(([k, s]: any) => k.startsWith("artifact:dag:root@") && s.tier === "accepted").map(([k, s]: any) => k + (s.invalid ? "(invalid)" : ""));
  const everAcc = r.final.log.filter((e: any) => e.event.kind === "commit" && e.disposition.kind === "accepted" && e.event.payload.subject.kind === "artifact" && e.event.payload.subject.ref.id === "dag:root").map((e: any) => e.event.payload.subject.ref.v);
  console.log(`${def.id}${def.variant ?? ""} feasible=${def.feasible} halt=${r.final.halt} rootAcceptedStanding=[${acc}] rootCommits=[${everAcc}]`);
}
```

`probe3.ts` (3, every negative replayed; it prints only the rows that still reach an outcome or miss the reason):

```ts
import { runNegative } from "./tests/scenarios/dsl.js";
import { loadScenarios } from "./tests/scenarios/index.js";
let n = 0;
for (const def of (await loadScenarios()).defs) for (const neg of def.negatives ?? []) {
  n++;
  const r = runNegative(def, neg);
  if (r.reachedDesignated || r.reachedAll || r.gate !== neg.reason) console.log(`${def.id}${def.variant ?? ""} | ${neg.name} | gate=${r.gate} want=${neg.reason} designated=${r.reachedDesignated} all=${r.reachedAll} finding=${neg.finding ?? "-"}`);
}
console.log("negatives", n);
```

`probe4.ts` (4, a human accept of the root in each infeasible world, with the script's own `halt` skipped):

```ts
import { Run, ROOT, artifactSubject } from "./tests/scenarios/dsl.js";
import { loadScenarios } from "./tests/scenarios/index.js";
const defs = (await loadScenarios()).defs.filter((d) => !d.feasible);
for (const def of defs) {
  const r = new Run(def, { skip: new Set(["halt"]), lenient: true });
  const seed = def.seed();
  r.send("seed", ROOT, seed.payload, { id: seed.id, at: seed.at });
  try { def.script(r); } catch (e) { console.log("abort", String(e).slice(0, 120)); }
  const v = r.dagV();
  const sheetId = r.state.artifacts.dag["dag:root"]!.at(-1)!.content.results;
  const j = r.human(artifactSubject("dag:root", v), { id: sheetId as any, v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 1 }]);
  const c = r.commit(artifactSubject("dag:root", v), sheetId as any);
  const h = r.send("halt", { kind: "controller" }, { reason: "root_accepted" });
  console.log(`${def.id}${def.variant} haltAtEnd=${r.state.halt ?? "-"} judge=${j.disposition} commit=${c.disposition} haltRootAccepted=${h.disposition} violations=${r.violations.length}`);
}
```

Output of probe 4: S09a, b, c, f, h, i and k print `judge=accepted commit=accepted haltRootAccepted=accepted violations=0`. S09d prints `halted` for all three, because fuel ran out earlier.

`probe5.ts` (5, the stress quick shape, run with `DISABLE=` empty and with `DISABLE=slot-release`):

```ts
import { runStress, stressOptions } from "./tests/scenarios/stress.js";
const { report: q } = runStress({ ...stressOptions(100), oracle: true });
console.log(JSON.stringify({ frames: q.frames, peakRunnable: q.peakRunnable, cap: q.slotCapacity, end: q.endReason, rejected: q.rejected, stall: q.stall, viol: q.clauses.violations.length, oracle: q.oracle.counts, findings: q.findings.slice(0, 3) }));
```
