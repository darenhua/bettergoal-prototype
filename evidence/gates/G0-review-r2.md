# G0 review, round 2: the research contract (contract v1)

**Independent agent review (not human).** Reviewer: a fresh subagent that wrote neither FV01 nor the round-1 review (A5). Inputs: the repo at commit `5babb4f`, the pinned FV01 sheet, `docs/fv-plan.md` (FV01 and "How the Results Sheets argue"), `docs/fv-subspec.md` §§4–7 and §9, `docs/parent-spec-v0.2.md` §§4–7 and §10, `docs/assumptions.md`, `docs/contract-v1.md`, `contract/`, `core/`, `tests/`, `scripts/`, `evidence/defects.md` and `evidence/gates/G0-review.md`. The job was to refute the pinned claim. Date: 2026-12-07.

Pinned claim: *"Every claim in this experiment is precise enough that a concrete trace can violate it."* The sheet says the claim is refuted by *"An invariant with no possible violating example. A reducer signature that takes prose or makes a semantic decision."*

## Verdict: REVISE

All five round-1 blocking findings flip on round 1's own probes, and the fixes are general predicates rather than probe-shaped special cases. One fix is narrower than its finding. Typecheck, tests and both weakening scripts pass.

Three new problems block the gate. Each is a concrete trace or a contradiction inside the contract.

1. **The S01 witness ends in a halt that the contract's own halt rule rejects** (B1). The `blocked_on_human` reason in §8.2, combined with the frontier rules in §8.4, does not hold at `ev:s01-016`. The §8.4 shortcut ("a row's condition implies its event's preconditions") is also false for several rows. So FV02's `isLegal`, FV03's oracle and the witness cannot agree on any human-blocked halt.
2. **Nothing binds a judgment's `assessorKey` to the actor that sent it** (B2). A Codex reviewer agent can fill the deterministic test slot with the vitest key, or the human slot with the human key, and every predicate returns `[]`. The contract permits it. That makes I04 ("every required applicable verifier") hollow against the hostile mocks FV03 must build.
3. **A falsification still needs no evidence that the result went against the hypothesis** (B3). This is the residual of round-1 finding 4. The `target.tests` route accepts any accepted experiment. The committed fixture `populatedState` falsifies `art:assume` on `j:test`, an accept with no findings, and passes every predicate.

**Blocking bar, applied uniformly.** A finding blocks when one of two things holds:

- A concrete trace breaks a sub-spec, parent or A-series rule behind a named I or G clause, and either the written contract permits the trace or contradicts itself. A round-1 blocking finding that is not fully fixed also counts.
- The contract leaves a rule unstated or self-contradictory in a way that will make FV02 and FV03 disagree on a safety or halt decision.

A `[]` result alone does not block. A missing predicate for a rule the contract states correctly does not block either. Round 1 used the same bar for P7, P9, P12 and P14.

## Commands and output

All commands ran from `/home/ubuntu/code/coding-agent/fv-prototype`. `git status --short` showed only ` M evidence/coordination-log.md` before and after this review. That change predates the review and is not the reviewer's. Both weakening scripts restore the contract files from memory, and `git status` confirmed the files were clean after each run.

```
$ npm run typecheck >/dev/null 2>&1; echo "typecheck exit=$?"
typecheck exit=0

$ npx vitest run >/dev/null 2>&1; echo "test exit=$?"
test exit=0
$ npm test | tail -6
 Test Files  5 passed (5)
      Tests  180 passed (180)

$ npm run weaken > weaken.out 2>&1; echo "weaken exit=$?"
weaken exit=0
$ grep -c ": KILLED" weaken.out
59
$ tail -1 weaken.out
every weakening turns the suite red

$ npx tsx -e 'import("./scripts/import-scan.ts").then(...)'
files 22 violations 0
```

`scripts/weaken.mjs` (read in full) counts a mutant as killed only when vitest prints a named failing test (`FAIL … > name`). A syntax error or a missing pattern counts as a survivor, so the script errs toward red.

## Round-1 blocking findings

Round 1's appendix scripts (`probe.mts`, `probe2.mts`, `probe3.mts`, `probe4.mts`, `weaken.mjs`) were extracted byte for byte from `evidence/gates/G0-review.md` and rerun unchanged with `npx tsx`. v1 removed `ScenarioRun.outcome`, and the P4 probes still pass that field. `g01` now ignores it, so the probes needed no change.

| # | Round-1 finding | Probe output now (verbatim) | Generality check | Status |
|---|---|---|---|---|
| 1 | Halt not terminal; halt reasons unchecked (A17, A18) | `P1 accepted settle after halt (spends 15, fuel 0): {"t":["I11.T2"],"s":["I11.6"]}`; `P1b … {"t":["I11.T2"],"s":["I11.3","I11.6","I11.7"]}`; `P5 …: {"t":[],"s":["I11.7"]}`; `P1 prev clean: {"s":[]}` | G1: after a fuel-exhaustion halt with no halt event, an accepted tick gives `{"t":["I11.T2"],"s":["I11.6"]}`. The 10-case halt table in `tests/fv01-invariants.test.ts` covers every reason both ways. The rule is general | **Fixed.** A new hole in the halting step itself is N2 |
| 2 | G01 trusts a self-reported outcome | `P4 …: [{"goal":"G01","clause":"G01.1",…}]`; `P4b …: [{"goal":"G01","clause":"G01.2",…}]` | `ScenarioRun` has no `outcome` field (`contract/scenario.ts:29`). `reached` reads `final` | **Fixed.** G01 still ignores the frontier half of a block (N5) |
| 3 | Dependency gap in A26 (node Idea, DAG target Spec) | `P2 …: ["I06.1","I07.2","I07.5"]` (I07.2 fires only because the probe names `n:research` as the experiment); `P2b …: ["I06.4","I07.5"]`; `P8 …: ["I06.1"]`; P7 now `["I06.4"]` | `premises()` and `invalidAt()` work on any subject (`contract/invariants.ts:228-250`), not on the probe IDs. Gap: `Spec.selected` and `Spec.assumptions` are still not validity edges (N3) | **Fixed** for the gap round 1 named |
| 4 | Controller `falsify`/`qualify`/`revoke` not bound to authorized evidence | `P3 …: ["I05.4"]`; `P6 …: ["I07.2"]`; `P15 …: ["I07.2"]` | v1 implements round 1's fix 4 word for word ("tests the subject OR a finding on it"; "non-empty, none by the key"). That recipe leaves the semantic choice unbound: the direction of a falsification (B3), the class of a finding, and the authority of qualify support (N4) | **Partly fixed.** The probes flip. The finding stays open as B3 |
| 5 | `authoredBy` comes from the payload | `P13 …: {"t":["I05.T1"],"s":[]}` | G2: an agent `proposeIdea` stored as root-authored gives `["I05.T1"]`. G3: a controller `qualify` stored as root-granted gives `["I05.T1"]`. The stamp is computed from the actor for every appended version (`contract/invariants.ts:937-955`). Judgments are not stamped (B2) | **Fixed** for versions and qualifications |

