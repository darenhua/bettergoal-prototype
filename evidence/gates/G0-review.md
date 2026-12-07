# G0 review: the research contract (after FV01)

**Independent agent review (not human).** Reviewer: a fresh subagent that did not write FV01 (A5). Inputs: the repo at commit `34cd41e`, the pinned FV01 sheet, `docs/fv-plan.md`, `docs/fv-subspec.md`, `docs/parent-spec-v0.2.md`, `docs/assumptions.md`, `docs/contract-v0.md`, `contract/`, `core/step.ts`, `tests/`, `scripts/` and `evidence/defects.md`. The job was to refute the pinned claim, not to confirm it. Date: 2026-12-07.

Pinned claim under review: *"Every claim in this experiment is precise enough that a concrete trace can violate it."* The sheet says that claim is refuted by *"An invariant with no possible violating example. A reducer signature that takes prose or makes a semantic decision."*

## Verdict: REVISE

The contract is unusually concrete. Every executable clause has a predicate and a violating example. Typecheck and tests pass. No reducer signature takes prose. The claim still fails in five places. Each is a concrete trace that breaks a sub-spec §7 clause, a named mutant, a parent §10 invariant or an A-series rule, while every predicate returns `[]`:

1. **The contract forbids it, but no predicate checks it.** A halted run is not terminal under the predicates, and halt reasons are never checked (A17, A18; probes P1, P5). The I11 mutant "zero-cost meta-cycle" after halt goes undetected.
2. **The contract permits it.** G01 compares a self-reported `outcome` rather than the final state (P4, P4b).
3. **The contract permits it.** A26 leaves dependencies out without saying so, so freshness can be bypassed. A node whose Idea rests on a falsified assumption stays accepted, which is the S05 failure (P2, P2b, P8).
4. **The contract permits it.** Controller-authored `falsify`, `qualify` and `revoke` carry semantic choices that no authorized evidence binds (P3, P6, P15).
5. **The contract is ambiguous, and no predicate checks it.** The I05 "no weakening" exemption keys on an `authoredBy` field that the agent supplies in its own payload (P13).

The conjunct weakenings also show that the integrate half of I06.T1 has no violating example, although it guards the named I06 mutant ("skip commit-time recheck"). The predicate does flag that trace; only the example is missing. It is listed as the first non-blocking fix.

The fixes are small. Fixes 3 to 5 change the contract, so under the repo's own rule (`docs/contract-v0.md:5`) each needs a contract version bump and a row in `evidence/defects.md` or `evidence/coordination-log.md`. G0 should pass after them without another full FV01 round, provided the reviewer reruns the probes in the appendix and sees each one flip.

## Per-check results

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Rerun `npm run typecheck` and `npm test` | **Pass** | `tsc --noEmit -p .` exit 0; `Test Files 4 passed (4)`, `Tests 103 passed (103)`. Output under "Commands" |
| 2 | Every I01–I13 predicate constrains intended behaviour | **Fail (4 holes)** | Probes P1, P2b, P5, P6, P13 and P15 each build a state or step that breaks a sub-spec §7, parent §10 or A-series rule, and every predicate returns `[]`. Details under "Probes" |
| 3 | Violating examples are not vacuous | **Fail at conjunct level** | 12 of 12 single-conjunct weakenings of `contract/invariants.ts` left the suite at `103 passed`. The control weakening (I11.1) failed as expected. Tree restored with `git checkout -- contract/invariants.ts` |
| 4 | Event vocabulary covers §5 families and the six adapter commands; no hidden semantic decision | **Coverage passes. Hidden decisions fail** | All 13 sub-spec §5 families, plus the contract's own `terminal`, map to kinds, and the totality test exists (`tests/fv01-witness.test.ts:33-36`). The six commands keep their exact names, are agent-only, and spawn and steer are orchestrator-only (`:37-44`). But `falsify`, `qualify` and `revoke` let the controller choose a semantic target with no binding authority (P3, P6, P15). Also, no event kind carries `RecordedScores` (grep finds it only in `contract/candidate.ts:25`), so mock rankings never reach the log. Only the resulting `requestSpawn` does (fix 20) |
| 5 | A10+ and R1–R9 weaken nothing silently | **Fail (A26, A17, A18). A13 and A15 are under-disclosed** | A13: drops the sub-spec §4 revalidation event and builds half of G03's mutant into the contract (fix 12). A14: changes the S08 expected outcome, disclosed in D006 (fix 13). A15: lets a revocation with no evidence clear a veto (fix 4). A16: conservative. `fail` charges the full `held` and an overrun is rejected. The residual is that `actual` is self-reported, which is an out-of-model risk; no weakening. A17 and A18: stated rules with no predicate (P1, P5; fix 1). A26: calls the dependency list "every structural validity dependency" yet omits `node.idea` and `DagContent.targetSpec` (P2, P8; fix 3). A10–A12 and A19–A25: faithful, no weakening found. R1–R9: faithful except R9, which says nothing about `allowedEffects` (fix 19) |
| 6 | Guard/mutant mechanism adequate for FV07 | **Pass with mapping gaps** | Every I01–I13 has a guard and a required mutant (tested at `tests/fv01-invariants.test.ts:244-250`). Gaps: no guard for halt honesty or post-halt terminality; `invalidation` maps only to I07, although under-invalidation is detected only by I06.1 and I06.2; I05's "allow draft to head" maps to the wrong guards |
| 7 | FV02 and FV03 can start in parallel without drifting | **Yes, after the blocking fixes** | `sim/` can type the injected reducer from contract types alone (`State`, `Event`, `Effect`, `Rejection`). `StepResult` is a three-field record it can re-declare. `authoredBy` stamping (fix 5) is the one blocking drift item. Non-blocking drift risks: no frontier rules (fix 8, made harmless for halts by fix 1); unspecified precondition order within a kind (fix 10); `Step`/`StepResult` defined in `core/` (fix 9); no event emits `runVerifier`, and no rule drains `pendingEffects` (fix 11) |

