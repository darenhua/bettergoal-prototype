# G0 review, round 3: the research contract (contract v2)

**Independent agent review (not human).** Reviewer: a fresh subagent that wrote neither FV01, its revisions, nor the round-1 or round-2 reviews (A5). Inputs: the repo at commit `d0e96a5`, the pinned FV01 sheet, `docs/fv-plan.md`, `docs/fv-subspec.md` §§4–7, `docs/parent-spec-v0.2.md` §§4–7 and §10, `docs/assumptions.md`, `docs/contract-v2.md`, `contract/`, `core/`, `tests/`, `scripts/`, `evidence/defects.md` (D007–D028) and both earlier reviews. Date: 2026-12-07.

**The bar (the whole bar).** G0 passes when (a) every I01–I13 and G01–G03 has an executable predicate or a documented assumption that constrains the intended behaviour and that some concrete trace can violate; (b) the contract is specific enough that FV02 and FV03 can be built in parallel without systematically disagreeing on legality, rejection reasons, frontier or halt; (c) no parent or sub-spec claim is weakened without disclosure. A finding blocks only if it breaks (a), (b) or (c).

## Verdict: REVISE (two blocking findings, both on the acceptance rows, both text-sized)

- (a) holds. Every I01–I13 has executable state or transition clauses with a violating example. I08.D1 and I13.D1 are deferred with a reason, and I08 and I13 keep executable clauses (I08.1–3, I08.T1–T3; I13.1–5). I11.A1 is a documented assumption. G01, G02 and G03 are executable over `final`. Each has violating runs in `tests/fv01-goals.test.ts`. I read those tests and the suite passes. I did not write new goal runs beyond R2-6 and R2-7.
- (b) fails in two places. Both are in the rows that accept things.
  - **B1.** The contract never says which Results Sheet judges an `other` artifact. So "scope matches subject" is undefined for those subjects in `commit` and `recordJudgment`, and "its sheet" is undefined in the `integrate` frontier row. The `extract` row and the halt frontier both depend on the answer.
  - **B2.** The `integrate` row omits `commit`'s "subject not invalid" check, and no predicate covers it. A node whose standing is `rejected` can be integrated, and its candidate becomes the accepted workspace head while every predicate returns `[]`. FV02 reading the row literally and FV03 reading it "as in commit" will disagree on legality.
- (c) holds over what I read: parent §4.4, §6–§8, §9.1 and §10, A1–A28 and contract §18. Every weakening I found is disclosed (A13, A14, A27, §18), with one conditional exception. If `other` artifacts are committable under their producing node's sheet, which is the committed fixture's reading, the halt frontier narrows parent §6.2 "no legal productive action" without disclosure (B1, point 3).

B1–B3 from round 2 are fixed, and the fixes are general. After B1 and B2 (r3) are fixed I see no other blocker. Each fix is a contract sentence plus one predicate conjunct. A focused recheck of these two findings is enough; a full round is not needed.

## Commands and output

All commands ran from the repo root. Before and after this review, `git status --short` printed only ` M evidence/coordination-log.md`. That change predates this review and is not the reviewer's.

```
$ npm run typecheck        → tsc --noEmit -p .   (exit 0, no output)
$ npm test | tail          → Test Files 6 passed (6) / Tests 267 passed (267)
$ npm run weaken           → 127 lines ": KILLED", none other; last line "every weakening turns the suite red" (exit code not captured)
$ node weaken-r2.mjs       (round-2 script, extracted unchanged from G0-review-r2.md)
                           → R01–R09, R11–R13, R15, R16 KILLED; R10 and R14 "PATTERN NOT FOUND OR NOT UNIQUE"
                             (v2 rewrote those lines; scripts/weaken.mjs carries both on the new lines, and both are killed)
```

**Process note.** `npm run weaken` rewrites `contract/` files in place. My first `probe-r2.mts` run overlapped a background weaken run and printed wrong results: R2-4b `[]`, and R2-5a without I06.T1. Every probe output quoted below comes from runs made after weaken had finished and `git status` was clean. Carry forward: weaken must never share a checkout with a concurrent test or probe run.

## Round-2 blocking findings

`probe-r2.mts`, extracted byte for byte from the round-2 appendix and rerun unchanged at `d0e96a5`:

```
R2-1a codex agent judgment fills the deterministic test slot with the vitest key: ["I05.6"]
R2-1b codex agent judgment fills the human-preference slot with the human key: ["I05.6"]
R2-2a fixture: art:assume falsified on j:test (verdict, findings): {"verdict":"accept","findings":[{"id":"f:assume",...,"class":"invalidated_assumption",...}],"flags":[]}
R2-2b falsified on an 'uncertainty' finding about an untested subject: ["I07.2"]
R2-3 controller qualifications backed by an unqualified reject judgment / by the root Problem ref: ["I05.4","I05.6"]
R2-4a integrate accepts an observation attempt (control): {"t":["I06.T1"],"s":[]}
R2-4b the same acceptance minted by an accepted settle (reservation untouched): {"t":["I06.T1"],"s":[]}
R2-5a halt root_accepted step that also mints the root DAG acceptance: {"t":["I05.T2","I06.T1","I11.T3"],"s":[]}
R2-5b halt deadline whose own at moves the clock to the deadline: {"t":["I11.T3"],"s":[]}
R2-6 root Idea falsified, every root node stale, root DAG still accepted, halt root_accepted: {"holds":true,"s":["I06.1","I07.2","I07.5"]}
R2-6 g01 on it: [{"goal":"G01","clause":"G01.1","at":"S02 final state violates invariants"}]
R2-7 infeasible world, no halt, root agent cancelled, n:research executable: {"s":[],"g01":[{"goal":"G01","clause":"G01.2",...}]}
R2-8 n:research staled through an unrelated DAG padded into its basis: ["I07.1"]
G1/G2/G3, R08, R09, R11, R12: unchanged from round 2 (each flagged)
```

R2-2a prints `"flags":[]` because it reads the committed fixture, and v2 fixed the fixture by giving `j:test` the typed finding. R2-6's extra I07.2 comes from the probe overwriting `j:test.findings`. It is incidental.

| # | Round-2 finding | Status | Generality check (`probe-r3c.mts`, appendix) |
|---|---|---|---|
| B1 | S01 witness halt dishonest; §8.4 shortcut false | **Fixed** | The shortcut is gone. `haltFrontier` (`contract/invariants.ts:343`) iterates every current DAG revision and node, not the witness IDs. I rechecked the v2 witness against §8.2 and §8.4 by hand. At `ev:s01-017` no actor is active (all three settled). `runVerifier(n:spike, slot:test)` is drained by `ev:s01-012`. `requestReview(rq:dag:root@2/cp:spike)` is drained by `ev:s01-014` on the same item. `wake(ag:neon)` ends when `ag:neon` returns. The `verify` row is empty. No aggregate is `accept`, because `slot:pref` and `slot:human` are unjudged. Every agent row lacks a sender. `qn:interpretation` is open. Slots (capacity 2) and escrow (8 + 10 + 2 of 50) also check out. The fold in `tests/fv01-witness.test.ts` is partial: it ignores DAG candidates and dependencies. That is disclosed in §18, and FV02 replays the trace |
| B2 | `assessorKey` not bound to sender | **Fixed** | A reviewer judging a node other than its `reviews.target` gives `["I04.2","I05.6"]`. An executor named as assessor gives `["I05.3","I05.6"]`. I05.T2 stamps from the actor kind for every new judgment (`invariants.ts:1121-1139`) |
| B3 | Falsification direction unbound | **Fixed** | A finding on another version of the subject gives `["I07.2"]`. Class `uncertainty` gives `["I07.2"]`. A finding cited from a judgment outside the authority gives `["I07.2"]`. A reject as authority gives `["I04.2","I04.3","I07.2"]` |

N1–N8 and round-1 items 15–18 are also closed. Each has a regression in `tests/fv01-g0r2-regressions.test.ts` or a new clause (I03.7, I09.7, I09.8, I11.2, I13.4), and the D028 closing row matches what I observed.

## Blocking findings

### B1 (r3). No rule maps an `other` artifact to the sheet that judges it, so artifact legality and the frontier are undefined

Text:

- `docs/contract-v2.md:229` (`commit`): "sheet scope matches subject → `malformed_payload`". `docs/contract-v2.md:242` (`recordJudgment`): "its contract scope must match the subject (`malformed_payload`)".
- `contract/records.ts:202`: `ResultsContent.scope = { dag: DagId; node?: NodeId }`. A scope names a DAG or a node and nothing else. "Matches" is never defined. For node and DAG subjects the reading is obvious. For an `other` artifact (and a Spec, Problem or Idea) no reading follows from the text.
- `docs/contract-v2.md:282` (`integrate` frontier row): "node or artifact whose aggregate is `accept` under **its sheet's** current contract". A node has `results` and a DAG has `content.results`. An `other` artifact has no sheet field.
- `docs/contract-v2.md:284` (`extract` row) presupposes "valid accepted current `other` artifact". The `proposeIdea` `reuses` precondition (`:215`) needs the reused refs valid, accepted and current. Parent §7.2 ("verify the extracted module as a standalone artifact and add it as a dependency of a new Idea") and sub-spec S05 ("verify extraction/reuse") use this path.
- The committed fixture assumes one answer: `art:impl@1` carries an acceptance basis under the node sheet `sheet:spike` (`tests/fixtures/states.ts:199-202`). The contract never states it.

Consequences, by probe. `probe-r3e.mts` builds the fixture's reading exactly: `art:lib` is the output of a completed work attempt `at:x` on `n:research` under `sheet:research`, and it has an applicable human accept on that sheet's only required slot. Nothing is running and a question is open. `probe-r3b.mts` shows that no predicate objects to the sheet a basis names:

```
B1-P4' state clean?: []
B1-P4' blocked_on_human holds, halt frontier: {"holds":true,"f":[]}
P4c art:lib accepted under sheet:build: []
```

1. **Legality.** FV02 can read "matches" as "the artifact is an output of an attempt on the sheet's node", which is the fixture's reading. FV03 can read it as "artifacts never match a scope", so every artifact `commit` and `recordJudgment` is `malformed_payload`. Both readings pass every predicate. Under the second reading, `extract` never fires and only DAGs can be reused. G03.3 is then still reachable through DAG reuse (`tests/fv01-goals.test.ts:126`), but S05 extraction is not.
2. **Frontier.** FV03 compares the set of (op, target) pairs (`:269`), and the two readings produce different `integrate` candidate sets.
3. **Halt (c), conditional on the fixture's reading.** `haltFrontier` limits `integrate` candidates to "the nodes of current revisions and the latest version of each DAG" (`:291`, `invariants.ts:363-385`). It never lists a non-DAG artifact. Under the fixture's reading, a run with a commit-ready artifact, nothing running and an open question halts `blocked_on_human`, as B1-P4' shows, even though a controller `commit` is legal. `:293` claims that "FV02's `isLegal` and FV03's oracle must agree with it on every halt", and that is false for these candidates. §18 and A27 (read in full) disclose that root rows are excluded, not that controller artifact commits are. This narrows parent §6.2 (line 342) "no legal productive action" without disclosure. FV04's S05 causal path "falsify → extract → reuse" (`docs/fv-plan.md:170`) runs through exactly these artifacts.

Related gap, same root (`probe-r3.mts` P1): no predicate checks that a node's basis contract is the node's own sheet. `n:research` accepted under `sheet:build`, another node's weaker sheet (one deterministic slot instead of its human slot), gives `[]`. DAGs get this check from I13.4 (`invariants.ts:752`). Nodes do not. The contract states the rule only through the undefined "scope matches". No guard in `contract/guards.ts` corresponds to it, so FV07 cannot expose it either.

**Fix (text plus one conjunct):**

1. Define "sheet scope matches subject" for every subject kind. One option: a node matches `{dag: d, node: n}` with `d@v/n`. A DAG matches `{dag: d}` with no node. An `other` artifact matches the node sheet of the node whose work attempt lists it in `outputRefs`. Spec, Problem, Idea and judgment subjects match nothing. If `other` artifacts should not be committable at all, say so and delete the artifact half of the `integrate` and `extract` rows.
2. Use the same rule to define "its sheet" in the `integrate` frontier row.
3. Either add committable artifacts to `haltFrontier`'s `integrate` candidates, or disclose the narrowing in §18 and A27 and delete the claim at `:293`.
4. Add the conjunct to I04 or I06.3: a valid accepted subject's `basis.contract.id` is its own sheet under that rule (extending I13.4's DAG check to nodes and artifacts). Add one violating example, built like P1, and a guard (for example `sheet-scope`).

### B2 (r3). The `integrate` row permits integrating an invalid node, and no predicate flags it

Text:

- `docs/contract-v2.md:229` (`commit`) starts with "Subject not invalid → `invalid_lifecycle`" and checks dependencies, contract currency and the child DAG.
- `docs/contract-v2.md:230` (`integrate`) checks the attempt, revision, epoch, base, write-set, workspace and aggregate. It has no "subject not invalid", no dependency check, no contract-currency check and no child-DAG check. The halt frontier (`:291`) says the `integrate` row carries "the state preconditions of `commit`/`integrate`", but the row lists none of those.
- §4 says "An invalidation is permanent for that version". I08.T1 keeps the `invalid` field, but nothing stops a step from setting `tier: accepted` beside it and advancing the head.

Probe (`probe-r3e.mts`). The pre-state is `populatedState` before `ig:1`, with `n:spike` already `rejected` and every predicate clean. An accepted `integrate` keeps `invalid`, sets the tier to `accepted` with a fresh basis, records `ig:1` and advances `ws:root` to the candidate:

```
N1 pre-state clean?: []
N1 integrate of a rejected node: invalid kept, tier accepted, head advanced: {"t":[],"s":[]}
```

The probe's rejection cites an unqualified reject, to keep it minimal. A realistic route goes like this. Commit `n:spike` with aggregate `reject` under `sheet:spike@1`. Root then refines the sheet to v2. Every v2 required slot gets an applicable accept. The `integrate` row now holds, and nothing in it or in the predicates refers to the standing.

Rules broken: sub-spec I10 ("Only authorized verified integration updates accepted snapshot"), I04 and parent §10.4 ("a required deterministic failure or unresolved required review withholds acceptance"), and §4's permanence rule. Legality is unpinned. A builder following `:230` literally accepts. A builder reading `:291` or "(as in commit)" rejects. No predicate decides between them. The I06.T1 freshness check covers dependencies, contract and qualifications on `integrate`, so those parts are pinned in legality and open only in reason and order.