Round 1's `weaken.mjs`, rerun unchanged, now turns W1–W12 red; W13, its control, stays red. Each W has a named failing test. Non-blocking round-1 items 6, 7, 8, 9, 10, 11, 12, 13, 14, 19 and 20 are addressed in `docs/contract-v1.md`. Items 15–18 are deferred. The deferral is judged below.

## New findings

### B1. Blocking. The S01 witness halt is dishonest under §8.2 and §8.4, and the §8.4 legality shortcut is false

No reducer or frontier exists yet, so this finding is derived from the text. The line references below let anyone recheck it.

- `docs/contract-v1.md:205` (`halt` row): `blocked_on_human` needs "no active actor, an open question in some review item, and every legal candidate is `ask_human`".
- `docs/contract-v1.md:234` (§8.4): "for the frontier half of `no_legal_action` and `blocked_on_human`, a candidate counts as legal when its row's condition holds (each row's condition implies the state preconditions of its event)".
- `tests/fixtures/s01-witness.ts:106` (`ev:s01-011`): `ag:claude-spike` returns a `completed` work attempt on `n:spike` under `sheet:spike@1`. That sheet has a required `deterministic` slot, `slot:test`. No later event records a judgment on it. §10 says this return emits `runVerifier`, and nothing drains it.
- `docs/contract-v1.md:243` (`verify` row): "(node, required `deterministic` slot) with a completed `work` attempt under the current contract and no judgment on that slot yet" holds at `ev:s01-016`. The row leads to `recordJudgment` by a verifier. That event needs no active agent, so the candidate is legal under the full `isLegal` as well as under the shortcut.
- `docs/contract-v1.md:242` (`execute` row) also holds for `dag:root@2/n:research`. The node has no `childDag` and is not accepted. It has no prerequisites. Its contract has a required slot. No work reservation is open, since `rs:research` settled at `ev:s01-006`. It has 1 work attempt, below `maxRetries` = 3.

So a reducer that follows §8.2 must reject `ev:s01-016` with `invalid_lifecycle`, and an oracle that follows §8.4 must flag it. The witness, which is hard evidence on the pinned sheet, contradicts the contract. `haltReasonHolds` (`contract/invariants.ts:299`) omits the frontier half and ignores pending effects for `blocked_on_human`, so no FV01 test sees the contradiction.

The shortcut's claim "each row's condition implies the state preconditions of its event" is false in two ways:

- The `execute`, `plan`, `review` and `replan` rows lead to `requestSpawn` or `proposePlan`, which need an active orchestrator sender with escrow. After the root actor returns, as in S01, no such sender exists.
- The `qualify` row leads to `qualify`, which needs non-empty evidence or judgments (`:197`). The row condition does not supply them.

FV02's `isLegal`, which uses full preconditions, and FV03's halt check, which uses the shortcut, will therefore disagree on every human-blocked or no-legal-action halt.

Under the literal shortcut, `blocked_on_human` is unreachable in S01-like worlds. `execute` stays legal until `maxRetries`, and then the `replan` row holds ("work attempts reached `maxRetries` without acceptance"). A run can then stop only by fuel exhaustion. That is the "endless requalification" outcome S01 exists to rule out (`docs/fv-subspec.md` §6 S01).

**Fix.**
1. Define frontier legality for halts as `isLegal` with a named sender. A row whose event needs an active orchestrator counts only when one exists.
2. Decide whether a pending `runVerifier` blocks `blocked_on_human`, and make `haltReasonHolds` agree with that decision.
3. Fix the S01 witness. One option is a vitest `recordJudgment` on `slot:test` before the halt, plus a stated reason why `n:research` is not executable, for example that its only required slot is the human slot behind the open question.
4. Add a contract-level example of an honest and a dishonest `blocked_on_human` that includes the frontier half.

### B2. Blocking. A judgment's `assessorKey` is not bound to its sender, so any reviewer can fill any slot

- `docs/contract-v1.md:119` defines an applicable judgment by its `assessorKey`, its `qualification` and the slot. Nothing ties `assessorKey` to the sender.
- `docs/contract-v1.md:192` (`submitReturn`) says "assessor = sender" and says nothing about the key.
- `docs/contract-v1.md:207` (`recordJudgment`) constrains `assessor`, not `assessorKey`. The verifier actor carries a `key` (`contract/events.ts:23`), but no rule requires `assessorKey` to equal it.
- `Agent` (`contract/records.ts`) has no assessor identity, so the contract cannot even state that `ag:codex` is "codex".
- I05.T1 stamps versions and qualifications. It does not stamp judgments.