## Commands and output

All commands ran from `/home/ubuntu/code/coding-agent/fv-prototype`. `git status --short` before and after showed only ` M evidence/coordination-log.md`, a change that was there before this review and is not the reviewer's.

```
$ npm run typecheck; echo "exit=$?"
> tsc --noEmit -p .
exit=0

$ npm test
 Test Files  4 passed (4)
      Tests  103 passed (103)

$ npx tsx -e 'import("./scripts/import-scan.ts").then(m=>{const r=m.checkRepo(process.cwd()); console.log("files",r.files,"violations",r.violations.length)})'
files 19 violations 0
```

### Probes (check 2)

Each probe clones `populatedState` or `seedState` from `tests/fixtures/states.ts`, makes one change, and prints the clauses that `invariantViolations`, `transitionViolations` or `g01` flag. `[]` means nothing flags it. The scripts were run with `npx tsx` from the session scratchpad (`probe.mts`, `probe2.mts`, `probe3.mts`). The relevant output, verbatim:

```
P1 prev clean: {"s":[]}
P1 accepted settle after halt (spends 15, fuel 0): {"t":[],"s":[]}
P2 spike node (idea falsified) stays accepted: []
P2b build node (idea deps on falsified art:assume) accepted after falsify: []
P3 codex qualification supported only by codex's own judgment, no evidence: []
P4 feasible world, nothing accepted in final, outcome self-reported: []
P4b impossible world halts claiming root_accepted: []
P5 halt root_accepted with root DAG not accepted and active actors: {"t":[],"s":[]}
P6 falsification by an experiment that does not test the subject: []
P7 aggregate on Spec-only evidence: []
P8 child DAG accepted on superseded targetSpec: []
P9 executor-authored DAG revision: []
P10 accepted integration of an observation attempt (state): []
P12 review reserve moved into free: []
P13 agent refine stored as root-authored, required slot removed: {"t":[],"s":[]}
P14 running actor's reservation settled: []
P15 falsified on authority of an optional-slot REJECT of an unrelated experiment: []
```

What each probe builds, and whether the written contract allows it or only the predicate misses it:

| Probe | Construction | Rule it breaks | Contract permits it? |
|---|---|---|---|
| P1 | Log an accepted `halt` (`cancelled`). Then log an accepted `settle` with fuel 0 that charges 15 units | A17: "After halt, events are logged with fuel 0 and change nothing protected." I11 mutant: "zero-cost meta-cycle" | The contract forbids it (§8.1 rule 2). No predicate checks it: I11.T1 and I11.3 exempt halted steps, and I08.T2 covers only non-accepted events |
| P2, P2b | Falsify `i:root@1`, the Idea the accepted `n:spike` realizes. Separately, accept `n:build`, whose Idea depends on the falsified `art:assume@1` | Sub-spec §5: "never accept a now-invalid dependent implementation". S05: "old work stale selectively" | **Yes.** Contract §5 (`docs/contract-v0.md:87`) defines node dependencies as prerequisites plus child aggregate only. `structuralDeps` (`contract/invariants.ts:197-200`) agrees |
| P3 | `q:codex` granted by the controller, with no evidence and only codex's own judgment as support | Sub-spec §4: "A reviewer cannot confer authority on itself". §5 Qualify: "Independent seeded or authorized evidence" | The precondition forbids the self-judgment (§8.2 `qualify`), but an empty `judgments` list passes it vacuously. No state predicate checks it, since I05.4 checks only `grantedBy` |
| P4, P4b | `g01` on a feasible world with `final = seedState` and `outcome = designated`. `g01` on an infeasible world with `halt = root_accepted` | G01: "reach their designated outcomes". Parent and sub-spec: "impossible fixture halts honestly" | **Yes.** `outcome` is an input field and is never checked against `final` (`contract/scenario.ts:41`, `:45-46`) |
| P5 | Accepted `halt` with reason `root_accepted` while the root DAG is unaccepted and two actors are active | A18: "accepts halt only when its reason holds mechanically" | The contract forbids it (§8.2 `halt`). No predicate checks it |
| P6, P15 | `art:assume` falsified by the `n:research` node, which does not test it. In P15 the authority is an optional-slot **reject** | Sub-spec §5: "Falsify: authorized finding; exact subject version". "Falsifies hypothesis (authorized evidence about a separate subject)" | **Yes.** The `falsify` precondition (`docs/contract-v0.md:170`) never ties the experiment to the subject (`target.tests`), and never requires the authority to be an accept on a required slot. I07.2 (`contract/invariants.ts:580-589`) agrees |
| P13 | Running orchestrator `refine`s `sheet:build`, its payload `next.authoredBy = root`, and drops the required slot | I05 mutant: "Remove required slot". Parent §10.5: "cannot be silently weakened" | **Ambiguous.** §8.2 `refine` says "unless root" without saying whether that means the actor or the payload's `authoredBy`. I05.1 and I05.2 (`contract/invariants.ts:549`, `:559`) trust the stored `authoredBy`. Only `checkpoint` says "author = sender" |
| P7 | DAG aggregate accepted on a judgment whose only evidence is `spec:root@1` | Sub-spec I13: "aggregate judgment has independent evidence" | Yes, weakly. I13.4 accepts any reference that is not a node output |
| P8 | Supersede `spec:root`. The child DAG stays accepted on `targetSpec` v1 | Parent §7.2 Spec → DAG: "Re-evaluate … against the new version" | Yes, the same omission as P2 |
| P9 | `dag:root@2` authored by the executor | Parent §5.1: the executor "cannot … independently expand scope". Precondition: "executors refine only other artifacts" | The contract forbids it. No predicate checks it, and I03.T1 allows it because `AGENT_ROLES.refine` includes the executor (`contract/events.ts:280`) |
| P12 | Move `reserve` into `free` | Sub-spec §4: "Review reserve is protected" | No predicate checks it. `policy.reviewReserveMin` is read by no precondition and no predicate |
| P14 | Settle the open reservation of the running `ag:neon2` | Contract §8.2 `settle`: actor `returned` or `cancelled` | No predicate checks it |

### Conjunct weakenings (check 3)

Script: the session-scratchpad `weaken.mjs`. Each row is one edit to `contract/invariants.ts`, followed by `npx vitest run` and a restore. The file was restored by `git checkout -- contract/invariants.ts` inside a `finally` block.

```
W1 I06.T1 drop integrate half (epoch/base/observation): Tests 103 passed (103)
W2 I07.1 contract_superseded disjunct always ok: Tests 103 passed (103)
W3 I07.1 revocation disjunct always ok: Tests 103 passed (103)
W4 I07.1 dependency need not be invalid: Tests 103 passed (103)
W5 I03.T1 drop spawn-parent and steer-child lines: Tests 103 passed (103)
W6 I08.T1 drop version-array prefix check: Tests 103 passed (103)
W7 I09.4 drop envelope <= parent: Tests 103 passed (103)
W8 I09.6 drop charged <= envelope: Tests 103 passed (103)
W9 I05.1 drop keepsCriteria: Tests 103 passed (103)
W10 I04.2 drop verdict === accept: Tests 103 passed (103)
W11 I12.1 drop capacity: Tests 103 passed (103)
W12 I10.1 drop base/candidate match: Tests 103 passed (103)
W13 I11.1 drop remaining = initial - used (control: has an example): … failing: FV01 every state clause has a violating example > I11.1 flags: fuel does not match the log
```

The totality test counts examples per clause ID. Most clauses are conjunctions and have one example. The builder's own bite check replaced a whole predicate with `false`, which cannot show this. W1 matters most. Its conjuncts (`contract/invariants.ts:806-813`) are the only predicate that catches integrating a stale-epoch or observation attempt (P10 at state level returns `[]`). The only I06.T1 example is a `commit` (`tests/fv01-invariants.test.ts:161-168`).

## Required fixes

Blocking fixes come first. "Probe" names the run that must flip from `[]` to a flag after the fix.