**Fix.**

1. Give the `integrate` row `commit`'s checks, in a fixed position with their reasons. These are subject not invalid (`invalid_lifecycle`), every dependency valid, accepted and current (`stale_dependency`), the judged contract current (`stale_contract`), and the delegating node's child DAG accepted (`stale_dependency`).
2. Add a transition conjunct to I06.T1, next to the existing freshness rule: a standing newly accepted in a step was not invalid in the pre-state. Alternatively, add a state conjunct to I10: an integration's node is valid and accepted.
3. Add one violating example built like the probe.

## Non-blocking findings

Each one is reason-level drift, a predicate gap for a rule the text states, or a disclosed modelling choice. None makes FV02 and FV03 disagree on legality in a way the predicates fail to pin, except where noted. All probes are in the appendix.

| # | Finding | Where | Probe (verbatim) | Fix |
|---|---|---|---|---|
| N1 | Promoted to B2 (r3) after a probe showed the invalid-subject case is unpinned. Of the remaining parts, dependency, currency and qualification checks on `integrate` are pinned in legality by I06.T1 and open only in reason and order | `docs/contract-v2.md:230` | see B2 | see B2, fix 1 |
| N2 | "Nodes whose target writes a workspace accept only through `integrate`" sits in the On-acceptance column with no reason. No predicate flags a `commit` that accepts such a node without an integration | `docs/contract-v2.md:229` | `P2 clean pre-state: []` / `P2 commit (not integrate) accepts workspace-writing n:spike; no integration; head unchanged: {"t":[],"s":[]}` | Make it a precondition with a reason (for example `invalid_lifecycle`). Add a state conjunct: a valid accepted node with non-empty `allowedWrites` has `basis.integration` |
| N3 | The outcome of a `commit` on a subject that is already valid and accepted is unstated. Accepting it and rewriting the basis, or rejecting it, both pass every predicate | `docs/contract-v2.md:229` | `P8 accepted re-commit …: {"t":[],"s":[]}` / `P8 same event rejected invalid_lifecycle: {"t":[],"s":[]}` | State it, for example "subject not valid accepted → `invalid_lifecycle`" |
| N4 | I06.T1 does not require a newly accepted standing to be the event's own subject. A commit of X can also accept Y | `invariants.ts:1143-1151` | `P3 commit of n:research (already accepted) also accepts dag:child@1: {"t":[],"s":[]}` | Require the key to be `subjectKey(e.payload.subject)` (commit) or the payload node (integrate) |
| N5 | The `commit` row has no precondition for I13.4, a DAG aggregate citing independent evidence. A reducer following the row accepts, and I13.4 (a state clause with its own violating example) flags the result. Legality is therefore pinned and the reason is unnamed | `docs/contract-v2.md:229`, `:165` | derived from the text; no new probe | Add "DAG subject: some basis judgment cites independent evidence → `missing_required_slot`" or a dedicated reason |
| N6 | I05.6 binds a test-runner or human judgment only to the class table. The verifier `id` and the human `id` are free in state; I05.T2 pins them at the transition. Separately, nothing requires the seeded classes to be disjoint. A28 calls the table trusted seed input. That last part is derived from `invariants.ts:806-816`: my P5 probe also changed a slot and printed `I04.2`, so it is not a clean demonstration | `invariants.ts:806-816` | `P7 test-runner judgment with a different verifier id, same key: []`; `P7b human-source judgment with id mallory …: []` | Seed precondition: the classes are disjoint. Human `id` is `root` in I05.6 |
| N7 | `budget_exhausted` holds with 91 units free and two active orchestrators (each with `held` 0). The text says so (`:240`), and free beyond the root envelope is unreachable by design. A halt can still cut off running children | `invariants.ts:401` | `P6 budget_exhausted holds with free/active: {"free":91,"holds":true,"active":["ag:neon","ag:neon2"]}` | FV04 S09 should report how often a budget halt interrupts active work |
| N8 | `npm run weaken` mutates files in place (see process note) | `scripts/weaken.mjs` | first `probe-r2` run during weaken | Run it in a temp copy, or document "nothing else may run" |

## §18 known gaps: acceptable?

| §18 item | Judgment |
|---|---|
| A13: no acceptance carry-over, no revalidation event | Acceptable. The weakening of sub-spec §4 and parent §4.4 is disclosed in A13, §5, §14 and §18. G03.4 keeps it distinct from "invalidate all history" |
| No review item deferred | True. Items 15–18 map to I09.7, I11.2, I13.4, I03.7 and I09.8, each with an example and a weakening |
| Halt frontier counts only `verify` and `integrate` | Acceptable for root rows (A27). Not acceptable as written for controller artifact commits: see B1, point 3 |
| DAG aggregate does not depend on its nodes' standing | Acceptable. Parent §8 lets the DAG-level sheet be evaluated "before all nodes finish" and says it must not merely count passes. The test fixture `rootAccepted` (`tests/fv01-invariants.test.ts:652`) accepts `dag:root@2` with `n:build` never executed, and `root_accepted` holds. That is consistent with the parent. FV04 S07 should check the revocation case |
| Pending `requestReview` without a question blocks both frontier halts | Acceptable. The run still stops with a reason (deadline, fuel or root cancel). FV04 should count it |
| S01 witness checked by a partial fold | Acceptable. I rechecked it by hand (above). FV02 replays it |
| A14 changes the S08 expectation | Acceptable. Disclosed. FV04 S08 must restate it |
| Schema parser not written | Acceptable. It belongs to FV02's boundary |
| `ReviewItem.status`/`evidence` mutable, outside I08.T1 | Acceptable. Carry to FV05 |