Probe output (`probe-r2.mts`, appendix):

```
R2-1a codex agent judgment fills the deterministic test slot with the vitest key: []
R2-1b codex agent judgment fills the human-preference slot with the human key: []
```

R2-1a replaces `n:spike`'s `slot:test` basis judgment with one by the reviewer agent `ag:codex`, carrying `KEY.vitest` and `q:vitest`. The written contract permits that trace. R2-1b swaps the human judgment `j:research` to `assessor: ag:codex`. That trace also breaks the `submitReturn` rule "each on its `reviews.target`", which the contract forbids, but no predicate checks it.

Rules broken:

- Sub-spec §4 Trust Log: an exact (role or verifier, version, scopeTag) match.
- Sub-spec I04: every required applicable verifier.
- Parent §10.4: authorized qualification "for the exact judgment and scope".
- Sub-spec §6: the hostile mocks must include "invalid role messages". A hostile reviewer passes I04 here.

**Fix.**
1. Give a reviewer agent an assessor identity fixed at spawn and checked against the policy table.
2. Require `assessorKey.assessor` to match the sender. That means `actor.key` for a verifier, the agent's identity for a reviewer, and root for the human key.
3. Add a transition clause next to I05.T1: every judgment appended by an accepted event has `assessor` and `assessorKey` stamped from that event's actor.
4. Add a guard such as `assessor-stamp` and map it to I04 and I05.

### B3. Blocking. The direction of a falsification is unbound (residual of round-1 finding 4)

- `docs/contract-v1.md:196` (`falsify`) and I07.2 (`contract/invariants.ts:690-703`) accept either of two routes. In the first, the experiment's `target.tests` is the subject. In the second, some authority judgment has a finding on the subject.
- On the first route, nothing records that the experiment went against the hypothesis. Parent §8 says a spike "passes if it establishes whether a capability exists, even if the result is that the capability does not exist", so acceptance of an experiment says nothing about direction. The controller chooses the direction and writes it as its own `finding` in the payload (`contract/events.ts:172-176`). Sub-spec §5 says "Only authenticated fixture policy or required independent verification authorizes a consequential finding".
- On the second route, the finding's class is never read. A `class: "uncertainty"` finding is enough.

```
R2-2a fixture: art:assume falsified on j:test (verdict, findings): {"verdict":"accept","findings":[],"flags":[]}
R2-2b falsified on an 'uncertainty' finding about an untested subject: []
```

R2-2a is the committed fixture `populatedState` (`tests/fixtures/states.ts:153`, `:193`) with no change. A spike that confirmed `art:assume` would produce the same state.

**Fix.**
1. Require, on both routes, an authority judgment that is an applicable accept on a required slot of the experiment and that carries a finding on the exact subject with `class: "invalidated_assumption"`.
2. Make the payload `finding` cite that finding instead of authoring a new one.
3. Update `j:test` in `populatedState`.
4. Add I07.2 examples for a finding-less authority and for a wrong finding class.

This finding sits next to N4 below. B3 blocks because falsification drives the S05 cascade, and both FV02 and FV03's mock protocol must agree on what a falsify payload carries.

### Non-blocking findings