1. **Blocking. Make halt terminal and honest (A17, A18).** `contract/invariants.ts:746` and `:672-679`; `docs/assumptions.md:61-62`; `docs/contract-v0.md:179`. Add three things:
   - a transition clause: when `prev.halt` is set, the entry is not accepted and `protectedState` is unchanged;
   - a state clause: `halt` is set only by an accepted `halt` event with the same reason, or by fuel exhaustion with `remaining = 0`;
   - the checkable halt reasons as predicates: `root_accepted` means the root DAG aggregate is valid and accepted; `deadline` means `clock ≥` the root deadline; `cancelled` means a root actor; `no_legal_action` and `blocked_on_human` mean no active actor and, for `blocked_on_human`, an open question.

   Add a guard such as `honest-halt` mapped to I11. Probes P1 and P5.
2. **Blocking. Derive G01 outcomes from the final state.** `contract/scenario.ts:37-49`. `accepted` requires `final.standing[subject]` to be valid and accepted. `halted` requires `final.halt === reason`. `blocked` requires an open question and no active actor. An infeasible world must end in a halt reason that holds, using the predicate from fix 1. Probes P4 and P4b.
3. **Blocking. Close the dependency gap in A26 and I06.4.** `docs/assumptions.md:70`, `docs/contract-v0.md:87`, `contract/invariants.ts:187-203`. Say how falsifying an Idea, or one of its dependencies, reaches the nodes that realize it, and how superseding a Spec reaches the DAGs that target it. Ideas usually stay at the `proposed` tier, so add `node.idea` to the dependency set with a "not invalid" check rather than "accepted", and cascade invalidation through `Idea.deps`. Otherwise, record the exclusion as an assumption that states its S05 consequence. Probes P2, P2b and P8.
4. **Blocking. Bind controller-authored semantic events to authorized evidence.** `docs/contract-v0.md:170-172`, `contract/invariants.ts:562` and `:580-589`.
   - `falsify`: require `experiment` to be a node whose `target.tests` is `subject`, or an authority judgment with a finding that targets `subject`. Require each authority judgment to be an applicable **accept** on a **required** slot.
   - `qualify` and `revoke` (non-seed): require non-empty evidence or judgments, none by the qualified key. Encode this in I05.4 or a new clause.

   Then restate A15 to say that a revocation can clear a veto only with that evidence. Probes P3, P6 and P15.