## Can FV02 and FV03 start in parallel?

After B1 and B2 (r3), yes. The signatures take no prose (`contract/step.ts`, `core/step.ts`). The import scan passes. The halt rule is pinned to one executable predicate (`haltReasonHolds`). Every round-2 payload rule (assessor stamps, typed falsify findings, authoritative qualify support) is written and checked. N2, N3 and N5 must be fixed before FV03 compares exact rejection reasons. They do not block parallel start. The predicates pin legality for N5. N2 and N3 concern controller-only events that the frontier never generates.

## Carry forward

- **FV02 (reducer):** implement `integrate` with `commit`'s invalidity, dependency, currency and child checks (B2). Reject a `commit` that would accept a workspace-writing node (N2), and a re-commit (N3). Accept only the event's own subject (N4). Add the I13.4 precondition on DAG commits (N5). Write the schema parser. Replay the S01 witness and confirm the halt at `ev:s01-017`.
- **FV03 (simulator and oracle):** compare reasons only after B2's row fix, N3 and N5 are written. Build hostile reviewer mocks that try the round-2 impersonations (wrong key, wrong target) and a mock that cites an `uncertainty` finding in a falsify payload. Include a seed whose policy lists one key under two classes (N6).
- **FV04 (scenarios):** S06 re-verification cost (A13). S07: a node goes stale by revocation while its DAG stays accepted. S08 restated under A14. S09: count budget halts that interrupt active work (N7) and runs that stall on a question-less `requestReview`.
- **Contract wording (with the B1/B2 fix):** §4 says re-verification "creates a new version or a new contract version and commits it afresh", but a node subject key carries no contract, so after a rejecting commit only a replan can re-accept that node version. State this, so FV02 and FV03 agree that a strengthened contract clears a veto only before a rejecting commit (A15).
- **FV05 (property tests):** properties for N2 (workspace node accepted with an integration), N4 (only the event's subject is newly accepted), I06.3 or I04 sheet identity for nodes (B1, item 4), `ReviewItem` immutability, and I08.D1 and I13.D1 once the reducer exists. Run `npm run weaken` in isolation (N8).
- **FV07 (mutants):** add a guard for sheet-scope matching (B1). No current guard covers it.

## What I tried that failed to refute the bar

- **Halt honesty after B1.** `haltReasonHolds` reads the pre-state through I11.T3, and the 21-case and 7-case tables cover each reason both ways. My one refutation (P4) is the artifact case in B1.
- **Assessor binding.** Reviewer off-target, executor as assessor, codex holding the vitest key, and a human key on an agent were all flagged.
- **Falsification.** Wrong version, wrong class, a finding outside the authority, and a reject as authority were all flagged.
- **Goals.** G01.2 rejects a silent stop (R2-7, run). From reading `contract/scenario.ts` and `tests/fv01-goals.test.ts`, not from new runs: G02 rejects runs with no observation or with a gate before the first observation, and G03.3 and G03.4 reject an invalidated reuse or survivor (`tests/fv01-goals.test.ts:142`).
- **Disclosures (c).** I checked A1–A28 and §18 against parent §4.4, §6–§8, §9.1 and §10. I did not read parent §§4.1–4.3 or §5 line by line. Only the artifact half of the halt frontier is undisclosed, and only under the fixture's reading.

## Appendix: probe scripts

Run from the repo root with `npx tsx <file>`, and never while `npm run weaken` runs. `probe-r2.mts` and `weaken-r2.mjs` are the round-2 appendix scripts, unchanged. Probe P4 in `probe-r3.mts` reused `ag:codex`'s judgment and picked up an unrelated I05.6. `probe-r3b.mts` puts the artifact under a sheet whose node did not produce it. `probe-r3e.mts` is the clean build of the fixture's reading, and it is the one B1 cites. P2 in `probe-r3.mts` had a dirty pre-state (`I07.2`), and `probe-r3d.mts` reruns it on a clean one. `probe-r3e.mts` also holds the B2 probe.

### `probe-r3e.mts` (B1 under the fixture's reading; B2)

```
B1-P4' state clean?: []
B1-P4' blocked_on_human holds, halt frontier: {"holds":true,"f":[]}
N1 pre-state clean?: []
N1 integrate of a rejected node: invalid kept, tier accepted, head advanced: {"t":[],"s":[]}
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds, haltFrontier } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
{ // B1: art:lib is the output of a completed work attempt on n:research under sheet:research, with an applicable human accept
  const lib = { kind: "artifact", ref: { id: "art:lib", v: 1 } };
  const byX = { kind: "agent", agent: "ag:x", role: "executor" };
  const s = mut((n) => {
    for (const a of Object.values<any>(n.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled";
    n.slots.holders = [];
    n.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" });
    n.agents["ag:x"] = { ...clone(n.agents["ag:claude"]), id: "ag:x", reservation: "rs:x", assignment: { ...n.agents["ag:claude"].assignment, node: "n:research", contract: { id: "sheet:research", v: 1 } } };
    n.agents["ag:neon"].children.push("ag:x");
    n.reservations["rs:x"] = { ...clone(n.reservations["rs:claude"]), id: "rs:x", actor: "ag:x", envelope: 1, charged: 1, contract: { id: "sheet:research", v: 1 } };
    n.reservations["rs:neon"].held -= 1; n.budget.spent += 1;
    n.attempts["at:x"] = { ...clone(n.attempts["at:claude"]), id: "at:x", reservation: "rs:x", agent: "ag:x", node: { dag: { id: "dag:root", v: 2 }, node: "n:research" },
      contract: { id: "sheet:research", v: 1 }, outputRefs: [{ id: "art:lib", v: 1 }], observations: [], actual: 1 };
    delete n.attempts["at:x"].candidateSnapshot;
    n.sheets["sheet:research"].attempts.push("at:x");
    n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:lib", authoredBy: byX }];
    n.standing["artifact:art:lib@1"] = { subject: lib, tier: "proposed" };
    n.judgments["j:lib"] = { ...clone(n.judgments["j:research"]), id: "j:lib", subject: lib };
    n.sheets["sheet:research"].judgments.push("j:lib");
  });
  show("B1-P4' state clean?", cl(s));
  show("B1-P4' blocked_on_human holds, halt frontier", { holds: haltReasonHolds(s, "blocked_on_human"), f: haltFrontier(s) });
}
{ // B2: integrate of a node whose pre-state standing is rejected
  const SK = "node:dag:root@2/n:spike";
  const before = mut((s) => {
    delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop();
    delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
    s.judgments["j:rej"] = { ...clone(s.judgments["j:test"]), id: "j:rej", verdict: "reject", findings: [] }; delete s.judgments["j:rej"].qualification;
    s.sheets["sheet:spike"].judgments.push("j:rej");
    s.standing[SK] = { subject: s.standing[SK].subject, tier: "authorized", invalid: { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej" }, event: "ev:rej" } };
  });
  const after = mut((n) => {
    const e = { id: "ev:integrate-x", at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
    n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
    const b = clone(populatedState.standing[SK].basis); b.event = "ev:integrate-x";
    n.standing[SK] = { ...n.standing[SK], tier: "accepted", basis: b };
    n.integrations["ig:1"] = clone(populatedState.integrations["ig:1"]);
    n.artifacts.workspace["ws:root"].push(clone(populatedState.artifacts.workspace["ws:root"][1]));
  }, before);
  show("N1 pre-state clean?", cl(before));
  show("N1 integrate of a rejected node: invalid kept, tier accepted, head advanced", { t: tl(before, after), s: cl(after) });
}
```

### `probe-r3.mts` (output)

```
control populated: []
P1 n:research accepted under sheet:build (another node's weaker sheet): []
P2 commit (not integrate) accepts workspace-writing n:spike, no integration, head unchanged: {"prevS":["I07.2"],"t":[],"s":[]}
P3 commit of n:research (already accepted) also accepts dag:child@1: {"t":[],"s":[]}
P4 base: blocked_on_human holds / frontier: {"holds":true,"f":[],"s":[]}
P4 art:lib aggregate accept under sheet:spike (commit legal?), blocked_on_human holds / frontier: {"holds":true,"f":[],"s":["I05.6"]}
P5 overlapping assessor classes in seeded policy; reviewer carries vitest key: ["I04.2"]
P6 budget_exhausted holds with free/active: {"free":91,"holds":true,"active":["ag:neon","ag:neon2"]}
P7 test-runner judgment with a different verifier id, same key: []
P7b human-source judgment with id mallory and the human key: []
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds, haltFrontier } = await import(`${R}/contract/invariants.ts`);
const { populatedState, seedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const step = (prev: any, event: any, f: (n: any) => void, fuel = 1, disposition: any = { kind: "accepted" }, effects: any[] = []) =>
  mut((n) => { n.log.push({ event, disposition, fuel, effects }); n.fuel.remaining -= fuel; f(n); }, prev);
const research = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" };
const RK = "node:dag:root@2/n:research";
show("control populated", cl(populatedState));
{ // P1
  const s = mut((n) => {
    n.judgments["j:wrongsheet"] = { ...clone(n.judgments["j:test"]), id: "j:wrongsheet", subject: research, contract: { id: "sheet:build", v: 1 }, findings: [] };
    n.sheets["sheet:build"].judgments.push("j:wrongsheet");
    n.standing[RK].basis = { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:wrongsheet" }, deps: ["idea:i:root@1"], qualifications: ["q:vitest"], event: "ev:commit-research" };
  });
  show("P1 n:research accepted under sheet:build (another node's weaker sheet)", cl(s));
}
{ // P2 (dirty pre-state; see probe-r3d)
  const before = mut((s) => { delete s.standing["node:dag:root@2/n:spike"]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); });
  const after = step(before, { id: "ev:commit-spike", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" }, sheet: "sheet:spike" } }, (n) => {
    n.clock = 130;
    const b = clone(populatedState.standing["node:dag:root@2/n:spike"]); delete b.basis.integration; delete b.basis.base; b.basis.event = "ev:commit-spike";
    n.standing["node:dag:root@2/n:spike"] = b;
  }, 2);
  show("P2 commit (not integrate) accepts workspace-writing n:spike, no integration, head unchanged", { prevS: cl(before), t: tl(before, after), s: cl(after) });
}
{ // P3
  const before = mut((s) => { delete s.standing["artifact:dag:child@1"]; });
  const after = step(before, { id: "ev:commit-x", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: research, sheet: "sheet:research" } }, (n) => {
    n.clock = 130;
    n.standing["artifact:dag:child@1"] = clone(populatedState.standing["artifact:dag:child@1"]);
    n.standing["artifact:dag:child@1"].basis.event = "ev:commit-x";
  }, 2);
  show("P3 commit of n:research (already accepted) also accepts dag:child@1", { t: tl(before, after), s: cl(after) });
}
{ // P4 (superseded by probe-r3b)
  const nothing = (s: any) => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
  const q = (s: any) => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
  const base = mut((s) => { nothing(s); q(s); });
  const s = mut((n) => {
    n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:lib" }];
    n.standing["artifact:art:lib@1"] = { subject: { kind: "artifact", ref: { id: "art:lib", v: 1 } }, tier: "proposed" };
    n.judgments["j:lib-test"] = { ...clone(n.judgments["j:test"]), id: "j:lib-test", subject: { kind: "artifact", ref: { id: "art:lib", v: 1 } }, findings: [] };
    n.judgments["j:lib-rev"] = { ...clone(n.judgments["j:review"]), id: "j:lib-rev", subject: { kind: "artifact", ref: { id: "art:lib", v: 1 } } };
    n.sheets["sheet:spike"].judgments.push("j:lib-test", "j:lib-rev");
  }, base);
  show("P4 base: blocked_on_human holds / frontier", { holds: haltReasonHolds(base, "blocked_on_human"), f: haltFrontier(base), s: cl(base) });
  show("P4 art:lib aggregate accept under sheet:spike (commit legal?), blocked_on_human holds / frontier", { holds: haltReasonHolds(s, "blocked_on_human"), f: haltFrontier(s), s: cl(s) });
}
{ // P5
  const s = mut((n) => {
    n.policy.assessorKeys.reviewer.push(KEY.vitest);
    n.agents["ag:codex"].reviews.key = KEY.vitest;
    n.judgments["j:review"] = { ...n.judgments["j:review"], assessorKey: KEY.vitest, qualification: "q:vitest", slot: "slot:test" };
    n.judgments["j:test"].assessor = { kind: "agent", agent: "ag:codex" };
    n.judgments["j:test"].assessorKey = KEY.vitest;
  });
  show("P5 overlapping assessor classes in seeded policy; reviewer carries vitest key", cl(s));
}
{ // P6
  const s = mut((n) => { n.budget.free += n.budget.reserve; n.budget.reserve = 0; n.reservations["rs:neon"].held = 0; n.budget.free += 28; n.reservations["rs:neon2"].held = 0; n.budget.free += 15; });
  show("P6 budget_exhausted holds with free/active", { free: s.budget.free, holds: haltReasonHolds(s, "budget_exhausted"), active: Object.values<any>(s.agents).filter((a) => ["queued","running","waiting"].includes(a.status)).map((a) => a.id) });
}
{ // P7
  const s = mut((n) => { n.judgments["j:test"].assessor = { kind: "external", source: "test-runner", id: "anything" }; });
  show("P7 test-runner judgment with a different verifier id, same key", cl(s));
  const h = mut((n) => { n.judgments["j:research"].assessor = { kind: "external", source: "human", id: "mallory" }; });
  show("P7b human-source judgment with id mallory and the human key", cl(h));
}
```

### `probe-r3b.mts` (B1, clean)

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, haltReasonHolds, haltFrontier } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const nothing = (s: any) => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any) => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
const base = mut((s) => { nothing(s); q(s); });
const lib = { kind: "artifact", ref: { id: "art:lib", v: 1 } };
const s = mut((n) => {
  n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:lib" }];
  n.standing["artifact:art:lib@1"] = { subject: lib, tier: "proposed" };
  n.judgments["j:lib-test"] = { ...clone(n.judgments["j:test"]), id: "j:lib-test", subject: lib, contract: { id: "sheet:build", v: 1 }, findings: [] };
  n.sheets["sheet:build"].judgments.push("j:lib-test");
}, base);
show("P4 base", { holds: haltReasonHolds(base, "blocked_on_human"), f: haltFrontier(base), s: cl(base) });
show("P4 art:lib has an applicable accept on every required slot of sheet:build; blocked_on_human holds?", { holds: haltReasonHolds(s, "blocked_on_human"), f: haltFrontier(s), s: cl(s) });
const acc = mut((n) => { n.standing["artifact:art:lib@1"] = { subject: lib, tier: "accepted", basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:lib-test" }, deps: [], qualifications: ["q:vitest"], event: "ev:commit-lib" } }; }, s);
show("P4c art:lib accepted under sheet:build", cl(acc));
```

### `probe-r3c.mts` (B2/B3 generality)

```
B3g-a finding targets art:assume v2 (another version): ["I07.2"]
B3g-b finding class 'uncertainty': ["I07.2"]
B3g-c cause cites a finding in a judgment not in authority (j:review): ["I07.2"]
B3g-d authority is a reject on the experiment: ["I04.2","I04.3","I07.2"]
B2g-a reviewer judges a node other than its reviews.target: ["I04.2","I05.6"]
B2g-b executor agent as judgment assessor: ["I05.3","I05.6"]
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
show("B3g-a finding targets art:assume v2 (another version)", cl(mut((n) => { n.artifacts.other["art:assume"].push({ ...clone(n.artifacts.other["art:assume"][0]), v: 2, previous: { id: "art:assume", v: 1 } }); n.standing["artifact:art:assume@2"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 2 } }, tier: "proposed" }; n.judgments["j:test"].findings[0].target.ref.v = 2; })));
show("B3g-b finding class 'uncertainty'", cl(mut((n) => { n.judgments["j:test"].findings[0].class = "uncertainty"; })));
show("B3g-c cause cites a finding in a judgment not in authority (j:review)", cl(mut((n) => { n.judgments["j:review"].findings = [clone(n.judgments["j:test"].findings[0])]; n.standing["artifact:art:assume@1"].invalid.cause.finding.judgment = "j:review"; n.standing["artifact:art:assume@1"].invalid.cause.authority = ["j:test"]; })));
show("B3g-d authority is a reject on the experiment", cl(mut((n) => { n.judgments["j:test"].verdict = "reject"; })));
show("B2g-a reviewer judges a node other than its reviews.target", cl(mut((n) => { n.judgments["j:review"].subject = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }; })));
show("B2g-b executor agent as judgment assessor", cl(mut((n) => { n.judgments["j:review"].assessor = { kind: "agent", agent: "ag:claude" }; })));
```

### `probe-r3d.mts` (N2 on a clean pre-state, N3)

```
P2 clean pre-state: []
P2 commit (not integrate) accepts workspace-writing n:spike; no integration; head unchanged: {"t":[],"s":[]}
P8 accepted re-commit of already-accepted n:research (basis.event rewritten): {"t":[],"s":[]}
P8 same event rejected invalid_lifecycle: {"t":[],"s":[]}
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const step = (prev: any, event: any, f: (n: any) => void, fuel = 1) =>
  mut((n) => { n.log.push({ event, disposition: { kind: "accepted" }, fuel, effects: [] }); n.fuel.remaining -= fuel; f(n); }, prev);