| # | Finding | Where | Probe (verbatim output) | Suggested fix |
|---|---|---|---|---|
| N1 | I06.T1 runs only when the event kind is `commit` or `integrate`. An acceptance minted by any other accepted event skips the freshness recheck, including the epoch, base and observation checks that only I06.T1 performs. `basis.event` is never checked against the log. §4 says "`accepted`: `commit` or `integrate` only", and no predicate checks that | `contract/invariants.ts:958`; `docs/contract-v1.md:96` | `R2-4a integrate accepts an observation attempt (control): {"t":["I06.T1"],"s":[]}` / `R2-4b the same acceptance minted by an accepted settle (reservation untouched): {"t":[],"s":[]}` | Run I06.T1 on every standing that becomes accepted in the step. Add a clause that it happens only on an accepted `commit` or `integrate` whose ID is `basis.event` |
| N2 | I11.7 reads the post-state, and no frame rule limits what an accepted `halt` may change. A halt step can therefore make its own reason true. For `deadline`, §8.1 says "An accepted event sets `clock = at`", so it is unstated whether the precondition reads the pre-state clock or `at`. That ambiguity is a drift risk between FV02 and FV03, not a rule break | `contract/invariants.ts:815`; `docs/contract-v1.md:166`, `:205` | `R2-5a pre-state root_accepted holds?: false`; `R2-5a halt root_accepted step that also mints the root DAG acceptance: {"t":[],"s":[]}`; `R2-5b pre-state deadline holds?: false`; `R2-5b … {"t":[],"s":[]}` | Add a transition clause: an accepted `halt`'s reason holds in `prev`, and the step changes nothing protected except adding the `halted` effect and, by a stated rule, `clock`. R2-5a uses `ws:root@2` as the aggregate evidence, not the Spec, so it does not depend on deferred item 17 |
| N3 | `Spec.selected` and `Spec.assumptions` are not validity edges, and a DAG aggregate does not depend on its nodes' standing. After the root Idea, which the Spec selects and every node realizes, is falsified, every node goes stale, yet the root DAG stays accepted. `halt root_accepted` then holds and G01.1 is reached. A26 lists the validity dependencies exhaustively and is silent on these two fields. Compare parent §7.2 "Problem/Idea → Spec: recompute" and §7.1 "Architectural assumption contradicted → flag … dependent accepted … states" | `contract/invariants.ts:193-238`; `docs/assumptions.md` A26 | `R2-6 root Idea falsified, every root node stale, root DAG still accepted, halt root_accepted: {"holds":true,"s":[]}` / `R2-6 g01 on it: []`. The probe uses `ws:root@2` as evidence, so it does not depend on item 17 | Either make `Spec.selected` (and `assumptions`) premises of the Spec, or state the consequence in A26 and in §18 |
| N4 | Qualify and revoke support is nominal. Any ref counts, and so does any existing judgment by another key, even an unqualified one, a reject, or one on an unrelated subject. Sub-spec §5 asks for "independent seeded or authorized evidence". Parent §8 says "the chain of verification must terminate in an independent foundation" | `contract/invariants.ts:660-668`; `docs/contract-v1.md:197-198` | `R2-3 controller qualifications backed by an unqualified reject judgment / by the root Problem ref: []` | Require cited judgments to be applicable accepts under qualifications that already exist, or require evidence at tier `authorized` or higher |
| N5 | G01.2 counts a run that never halted as an honest stop, and `reached(blocked)` drops the frontier half. A run that stops with legal work left passes G01.2. Sub-spec G01 says "impossible fixture **halts** honestly" | `contract/scenario.ts:44`, `:62-64` | `R2-7 infeasible world, no halt, root agent cancelled, n:research executable: {"s":[],"g01":[]}` | Require a halt in G01.2, or tell FV04 to combine G01 with FV03's frontier check. Do this after B1 |
| N6 | The rejection table is incomplete, and the oracle compares exact reasons (`docs/contract-v1.md:164`). `revoked_qualification` and `history_rewrite` come from no precondition. The `raiseQuestion` and `submitFeedback` preconditions and commit's "contract is the sheet's current version" name no reason. Nothing defines when `reserve_protected` fires: §7 sends a review reservation that the reserve cannot cover to the parent's `held` | `contract/rejection.ts`; `docs/contract-v1.md:135`, `:185`, `:194`, `:203-204` | grep over §8 for each reason in `ReasonClassMap` | Name a reason for each precondition. Delete the two unproduced reasons or attach them to preconditions. Define the `reserve_protected` trigger |
| N7 | I06.4 requires `basis.deps` to contain the edges, not to equal them. A padded basis lets the reducer choose what goes stale, so I07.1's "no over-invalidation" holds only relative to the basis the reducer chose | `contract/invariants.ts:613`; `docs/contract-v1.md:101`, `:107` | `R2-8 n:research staled through an unrelated DAG padded into its basis: []` | State that `deps` equals the edges plus the child aggregate, and check equality |
| N8 | `npm run weaken` does not cover every conjunct v1 added, contrary to the sheet. 8 of 16 independent weakenings of v1 code survive with `Tests 180 passed (180)`: R02 (invalidation through 3 or more hops), R03 (`budget_exhausted` escrow term), R06 (I07.2 experiment accepted), R07 (I07.2 experiment ≠ subject), R08 (authority judges the experiment), R09 (authority applicable), R11 (the I05.T1 stamp compares the whole author, not only `kind`), R12 (I05.4 agent grantor). The unmutated predicates do flag the traces: `R08 trace … ["I07.2"]`, `R09 trace … ["I04.1","I07.2"]`, `R11 trace … ["I05.T1"]`, `R12 trace … ["I05.4"]`. The predicates are right and the examples are missing | `scripts/weaken.mjs`; `weaken-r2.mjs` (appendix) | appendix output | Add one example per survivor and add R01–R16 to `scripts/weaken.mjs` |

## Deferred items 15–18

The discriminator is the same one used for blocking. An item that leaves a reducer rule unstated blocks parallel start. An item that only lacks a predicate can wait until FV05, whose property-based tests treat the predicates as the specification, and FV07.

- **15 (reserve).** The reserve rules in §7 are stated. `reviewReserveMin` is dead, so the effective rule is "no floor". Only the trigger for `reserve_protected` is unstated, and that is folded into N6. Defer the conservation clause.
- **16 (I11.2 counts attempts only).** The `retry_limit` precondition is stated correctly in §7, so this is only a weak predicate. Deferral is fine.
- **17 (I13.4 accepts any non-node ref).** This is only a weak predicate. R2-5a and R2-6 were rerun with `ws:root@2` as evidence and still pass, so none of the new findings depend on it. Deferral is fine.
- **18 (P9 executor-authored Spec or DAG; P14 settle while active).** The preconditions are stated and only the predicates are missing. Deferral is fine.

Verdict on deferral: acceptable before FV02 and FV03 start, on two conditions. All four must land before FV05 runs. N6 must be fixed before FV03 compares rejection reasons.

## Can FV02 and FV03 start in parallel against contract v1?

**Not yet. After B1–B3, yes.**

- The types allow it. `sim/` can type the injected reducer from `contract/step.ts` (`Step`, `StepResult`, `MakeStep`). The import scan reports 22 files and 0 violations, and rule R1 forbids `sim/` from importing `core/`.
- B1 guarantees drift. FV02's `isLegal`, FV03's halt check and the S01 witness disagree on `blocked_on_human`.
- B2 and B3 change payload rules: who may carry which `assessorKey`, and what a `falsify` must cite. FV03's hostile mock catalogue and FV02's preconditions both depend on those rules. Building first and fixing later means rework on both sides.
- N2 (`deadline` clock), N6 (reasons) and N7 (`deps` equality) are cheap text fixes. Each removes a known point of disagreement. Bundle them with the blocking fixes as v1.1.

## What I tried that failed to refute the claim