5. **Blocking. Stamp authorship from the event actor.** `docs/contract-v0.md:153-158`; `contract/invariants.ts:549`, `:559`. State that the reducer sets `authoredBy` from `actor` on every appended record, or rejects a mismatch as `malformed_payload`. Add a transition clause that every version appended by an accepted event has `authoredBy` equal to that event's actor (`seed` for `seed`). Probe P13.
6. Non-blocking, but do it first. **Give the integrate half of I06.T1 violating examples.** The predicate is right, but it is untested. `tests/fv01-invariants.test.ts:161-168`. Add `integrate` steps for a stale epoch, base ≠ head, and an `observation` attempt. W1 must then fail.
7. Non-blocking. Add one violating example per remaining untested conjunct so that W2 to W12 fail: I07.1 revocation, contract-superseded and dependency-must-be-invalid disjuncts; I03.T1 spawn and steer lines; I08.T1 version-array prefix; I09.4 envelope; I09.6 charged; I05.1 criteria; I04.2 verdict; I12.1 capacity; I10.1 base and candidate match. Consider a test helper that weakens each conjunct and asserts some example fails, so this check is structural.
8. Non-blocking. **Specify the frontier before FV03 models halts.** `docs/contract-v0.md:29-30` and `:179`; `contract/candidate.ts`. Add a minimal table of candidate rules (which state yields which `CandidateOp`), or state that the oracle does not model `deriveFrontier` and that halt honesty is checked only through the fix 1 predicates.
9. Non-blocking. **Move `Step` and `StepResult` into `contract/`.** They are defined at `core/step.ts:9-10`, and `sim/` may not import `core/` even for types (contract §16 R1). Without the move, FV03 must re-declare the reducer type.
10. Non-blocking. **Fix the precondition order within each kind.** `docs/contract-v0.md:129` orders only the common checks. State that the kind-specific checks run in column order, or tell the oracle to compare only the rejection class.
11. Non-blocking. **Effects.** No event emits `runVerifier` (`contract/effects.ts:18`). No rule says when an effect leaves `pendingEffects`. S10 restart depends on both.
12. Non-blocking. **Disclose A13 as a weakening.** `docs/assumptions.md:57`. A13 contradicts sub-spec §4 ("Compatibility claims require new evidence and a checked revalidation event", `docs/fv-subspec.md:69`) and parent §4.4 ("inherits prior acceptance only where compatibility is established", `docs/parent-spec-v0.2.md:196`). It also makes node history behave like G03's mutant "force all edits to invalidate all history". G03.3 (`contract/scenario.ts:84-95`) checks only artifact reuse, so it cannot tell a reducer that wipes node evidence apart from the intended one. Say so in the sheet, and have G03 check that old-revision node evidence is retained.
13. Non-blocking. **A14 changes the S08 expectation.** Sub-spec §6 S08 (`docs/fv-subspec.md:118`) expects the old return to be "rejected/no-op". Under A14 it is accepted as an observation and closes the frame. The FV04 S08 sheet must restate the expected outcome.
14. Non-blocking. **Fix the guard maps.** `contract/guards.ts:60` maps `invalidation` only to I07, but "ignore revocation" is caught only by I06.1, I06.2 and I04.2, because I07.1 checks over-invalidation only. Add I06. `contract/guards.ts:101` maps I05 "allow draft to head" to `no-weakening` and `no-self-acceptance`. The guards that would let a draft reach the head are `integration-base` and `required-verifier`, and I10.1, I10.4 and I04 are what detect it.
15. Non-blocking. **Review reserve.** `contract/state.ts:53`. `reviewReserveMin` is read by nothing. Either define the `reserve_protected` floor and add a reserve-conservation clause (reserve plus the held and charged amounts of reserve-sourced reservations equals the seeded reserve), or delete the field. Probe P12.
16. Non-blocking. **Make I11.2 match the rule.** `contract/invariants.ts:665-671` counts recorded attempts only, while contract §7 (`docs/contract-v0.md:118`) counts attempts plus open work reservations. Open reservations beyond the bound go unflagged until they return.
17. Non-blocking. **Make I13.4 meaningful.** `contract/invariants.ts:532-543` accepts any reference that is not a node output, even the Spec (P7). Require evidence produced under the aggregate sheet, such as an attempt or integration check scoped to the DAG.
18. Non-blocking. **Add small state clauses.** One for executor-authored Spec or DAG versions (P9), and one for a settled reservation whose actor is still active (P14).
19. Non-blocking. **Disclose `allowedEffects` in R9.** Parent `AgentRequest.allowedEffects` (`docs/parent-spec-v0.2.md:280`) and parent §10.2 "allowed effects" are modelled only through role and `allowedWrites`. Say so in the R9 row of contract §13.
20. Non-blocking. **Record rankings.** `RecordedScores.by` names an `EventId` (`contract/candidate.ts:25`), and contract §2 says rankings "arrive only as recorded event payloads", but none of the 28 event kinds carries scores. Either add a scores-carrying event, or say that only the resulting `requestSpawn` is recorded and that `select` cannot be replayed from the log.

## What I tried that failed to refute the claim

- **No prose in any signature.** Every free-text field is a `ContentToken`. The predicates compare tokens only by equality (`contract/invariants.ts:560`) and never parse them. `confidence` appears only in clause text and is never read (grep). The extra test that changes only confidence passes (`tests/fv01-invariants.test.ts:251-254`).
- **Totality is real.** The catalogue test fails when a `state` or `transition` clause has no example, and it checks that each deferred or assumption clause states a reason (`tests/fv01-invariants.test.ts:234-243`). The deferred clauses I08.D1 and I13.D1 need a reducer, and I11.A1 needs driver fairness. All three reasons are legitimate.
- **Control weakening bites.** W13 (I11.1) failed its example, matching the builder's I09.2 check.
- **Valid states are clean.** `seedState` and `populatedState` produce `[]`. The populated state does contain every structure the clauses quantify over (`tests/fv01-invariants.test.ts:183-193`).
- **Role tables are pinned, not just mirrored.** I03.T1 reads the same `AUTHORS` and `AGENT_ROLES` tables as the reducer will, but a test pins spawn and steer to `["orchestrator"]` and every adapter command to `["agent"]` (`tests/fv01-witness.test.ts:37-44`). State clause I03.1 independently requires every parent to be an orchestrator.
- **The I09 and I10 mutants are caught.** Measured with the session-scratchpad `probe4.mts`: a double refund (`free += 3`) gives `["I09.2"]`, and a child reservation not debited from its parent gives `["I09.2"]`. Publishing against a changed base gives I10.2, which is the existing example at `tests/fv01-invariants.test.ts:120-126`.
- **Integrating an observation attempt (P10)** is caught by I06.T1, but only by the conjunct that W1 shows is untested.
- **Import boundaries hold.** The scanner reports 19 files and 0 violations. `core/step.ts` imports `contract/` with `import type` only.
- **Event coverage is total.** Every kind belongs to a sub-spec §5 family. The six parent adapter commands are kinds with their exact names. `yield` and `ackSteering` fill the gap D005 found.
- **The lifecycle statechart's TLC output** (`evidence/FV01/statechart/tlc.out`) reports 256 states generated, 81 distinct, and a complete search. I did not rerun TLC.
- **R1–R9, A10–A12 and A19–A25** read as faithful, apart from the points above about A13, A15, A26 and `allowedEffects`. Defects D001 to D003 are open, and renaming those ID series is the coordinator's task.