const SK = "node:dag:root@2/n:spike";
const before = mut((s) => { delete s.standing[SK]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" }; });
const after = step(before, { id: "ev:commit-spike", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" }, sheet: "sheet:spike" } }, (n) => {
  n.clock = 130; const b = clone(populatedState.standing[SK]); delete b.basis.integration; delete b.basis.base; b.basis.event = "ev:commit-spike"; n.standing[SK] = b; }, 2);
show("P2 clean pre-state", cl(before));
show("P2 commit (not integrate) accepts workspace-writing n:spike; no integration; head unchanged", { t: tl(before, after), s: cl(after) });
const RK = "node:dag:root@2/n:research";
const re = step(populatedState, { id: "ev:recommit", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, sheet: "sheet:research" } }, (n) => { n.clock = 130; n.standing[RK].basis.event = "ev:recommit"; }, 2);
show("P8 accepted re-commit of already-accepted n:research (basis.event rewritten)", { t: tl(populatedState, re), s: cl(re) });
const rej = mut((n) => { n.log.push({ event: { id: "ev:recommit", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, sheet: "sheet:research" } }, disposition: { kind: "rejected", rejection: { event: "ev:recommit", reason: "invalid_lifecycle", class: "precondition" } }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; });
show("P8 same event rejected invalid_lifecycle", { t: tl(populatedState, rej), s: cl(rej) });
```