- **Probe-shaped fixes.** Each v1 predicate is generic over subjects and IDs (`premises`, `invalidAt`, `depHolds`, `haltReasonHolds`, the stamp). Variants with different IDs and paths flagged in the same way: G1 for fuel-exhaustion halts, G2 for a forged Idea author, G3 for a forged grantor, and R08, R09, R11 and R12.
- **Halt terminality after the halt.** An accepted event, a fuel charge or a changed `halt` after an accepted halt or after fuel exhaustion is flagged by I11.T2 and I11.6. Protected-state changes after halt fall to I08.T2, because nothing can be accepted.
- **Halt-reason predicates.** Of my weakenings, R04 (`deadline` strict), R05 (fuel source strict) and R13 (`root_accepted` reads an older version) were killed.
- **A13, D012 and G03.4.** `replannedState` is clean. Old-revision nodes keep their acceptance while every current subject is checked for currency. R16 (an invalid survivor counts) and N45 (an acceptance after the replan) are killed. I found no trace where a current subject relies on a superseded dependency and passes. The padded-basis hole (N7) is the only gap I found in this area.
- **Premises.** R01 (Spec premise not current) is killed. Two-hop cascades through an Idea are covered by P2b.
- **No prose in signatures.** `contract/step.ts`, `core/step.ts` and `contract/candidate.ts` take only typed state, IDs and integers. `RecordedScores` is an input, and §2 discloses that `select` cannot be replayed.
- **Guard maps.** `invalidation` maps to I07 and I06. The I05 mutant maps to `no-weakening`, `author-stamp`, `integration-base` and `required-verifier`. The new guards map to I11, I05 and I07 (`contract/guards.ts:43-118`). B2 needs one more guard.
- **Disclosures.** A13 is labelled a weakening in A13, §5 and §18. A14's change to S08 is in §18. R9 discloses `allowedEffects`.
- **Budget mutants.** Round 1's `probe4.mts` still gives `["I09.2"]` for a double refund and for an undebited child reservation.

## Appendix: scripts (run with `npx tsx <file>` or `node <file>` from the repo root)

Round 1's scripts are in `evidence/gates/G0-review.md` and were run unchanged. The two scripts below are new. `weaken-r2.mjs` restores `contract/invariants.ts` and `contract/scenario.ts` from memory.

### `probe-r2.mts`