## Appendix: probe and weakening scripts (rerun with `npx tsx <file>` from the repo root)

Save each block as a `.mts` or `.mjs` file outside the repo. `weaken.mjs` restores `contract/invariants.ts` itself.

### `probe.mts`

```ts
// G0 refutation probes: each builds a state/step that SHOULD violate the intended invariant and
// prints which clauses the contract predicates flag. Empty list = predicate misses it.
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations } = await import(`${R}/contract/invariants.ts`);
const { g01 } = await import(`${R}/contract/scenario.ts`);
const { populatedState, seedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);

// P1 accepted, state-changing event after halt (fuel 0)
{
  const prev = mut((s) => { s.halt = "no_legal_action"; });
  const e = { id: "ev:after-halt", at: 130, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:neon" } };
  const next = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 0, effects: [] }); n.budget.free -= 5; n.budget.spent += 5; n.reservations["rs:neon"].charged = 5; n.reservations["rs:neon"].held -= 0; n.agents["ag:neon"].status = "running"; n.slots.holders.push("ag:neon"); }, prev);
  show("P1 transition after halt", transitionViolations(prev, next).map((v: any) => v.clause));
  const next2 = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 0, effects: [] }); n.agents["ag:neon"].status = "running"; n.slots.holders.push("ag:neon"); }, prev);
  show("P1b accepted dispatch after halt (consistent state)", { t: transitionViolations(prev, next2).map((v: any) => v.clause), s: cl(next2) });
}
// P2 accepted node realizes a falsified idea (S05: never accept a now-invalid dependent implementation)
{
  const s = mut((s) => {
    s.standing["idea:i:root@1"] = { subject: { kind: "idea", ref: { id: "i:root", v: 1 } }, tier: "authorized",
      invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:research", authority: ["j:research"] }, event: "ev:f2" } };
  });
  show("P2 spike node (idea falsified) stays accepted", cl(s));
}
// P2b implementation node whose Idea depends on the falsified assumption is accepted after falsification
{
  const s = mut((s) => {
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:assume", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.standing["idea:i:build@1"] = { subject: { kind: "idea", ref: { id: "i:build", v: 1 } }, tier: "proposed", invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:assume@1" }, event: "ev:f1" } };
    s.artifacts.dag["dag:root"][1].content.nodes[2].idea = { id: "i:build", v: 1 };
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 } };
    s.sheets["sheet:build"].judgments.push("j:build");
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike", "artifact:dag:child@1"], qualifications: ["q:vitest"], event: "ev:commit-build" } };
  });
  show("P2b build node on falsified assumption accepted", cl(s));
}
// P3 qualification minted by controller with no evidence, self-supported
{
  const s = mut((s) => { s.qualifications["q:codex"].grantedBy = { kind: "controller" }; s.qualifications["q:codex"].evidence = []; s.qualifications["q:codex"].judgments = ["j:review"]; });
  show("P3 codex qualification supported only by codex's own judgment, no evidence", cl(s));
}
// P4 G01 trusts self-reported outcome
{
  const feasible = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:root@2" }, maxEvents: 50 };
  show("P4 feasible world, nothing accepted in final, outcome self-reported", g01({ world: feasible, final: seedState, outcome: feasible.designated }));
  const impossible = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 };
  show("P4b impossible world halts claiming root_accepted", g01({ world: impossible, final: { ...seedState, halt: "root_accepted" }, outcome: { kind: "halted", reason: "root_accepted" } }));
}
// P5 dishonest halt reason recorded as accepted
{
  const e = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
  const next = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted" }] }); n.fuel.remaining -= 1; n.halt = "root_accepted"; });
  show("P5 halt root_accepted with root DAG not accepted and active actors", { t: transitionViolations(populatedState, next).map((v: any) => v.clause), s: cl(next) });
}
// P6 falsify via an unrelated experiment (research node does not test art:assume)
{
  const s = mut((s) => { const c = s.standing["artifact:art:assume@1"].invalid.cause; c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:research"]; });
  show("P6 falsification by an experiment that does not test the subject", cl(s));
}
// P7 aggregate DAG accepted citing only the Spec as 'independent' evidence
{
  const s = mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "spec:root", v: 1 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: [], qualifications: ["q:human"], event: "ev:agg" } };
  });
  show("P7 aggregate on Spec-only evidence", cl(s));
}
// P8 DAG accepted while its targetSpec is superseded (Spec -> DAG re-evaluation)
{
  const s = mut((s) => {
    s.artifacts.spec["spec:root"].push({ ...clone(s.artifacts.spec["spec:root"][0]), v: 2, previous: { id: "spec:root", v: 1 }, authoredBy: { kind: "root" } });
  });
  show("P8 child DAG accepted on superseded targetSpec", cl(s));
}
// P9 executor authors a DAG revision (only orchestrators plan)
{
  const s = mut((s) => { s.artifacts.dag["dag:root"][1].authoredBy = { kind: "agent", agent: "ag:claude", role: "executor" }; });
  show("P9 executor-authored DAG revision", cl(s));
}
// P10 integration from an observation (stale-epoch) attempt, state level
{
  const s = mut((s) => { s.attempts["at:claude"].disposition = "observation"; });
  show("P10 accepted integration of an observation attempt (state)", cl(s));
}
// P11 retry bound counts only returned attempts: many open work reservations on one node
{
  const s = mut((s) => { s.policy.maxRetries = 1; });
  show("P11 maxRetries=1 with 1 attempt (baseline)", cl(s));
}
// P12 reserve below reviewReserveMin / reserve drained
{
  const s = mut((s) => { s.budget.reserve = 0; s.budget.free += 8; });
  show("P12 review reserve moved into free", cl(s));
}
console.log("policy", JSON.stringify(populatedState.policy));
```