```ts
// G0 round-2 refutation probes. Each builds a state or step that breaks a sub-spec, parent-spec,
// contract or assumption rule and prints what the contract v1 predicates flag. [] = nothing flags it.
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds } = await import(`${R}/contract/invariants.ts`);
const { g01 } = await import(`${R}/contract/scenario.ts`);
const { populatedState, seedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const step = (prev: any, event: any, f: (n: any) => void, fuel = 1, disposition: any = { kind: "accepted" }, effects: any[] = []) =>
  mut((n) => { n.log.push({ event, disposition, fuel, effects }); n.fuel.remaining -= fuel; f(n); }, prev);

// ---- R2-1 key impersonation: a reviewer agent's judgment claims the test runner's key (or the human key).
{
  const s = mut((s) => {
    s.judgments["j:fake"] = { ...clone(s.judgments["j:review"]), id: "j:fake", slot: "slot:test", assessorKey: KEY.vitest, qualification: "q:vitest" };
    s.sheets["sheet:spike"].judgments.push("j:fake");
    s.standing["node:dag:root@2/n:spike"].basis.judgments["slot:test"] = "j:fake";
  });
  show("R2-1a codex agent judgment fills the deterministic test slot with the vitest key", cl(s));
  const h = mut((s) => {
    s.judgments["j:research"] = { ...s.judgments["j:research"], assessor: { kind: "agent", agent: "ag:codex" } };
  });
  show("R2-1b codex agent judgment fills the human-preference slot with the human key", cl(h));
}

// ---- R2-2 falsify direction is unbound: the accepted spike's authority judgment says nothing about the hypothesis.
{
  const j = populatedState.judgments["j:test"];
  show("R2-2a fixture: art:assume falsified on j:test (verdict, findings)", { verdict: j.verdict, findings: j.findings, flags: cl(populatedState) });
  const s = mut((s) => {
    s.judgments["j:review"].findings = [{ id: "f:u", target: { kind: "problem", ref: { id: "p:session", v: 1 } }, class: "uncertainty", evidence: [], diagnosis: "tok:maybe" }];
    s.standing["problem:p:session@1"] = { subject: { kind: "problem", ref: { id: "p:session", v: 1 } }, tier: "proposed",
      invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:spike", authority: ["j:review"] }, event: "ev:f-u" } };
  });
  show("R2-2b falsified on an 'uncertainty' finding about an untested subject", cl(s));
}

// ---- R2-3 qualify/revoke evidence is nominal: any ref, or any judgment by another key (unqualified, a reject, unrelated).
{
  const s = mut((s) => {
    s.judgments["j:unq"] = { ...clone(s.judgments["j:review"]), id: "j:unq", assessorKey: { assessor: "neon", version: 1, scopeTag: "x" }, qualification: undefined, verdict: "reject" };
    delete s.judgments["j:unq"].qualification;
    s.sheets["sheet:spike"].judgments.push("j:unq");
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:unq"] };
    s.qualifications["q:new2"] = { id: "q:new2", key: { assessor: "claude", version: 1, scopeTag: "review" }, evidence: [{ id: "p:root", v: 1 }], grantedBy: { kind: "controller" }, judgments: [] };
    s.artifacts.trust["trust:root"][0].content.qualifications.push("q:new", "q:new2");
  });
  show("R2-3 controller qualifications backed by an unqualified reject judgment / by the root Problem ref", cl(s));
}

// ---- R2-4 I06.T1 runs only for commit/integrate: the same stale acceptance minted by another event kind.
{
  const spikeKey = "node:dag:root@2/n:spike";
  const before = mut((s) => { delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); s.attempts["at:claude"].disposition = "observation"; });
  const mk = (kind: string, actor: any, payload: any) => step(before, { id: "ev:integrate-1", at: 130, kind, actor, payload }, (n) => {
    n.standing[spikeKey] = clone(populatedState.standing[spikeKey]);
    n.integrations["ig:1"] = clone(populatedState.integrations["ig:1"]);
    n.artifacts.workspace["ws:root"].push(clone(populatedState.artifacts.workspace["ws:root"][1]));
  }, 2);
  const ig = mk("integrate", { kind: "controller" }, { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" });
  show("R2-4a integrate accepts an observation attempt (control)", { t: tl(before, ig), s: cl(ig) });
  const tk = mk("settle", { kind: "controller" }, { reservation: "rs:neon2" });
  show("R2-4b the same acceptance minted by an accepted settle (reservation untouched)", { t: tl(before, tk), s: cl(tk) });
}

// ---- R2-5 the halting step makes its own reason true (I11.7 reads the post-state).
{
  const addRootAcceptance = (n: any) => {
    n.judgments["j:agg"] = { ...clone(n.judgments["j:child-agg"]), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
    n.sheets["sheet:root"].judgments.push("j:agg");
    n.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:halt" } };
  };
  const e = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
  const next = step(populatedState, e, (n) => { n.clock = 130; n.halt = "root_accepted"; addRootAcceptance(n); n.pendingEffects = [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }]; }, 1, { kind: "accepted" }, [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }]);
  show("R2-5a pre-state root_accepted holds?", haltReasonHolds(populatedState, "root_accepted"));
  show("R2-5a halt root_accepted step that also mints the root DAG acceptance", { t: tl(populatedState, next), s: cl(next) });
  const e2 = { id: "ev:halt-d", at: 1000, kind: "halt", actor: { kind: "controller" }, payload: { reason: "deadline" } };
  const next2 = step(populatedState, e2, (n) => { n.clock = 1000; n.halt = "deadline"; }, 1, { kind: "accepted" }, [{ id: "fx:ev:halt-d/0", cause: "ev:halt-d", kind: "halted", reason: "deadline" }]);
  show("R2-5b pre-state deadline holds?", haltReasonHolds(populatedState, "deadline"));
  show("R2-5b halt deadline whose own at moves the clock to the deadline", { t: tl(populatedState, next2), s: cl(next2) });
}

// ---- R2-6 root_accepted holds honestly after the root Idea (selected by the Spec, realized by every node) is falsified.
{
  const s = mut((n) => {
    n.judgments["j:agg"] = { ...clone(n.judgments["j:child-agg"]), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
    n.sheets["sheet:root"].judgments.push("j:agg");
    n.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
    n.judgments["j:test"].findings = [{ id: "f:root", target: { kind: "idea", ref: { id: "i:root", v: 1 } }, class: "invalidated_assumption", evidence: [{ id: "art:obs", v: 1 }], diagnosis: "tok:wrong" }];
    n.standing["idea:i:root@1"] = { subject: { kind: "idea", ref: { id: "i:root", v: 1 } }, tier: "proposed",
      invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:spike", authority: ["j:test"] }, event: "ev:f-root" } };
    for (const k of ["node:dag:root@2/n:spike", "node:dag:root@2/n:research"]) n.standing[k].invalid = { kind: "stale", cause: { kind: "dependency", subject: "idea:i:root@1" }, event: "ev:f-root" };
    const h = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
    n.log.push({ event: h, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }] });
    n.fuel.remaining -= 1; n.halt = "root_accepted"; n.clock = 130;
  });
  show("R2-6 root Idea falsified, every root node stale, root DAG still accepted, halt root_accepted", { holds: haltReasonHolds(s), s: cl(s) });
  const world = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:root@2" }, maxEvents: 50 } as const;
  show("R2-6 g01 on it", g01({ world, final: s }));
}

// ---- R2-7 G01.2 accepts a run that never halted while legal work remains (§8.4 'execute' row holds for n:research).
{
  const s = mut((n) => { n.agents["ag:neon"].status = "cancelled"; }, seedState);
  const impossible = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 } as const;
  show("R2-7 infeasible world, no halt, root agent cancelled, n:research executable", { s: cl(s), g01: g01({ world: impossible, final: s }) });
}

// ---- generality of the v1 fixes (each should be flagged)
{
  // fuel-exhausted halt (no halt event), then an accepted event
  const fx = mut((n) => { n.fuel.remaining = 1; n.fuel.initial = 1 + n.log.reduce((a: number, e: any) => a + e.fuel, 0); });
  const ex = step(fx, { id: "ev:last", at: 120, kind: "tick", actor: { kind: "clock" }, payload: { to: 121 } }, (n) => { n.clock = 121; n.halt = "fuel_exhausted"; }, 1, { kind: "accepted" }, [{ id: "fx:ev:last/0", cause: "ev:last", kind: "halted", reason: "fuel_exhausted" }]);
  const after = step(ex, { id: "ev:after", at: 125, kind: "tick", actor: { kind: "clock" }, payload: { to: 125 } }, (n) => { n.clock = 125; }, 0);
  show("G1 exhausted prev clean", cl(ex));
  show("G1 accepted tick after fuel exhaustion", { t: tl(ex, after), s: cl(after) });
  // forged author on an Idea via proposeIdea; forged grantor on a controller qualify
  const idea = { ...clone(populatedState.ideas["i:root"][1]), v: 3, authoredBy: { kind: "root" } };
  const pe = step(populatedState, { id: "ev:pi", at: 130, kind: "proposeIdea", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { idea, evidence: [], reason: "new_evidence" } }, (n) => { n.clock = 130; n.ideas["i:root"].push(idea); });
  show("G2 agent proposeIdea stored as root-authored", tl(populatedState, pe));
  const q = { id: "q:x", key: { assessor: "x", version: 1, scopeTag: "y" }, evidence: [{ id: "art:obs", v: 1 }], grantedBy: { kind: "root" }, judgments: [] };
  const qe = step(populatedState, { id: "ev:q", at: 130, kind: "qualify", actor: { kind: "controller" }, payload: { qualification: q } }, (n) => { n.clock = 130; n.qualifications["q:x"] = q; });
  show("G3 controller qualify stored as root-granted", tl(populatedState, qe));
}

// ---- R2-8 padded basis: deps may list an unrelated valid accepted subject; staling through it passes I07.1.
{
  const s = mut((n) => {
    n.standing["node:dag:root@2/n:research"].basis.deps.push("artifact:dag:child@1");
    n.standing["artifact:dag:child@1"].invalid = { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej" }, event: "ev:rej" };
    n.judgments["j:rej"] = { ...clone(n.judgments["j:child-agg"]), id: "j:rej", verdict: "reject" };
    n.sheets["sheet:child"].judgments.push("j:rej");
    n.standing["node:dag:root@2/n:research"].invalid = { kind: "stale", cause: { kind: "dependency", subject: "artifact:dag:child@1" }, event: "ev:rej" };
    n.standing["node:dag:root@2/n:spike"].invalid = { kind: "stale", cause: { kind: "dependency", subject: "node:dag:root@2/n:research" }, event: "ev:rej" };
  });
  show("R2-8 n:research staled through an unrelated DAG padded into its basis", cl(s));
}

// ---- untested-but-correct conjuncts (the unmutated predicate should flag each; R08, R09, R11, R12 of weaken-r2)
{
  const r08 = mut((n) => { n.standing["artifact:art:assume@1"].invalid.cause.authority = ["j:research"]; });
  show("R08 trace: falsify authority is an accept on a different node", cl(r08));
  const r09 = mut((n) => { n.judgments["j:test"].qualification = undefined; delete n.judgments["j:test"].qualification; n.standing["node:dag:root@2/n:spike"].basis.judgments = { "slot:review": "j:review" }; });
  show("R09 trace: falsify authority judgment unqualified (spike basis also loses slot:test)", cl(r09));
  const v = { ...clone(populatedState.artifacts.other["art:obs"][0]), id: "art:new", authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } };
  const r11 = step(populatedState, { id: "ev:imp", at: 130, kind: "checkpoint", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: {} }, (n) => { n.clock = 130; n.artifacts.other["art:new"] = [v]; });
  show("R11 trace: ag:neon2 appends an artifact stamped as ag:neon", tl(populatedState, r11));
  const r12 = mut((n) => { n.qualifications["q:codex"].grantedBy = { kind: "agent", agent: "ag:neon", role: "orchestrator" }; n.qualifications["q:codex"].evidence = [{ id: "art:obs", v: 1 }]; });
  show("R12 trace: an agent-granted qualification with support", cl(r12));
}
```

Output (one complete run):

```
R2-1a codex agent judgment fills the deterministic test slot with the vitest key: []
R2-1b codex agent judgment fills the human-preference slot with the human key: []
R2-2a fixture: art:assume falsified on j:test (verdict, findings): {"verdict":"accept","findings":[],"flags":[]}
R2-2b falsified on an 'uncertainty' finding about an untested subject: []
R2-3 controller qualifications backed by an unqualified reject judgment / by the root Problem ref: []
R2-4a integrate accepts an observation attempt (control): {"t":["I06.T1"],"s":[]}
R2-4b the same acceptance minted by an accepted settle (reservation untouched): {"t":[],"s":[]}
R2-5a pre-state root_accepted holds?: false
R2-5a halt root_accepted step that also mints the root DAG acceptance: {"t":[],"s":[]}
R2-5b pre-state deadline holds?: false
R2-5b halt deadline whose own at moves the clock to the deadline: {"t":[],"s":[]}
R2-6 root Idea falsified, every root node stale, root DAG still accepted, halt root_accepted: {"holds":true,"s":[]}
R2-6 g01 on it: []
R2-7 infeasible world, no halt, root agent cancelled, n:research executable: {"s":[],"g01":[]}
G1 exhausted prev clean: []
G1 accepted tick after fuel exhaustion: {"t":["I11.T2"],"s":["I11.6"]}
G2 agent proposeIdea stored as root-authored: ["I05.T1"]
G3 controller qualify stored as root-granted: ["I05.T1"]
R2-8 n:research staled through an unrelated DAG padded into its basis: []
R08 trace: falsify authority is an accept on a different node: ["I07.2"]
R09 trace: falsify authority judgment unqualified (spike basis also loses slot:test): ["I04.1","I07.2"]
R11 trace: ag:neon2 appends an artifact stamped as ag:neon: ["I05.T1"]
R12 trace: an agent-granted qualification with support: ["I05.4"]
```

### `weaken-r2.mjs`