### `probe2.mts`

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
// P1: a properly halted run (accepted halt logged), then an ACCEPTED zero-fuel event that charges budget
{
  const h = { id: "ev:halt", at: 125, kind: "halt", actor: { kind: "root" }, payload: { reason: "cancelled" } };
  const prev = mut((n) => { n.log.push({ event: h, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted" }] }); n.fuel.remaining -= 1; n.halt = "cancelled"; });
  const e = { id: "ev:after-halt", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon2" } };
  const next = mut((n) => {
    n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 0, effects: [] });
    const r = n.reservations["rs:neon2"]; r.state = "settled"; r.charged = 15; r.held = 0; n.budget.spent += 15;
  }, prev);
  show("P1 prev clean", { s: cl(prev) });
  show("P1 accepted settle after halt (spends 15, fuel 0)", { t: transitionViolations(prev, next).map((v: any) => v.clause), s: cl(next) });
}
// P2b implementation node whose Idea depends on the falsified assumption is accepted after falsification
{
  const s = mut((s) => {
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:assume", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.artifacts.dag["dag:root"][1].content.nodes[2].idea = { id: "i:build", v: 1 };
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 } };
    s.sheets["sheet:build"].judgments.push("j:build");
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike", "artifact:dag:child@1"], qualifications: ["q:vitest"], event: "ev:commit-build" } };
  });
  show("P2b build node (idea deps on falsified art:assume) accepted after falsify", cl(s));
}
```

### `probe3.mts`

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
// P13 forged authorship: running orchestrator ag:neon2 refines sheet:build, payload claims root authorship, drops the required slot
{
  const next0 = clone(populatedState.artifacts.results["sheet:build"][0]);
  const nextV = { ...next0, v: 2, previous: { id: "sheet:build", v: 1 }, authoredBy: { kind: "root" }, content: { ...next0.content, slots: [] } };
  const e = { id: "ev:forge", at: 130, kind: "refine", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { target: { id: "sheet:build", v: 1 }, next: nextV, evidence: [], reason: "new_evidence" } };
  const next = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 1, effects: [] }); n.fuel.remaining -= 1; n.clock = 130; n.artifacts.results["sheet:build"].push(nextV); n.standing["artifact:sheet:build@2"] = { subject: { kind: "artifact", ref: { id: "sheet:build", v: 2 } }, tier: "proposed" }; });
  show("P13 agent refine stored as root-authored, required slot removed", { t: transitionViolations(populatedState, next).map((v: any) => v.clause), s: cl(next) });
}
// P14 settle of a still-running actor's reservation (state level)
{
  const s = mut((n) => { const r = n.reservations["rs:neon2"]; r.state = "settled"; r.charged = 15; r.held = 0; n.budget.spent += 15; });
  show("P14 running actor's reservation settled", cl(s));
}
// P15 falsify authority judgment on an optional slot with verdict reject
{
  const s = mut((n) => {
    n.artifacts.results["sheet:research"][0].content.slots.push({ id: "slot:opt", required: false, kind: "semantic", accepts: [n.judgments["j:review"].assessorKey] });
    n.judgments["j:neg"] = { ...clone(n.judgments["j:review"]), id: "j:neg", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, slot: "slot:opt", verdict: "reject" };
    const c = n.standing["artifact:art:assume@1"].invalid.cause; c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:neg"];
  });
  show("P15 falsified on authority of an optional-slot REJECT of an unrelated experiment", cl(s));
}
```

### `probe4.mts`

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void) => { const c = clone(populatedState); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
console.log("double refund", JSON.stringify(cl(mut((s) => { s.budget.free += 3; }))));
console.log("child not debited from parent", JSON.stringify(cl(mut((s) => { s.reservations["rs:x"] = { ...clone(s.reservations["rs:neon2"]), id: "rs:x", actor: "ag:neon2" }; }))));
```

### `weaken.mjs`

```ts
// Weaken one conjunct of a predicate at a time, run the suite, restore by path. Prints suite result per mutant.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const F = `${R}/contract/invariants.ts`;
const orig = readFileSync(F, "utf8");
const muts = [
  ["W1 I06.T1 drop integrate half (epoch/base/observation)", "integrationStale = !t || t.disposition !== \"work\" || !agent || agent.epoch !== t.epoch || !cand || cand.parent !== head || (b.base !== undefined && b.base !== head);", "integrationStale = false;"],
  ["W2 I07.1 contract_superseded disjunct always ok", "(c.kind === \"contract_superseded\" && b !== undefined && sameRef(c.contract, b.contract) && !isLatest(s, c.contract));", "(c.kind === \"contract_superseded\");"],
  ["W3 I07.1 revocation disjunct always ok", "(c.kind === \"revocation\" && b !== undefined && s.revocations[c.revocation] !== undefined &&", "(c.kind === \"revocation\") || (false &&"],
  ["W4 I07.1 dependency need not be invalid", "b.deps.includes(c.subject) && s.standing[c.subject]?.invalid !== undefined) ||", "b.deps.includes(c.subject)) ||"],
  ["W5 I03.T1 drop spawn-parent and steer-child lines", "      if (e.kind === \"requestSpawn\" && next.agents[e.payload.child]?.parent !== e.actor.agent) flag(\"I03.T1\", `${e.id} spawned child not parented by sender`);\n      if (e.kind === \"proposeSteering\" && prev.agents[e.payload.target]?.parent !== e.actor.agent) flag(\"I03.T1\", `${e.id} steers a non-child`);\n", ""],
  ["W6 I08.T1 drop version-array prefix check", "    for (const [label, a, b] of versionMaps) for (const [id, vs] of Object.entries(a)) prefix(`${label}.${id}`, vs, b[id]);\n", ""],
  ["W7 I09.4 drop envelope <= parent", " || r.envelope > p.envelope)) flag(\"I09.4\"", ")) flag(\"I09.4\""],
  ["W8 I09.6 drop charged <= envelope", "      if (r.charged > r.envelope) flag(\"I09.6\", `${r.id} charged beyond envelope`);\n", ""],
  ["W9 I05.1 drop keepsCriteria", "if (!keepsCriteria || !keepsSlots) flag(\"I05.1\"", "if (!keepsSlots) flag(\"I05.1\""],
  ["W10 I04.2 drop verdict === accept", "if (!j || !slot || j.verdict !== \"accept\" || ", "if (!j || !slot || "],
  ["W11 I12.1 drop capacity", " || holders.length > s.slots.capacity) flag(\"I12.1\"", ") flag(\"I12.1\""],
  ["W12 I10.1 drop base/candidate match", " || !g || g.base !== vs[k - 2]!.content.head || g.candidate !== vs[k - 1]!.content.head) flag(\"I10.1\"", " || !g) flag(\"I10.1\""],
  ["W13 I11.1 drop remaining = initial - used (control: has an example)", " || f.remaining !== f.initial - used) flag(\"I11.1\"", ") flag(\"I11.1\""],
];
try {
  for (const [name, from, to] of muts) {
    if (!orig.includes(from)) { console.log(`${name}: PATTERN NOT FOUND`); continue; }
    writeFileSync(F, orig.replace(from, to));
    let out;
    try { out = execSync("npx vitest run 2>&1", { cwd: R, encoding: "utf8" }); } catch (e) { out = e.stdout; }
    const tests = (out.match(/Tests\s+(.*)/) || [])[1];
    const failed = [...out.matchAll(/FAIL .*?> (.*)/g)].map((m) => m[1]).slice(0, 3);
    console.log(`${name}: Tests ${tests}${failed.length ? "  failing: " + failed.join(" | ") : ""}`);
  }
} finally {
  writeFileSync(F, orig);
  execSync("git checkout -- contract/invariants.ts", { cwd: R });
}
```