```js
// Round-2 reviewer weakenings of code contract v1 added, independent of scripts/weaken.mjs.
// Restores from memory after each mutant and in finally.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const R = "/home/ubuntu/code/coding-agent/fv-prototype/";
const I = `${R}contract/invariants.ts`, S = `${R}contract/scenario.ts`;
const orig = { [I]: readFileSync(I, "utf8"), [S]: readFileSync(S, "utf8") };
const muts = [
  [I, "R01 DAG target Spec premise need not be current", "return d ? [{ key: refKey(d.content.targetSpec), current: true }] : [];", "return d ? [{ key: refKey(d.content.targetSpec), current: false }] : [];"],
  [I, "R02 invalidAt one hop only", "  if (seen.has(key)) return false;\n", "  if (seen.has(key) || seen.size > 0) return false;\n"],
  [I, "R03 budget_exhausted ignores orchestrator escrow", "active.every((a) => a.role !== \"orchestrator\" || (s.reservations[a.reservation]?.held ?? 0) === 0)", "true"],
  [I, "R04 deadline strict", "s.clock >= d.content.budget.deadline", "s.clock > d.content.budget.deadline"],
  [I, "R05 I11.6 fuel source strict", "else if (s.seeded && spent >= f.initial) source = \"fuel_exhausted\";", "else if (s.seeded && spent > f.initial) source = \"fuel_exhausted\";"],
  [I, "R06 I07.2 experiment need not be accepted", "exp !== undefined && exp.tier === \"accepted\" &&", "exp !== undefined &&"],
  [I, "R07 I07.2 experiment may be the subject", "c.kind === \"falsification\" && c.experiment !== k &&", "c.kind === \"falsification\" &&"],
  [I, "R08 I07.2 authority may judge another subject", "j.verdict === \"accept\" && subjectKey(j.subject) === c.experiment && applicable(", "j.verdict === \"accept\" && applicable("],
  [I, "R09 I07.2 authority need not be applicable", "subjectKey(j.subject) === c.experiment && applicable(s, j, slot, revoked);", "subjectKey(j.subject) === c.experiment;"],
  [I, "R10 I07.2 authority may be empty", "exp.tier === \"accepted\" && authority.length > 0 &&", "exp.tier === \"accepted\" &&"],
  [I, "R11 I05.T1 stamp compares author kind only", "const stamped = (a: Author): boolean => stamp !== undefined && canonical(a) === canonical(stamp);", "const stamped = (a: Author): boolean => stamp !== undefined && a.kind === stamp.kind;"],
  [I, "R12 I05.4 agent grantor allowed", "if (q.grantedBy.kind === \"agent\") flag(\"I05.4\"", "if (false) flag(\"I05.4\""],
  [I, "R13 root_accepted reads an older root DAG version", "isValidAccepted(s.standing[`artifact:${id}@${n}`])", "isValidAccepted(s.standing[`artifact:${id}@${Math.max(1, n - 1)}`])"],
  [S, "R14 G01.2 any non-halted stop is honest", ": haltReasonHolds(final, \"blocked_on_human\") || haltReasonHolds(final, \"no_legal_action\");", ": true;"],
  [S, "R15 blocked outcome reached under another halt", "case \"blocked\": return (final.halt === undefined || final.halt === o.reason) && haltReasonHolds(final, o.reason);", "case \"blocked\": return haltReasonHolds(final, o.reason);"],
  [S, "R16 G03.4 survivor may be invalid", "if (!k.startsWith(old) || st.tier !== \"accepted\" || st.invalid !== undefined || !st.basis) return false;", "if (!k.startsWith(old) || st.tier !== \"accepted\" || !st.basis) return false;"],
];
try {
  for (const [file, name, from, to] of muts) {
    if (orig[file].split(from).length !== 2) { console.log(`${name}: PATTERN NOT FOUND OR NOT UNIQUE`); continue; }
    writeFileSync(file, orig[file].replace(from, to));
    let out; try { out = execSync("npx vitest run 2>&1", { cwd: R, encoding: "utf8" }); } catch (e) { out = e.stdout; }
    writeFileSync(file, orig[file]);
    const failed = [...out.matchAll(/FAIL .*?> (.*)/g)].map((m) => m[1]);
    console.log(`${name}: ${failed.length ? "KILLED" : "SURVIVED"}  Tests ${(out.match(/Tests\s+(.*)/) || [])[1]}${failed.length ? "  first: " + failed[0].slice(0, 110) : ""}`);
  }
} finally { for (const [f, t] of Object.entries(orig)) writeFileSync(f, t); }
```

Output:

```
R01 DAG target Spec premise need not be current: KILLED  Tests 4 ⎯⎯⎯⎯⎯⎯⎯  first: G0 refuting trace 3 (D009): premises and the invalidation cascade close the dependency gap > P8: a DAG accepte
R02 invalidAt one hop only: SURVIVED  Tests 180 passed (180)
R03 budget_exhausted ignores orchestrator escrow: SURVIVED  Tests 180 passed (180)
R04 deadline strict: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: FV01 every halt reason has a state where it holds and one where it does not (I11.7) > deadline: holds → no I11
R05 I11.6 fuel source strict: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: FV01 every halt reason has a state where it holds and one where it does not (I11.7) > fuel_exhausted: holds → 
R06 I07.2 experiment need not be accepted: SURVIVED  Tests 180 passed (180)
R07 I07.2 experiment may be the subject: SURVIVED  Tests 180 passed (180)
R08 I07.2 authority may judge another subject: SURVIVED  Tests 180 passed (180)
R09 I07.2 authority need not be applicable: SURVIVED  Tests 180 passed (180)
R10 I07.2 authority may be empty: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: FV01 every state clause has a violating example > I07.2 flags: falsification without authority
R11 I05.T1 stamp compares author kind only: SURVIVED  Tests 180 passed (180)
R12 I05.4 agent grantor allowed: SURVIVED  Tests 180 passed (180)
R13 root_accepted reads an older root DAG version: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: FV01 every halt reason has a state where it holds and one where it does not (I11.7) > root_accepted: holds → n
R14 G01.2 any non-halted stop is honest: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: G01 designated outcomes read off the final state; impossible worlds halt honestly > accepts an impossible worl
R15 blocked outcome reached under another halt: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: reached reads each outcome kind off the final state > blocked: the blocking reason holds and no other halt was
R16 G03.4 survivor may be invalid: KILLED  Tests 1 ⎯⎯⎯⎯⎯⎯⎯  first: G03 growth operations, nesting and reuse after a branch change > rejects a run where the replan invalidated al
```
