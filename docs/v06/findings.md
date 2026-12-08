# v0.6 prototype: findings

Format: verification spec 9.1. IDs FND-001..FND-019 come from the core build and chapters 1-6; FND-020..FND-024 come from chapters 7-10. Each `finding` frame in the replay carries one of these ids and a one-line text; the full record is here. Nothing was patched into the JSON.

```yaml
id: FND-001
motivation: L10 / D078 / D088 / F29 / R07
hypothesis: >-
  halt complete needs the root outcome contract accepted on the current root output head, and every accepted-level Need that head declares must be current and valid. That is as strong as the declared dependencies, not stronger.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual + generated
  tool_and_bounds: reducer stopReason in v06/core/kernel.ts; deterministic world, chapters 1-11, no random seed
  fixture: world/replay.json (final tick of the last chapter) and tests/halts.test.ts
expected:
  state: root O0 accepted under C:root with all declared needs valid gives complete; node passes alone never complete (U28)
  allowed: [tick]
  forbidden: [tick while the root contract is unaccepted or a declared need is stale]
observed:
  state: the reducer cannot tell (scenario: a root output whose code depends on an undeclared assumption, such as the session length, while every declared need holds): the contract is accepted and every declared need is current, so complete is reachable although the product contradicts an undeclared coupling
  action_space: none; complete is offered
  messages: none (a tick event)
  minimized_trace: 1. realize O0 under C:root with needs that omit the coupling; 2. review and publish; 3. tick gives complete
classification: missing_representation (R07)
impact: Completion is as honest as the declared needs. Undeclared semantic coupling is invisible to the kernel, as the design intends; the limit is recorded, not patched. It affects every use case whose correctness rests on an assumption nobody declared.
proposed_change: >-
  Do not add a kernel rule. Require the aggregate contract to name a review slot whose recipe asks the reviewer to list undeclared couplings, and treat each listed coupling as a new declared Need (a revise batch). Alternative: a Need kind 'assumption' that a reviewer must list, so absence is explicit.
what_stays_true: K4 exact digests, U28 (node passes never imply completion), F31 (no complete with a failed root contract).
verification_after_change: not run
```

```yaml
id: FND-002
motivation: cross-reference and version mismatches between the three spec files, found while reading all three
hypothesis: >-
  The three specs are one contract. Their cross-references, version labels and link targets should resolve and agree.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual read
  tool_and_bounds: grep of file names, versions and headings in docs/updated-improved-specs/*.md
  fixture: functional_core_spec.md, verification_tweak_spec.md, root_problem_tweak_spec.md
expected:
  state: every link resolves and every spec names the same versions
  allowed: [n/a]
  forbidden: [n/a]
observed:
  state: (1) the core header links functional_core_verification_spec_v0.6.md and recursive_scientific_engineering_spec_v0.5.md; the files are verification_tweak_spec.md and root_problem_tweak_spec.md. (2) The verification spec links recursive_scientific_engineering_functional_core_v0.6.md; the file is functional_core_spec.md. (3) The root spec (v0.5) says core v0.5 is normative and links ...functional_core_v0.5.md, while the core spec calls itself v0.6 and says it supersedes v0.3-v0.5. (4) The root spec cites 'nine behavioral traces in the core spec'; core v0.6 has the nine message rules M1-M9 and eight K groups but no nine traces. (5) The verification spec addresses 'the agent implementing the v0.2 functional core' while its title says v0.6. (6) Mojibake: core 3 'Rel8;1:3uationships', verification D07 'propo8;1:3useTransition', the root C5 diagram. (7) Verification 10 suggests core/ sim/ tests/ formal/ at the repo top; the v0.6 prototype lives in v06/. (8) Core 3 calls Node and Slice first-class anchors but the DAG type has no aggregate field, yet core 6 requires an aggregate section.
  action_space: none
  messages: none
  minimized_trace: see observed.state
classification: spec_ambiguous (documentation drift; no behavioral conflict found)
impact: A reader following links lands nowhere; a verifier could check the wrong version of a rule. No reducer behavior depends on it.
proposed_change: >-
  Rename links to the real file names, state one version triple (root 0.5, core 0.6, verification 0.6) in all three headers, drop or define 'nine behavioral traces', add aggregate to the DAG type, remove the mojibake. Readings chosen meanwhile are in assumptions.md (A02, A39).
what_stays_true: All normative rules; this is wording only.
verification_after_change: not run
```

```yaml
id: FND-003
motivation: P1 objects vs refs (coordinator decision, design.md section 1b); v1 evidence: D029/D041/D046 (two derivations of one status drifted); D09 churn: delegating a step needed a new DAG revision.
hypothesis: >-
  State is immutable objects plus a small table of mutable refs (selected, head, essential, delegation, pathOwner); Problem.currentIdea, Problem.essential and Node.child leave the objects.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: promotion is one ref change (setEssential) and delegation is one ref change (delegate) with no new revision; F08 duplicate promotion is checked on the ref.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-004
motivation: P2 one revise algebra (coordinator decision, design.md section 1b); v1 evidence: per-workflow handlers in the v1 core (37 to 40 guards; G0 r1-r4 kept finding unguarded paths).
hypothesis: >-
  Every authoritative change is a Batch with six ops (putObject, setHead, select, setEssential, delegate, setPathOwner) validated against the whole post-state.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: chapters 3, 4, 6 and 9 publish module activation, spec revision, falsification and trust revocation through one publish transition; the guard registry has one family of post-state guards.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-005
motivation: P3 discriminated unions (coordinator decision, design.md section 1b); v1 evidence: F02 and F04 in the verification spec; D021/D059 dead (kind, reason) pairs.
hypothesis: >-
  Artifact.body is a tagged union and role is its tag; Idea is trial (inline seed) or rolling (controls).
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: a rolling Idea without a bundle and a role/payload mismatch cannot be written down; the K1 predicate only checks that the controls exist and are owned.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-006
motivation: P4 one relation index (coordinator decision, design.md section 1b); v1 evidence: four hand-written cycle checks in v1 whose projections drifted.
hypothesis: >-
  All graph relations are derived into one typed edge list and one acyclic(edges, kinds) serves K2.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: edges(s) feeds the post-state guard K2-no-cycles, the K2 predicate and the graph view; the three projections are filters over it.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-007
motivation: P5 sections are derived (coordinator decision, design.md section 1b); v1 evidence: F24 and F25: a changed slice with no entry, or an authored report that displays a pass.
hypothesis: >-
  A Results Sheet section exists for every current node, slice and aggregate with the contract that element pins; its status is computed.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: authored text in R0 never changes a status (chapter 4 revises R0 and every section is unchanged); a planned slice has a section from the moment the DAG is published (chapter 1).
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-008
motivation: P6 ledger is accounts plus transfer (coordinator decision, design.md section 1b); v1 evidence: D044, D085, D089, D090 and the FV06 reserve-carving finding.
hypothesis: >-
  The only operation is transfer(from, to, amount, purpose) with purpose-checked account kinds; only a review purpose may draw from reserve:review.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: conservation is sum(accounts) == total after every frame (K7); the reserve rule and refunds to the funding account are property-tested in tests/ledger.test.ts.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-009
motivation: P7 actor lifecycle table (coordinator decision, design.md section 1b); v1 evidence: D083/D095: queued and waiting actors could author work, so slots did not bound work.
hypothesis: >-
  queued -> running <-> waiting -> closed; only running authors; waiting releases the slot.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: the spec leaves the lifecycle undefined. The prototype needs one runtime event beyond the design list (yield) to move running to waiting; see FND-018.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: missing_representation
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-010
motivation: P8 independence as a predicate (coordinator decision, design.md section 1b); v1 evidence: D075; the spec word 'independent' is undefined.
hypothesis: >-
  A judgment is independent iff the assessor did not produce the subject, its attempt, or the qualification it relies on.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: qualifiedAt implements it. The spec has no author field on a qualification, so Qualification.createdBy is a new representation (assumptions A18).
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: missing_representation
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-011
motivation: P9 reevaluation rule (coordinator decision, design.md section 1b); v1 evidence: the spec phrase 'as explicitly authorized by the contract/reevaluation policy' is unspecified; v1 basis-selection drift (D097).
hypothesis: >-
  Acceptance uses exactly one evaluation: the latest whose required slots are all judged. No 'most favorable' selection.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: implemented literally in Derived.verdict; the consequence for a newer incomplete evaluation is FND-016.
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: spec_ambiguous
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-012
motivation: P10 redundant fields dropped (coordinator decision, design.md section 1b); v1 evidence: fields two writers could disagree on.
hypothesis: >-
  DAG.output and Workspace.owner are dropped; Judgment.confidence and Check.method other than human are opaque.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: implementation + generated world
  tool_and_bounds: v06/core, world chapters; deterministic, no seed
  fixture: world/replay.json
expected:
  state: the decision removes the named structure without losing a chapter's behavior
  allowed: [all chapter requests]
  forbidden: [the states the old structure allowed to be written]
observed:
  state: no test needs the dropped fields; confidence 0.93 does not stop an uncertain verdict from withholding acceptance (chapter 9).
  action_space: unchanged by the decision
  messages: as usual per M1-M9
  minimized_trace: see the chapters
classification: redundant_structure
impact: the structure the decision removes cannot be represented, so the corresponding forbidden states are unreachable by construction.
proposed_change: >-
  keep the decision; revisit only if verification finds a behavior it prevents.
what_stays_true: K1-K8 stay green on every frame; every chapter's positive path stays reachable.
verification_after_change: new evidence: the chapters replay with K1-K8 checked on every frame
```

```yaml
id: FND-013
motivation: U27 / R08 / F21 (experiment pass versus hypothesis truth)
hypothesis: >-
  An experiment whose contract passes may falsify its parent hypothesis. Adopting the contradiction is only legal when the experiment did not depend on the tested anchor.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual (scripted world)
  tool_and_bounds: chapter 6; guard K5-contradiction-valid
  fixture: world/ch6.ts: two spikes, the first pinned S0#assumption as an input
expected:
  state: spike B (no pin) accepted; adoption publishes S0 with a corrected S0#assumption; exactly D0#integrate goes stale
  allowed: [revise publish of the adopting batch with spike B's finding]
  forbidden: [revise publish adopting spike A's finding]
observed:
  state: spike A's pass stays accepted evidence; adoption of its finding is rejected K5-contradiction-valid ('circular contract design'); spike B's adoption is accepted; D0#integrate is blocked on the old digest; D0#recur and D0#research stay done
  action_space: template revise disabled with K5-contradiction-valid for the circular batch
  messages: M3 to the declared consumer only
  minimized_trace: chapter 6 frames: circular adoption rejected, non-circular adopted
classification: spec_ambiguous (detection is limited to declared dependencies)
impact: The kernel flags circular design only through declared input pins or node needs; an undeclared dependency stays invisible (R07).
proposed_change: >-
  Keep the guard on adoption. Ask the experiment contract to list the anchors it assumes (a declared need) so the check has something to read.
what_stays_true: K5 experiment pass distinct from hypothesis truth; F21 both false-accept and over-invalidation are absent.
verification_after_change: new evidence in chapter 6
```

```yaml
id: FND-014
motivation: L11 / F28 (failed proposals are not free) and an unspecified sender rule
hypothesis: >-
  Fuel is charged for every actionable request, including rejected ones. The spec does not say who pays when the sender itself is invalid.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual + unit
  tool_and_bounds: kernel reduce and chargeFuel; chapters 1-5 near-neighbors
  fixture: any near-neighbor frame; tests/guards.test.ts
expected:
  state: rejected actionable requests charge one step to the sender
  allowed: [n/a]
  forbidden: [a closed or waiting sender buying a free attempt]
observed:
  state: reading chosen: a rejected request is charged iff the sender passed the L3 sender check (known, running, Neon, holds its assignment); otherwise nobody pays. Consequence: a return costs a step, so a scope that spent its last step cannot return unresolved. Honest termination needs one reserved step.
  action_space: K7-fuel rejects with no charge
  messages: none
  minimized_trace: chapter 10 scope-level impossible task
classification: spec_ambiguous / missing_representation
impact: A scope can be stranded: alive, unable to close, and blocking its parent's close (K7-close-settled).
proposed_change: >-
  Reserve one closing step per scope at allocation (a transfer into a close:<actor> account usable only by return), or make return free of fuel. The first keeps conservation.
what_stays_true: K7 conservation, finite budgets, honest terminal reason.
verification_after_change: not run
```

```yaml
id: FND-015
motivation: P1 versus core 3.2 (the seed authorizes trial work)
hypothesis: >-
  Trial heads must move when a candidate is returned, or no trial consumer can read it; but P1 says refs change only through a validated batch.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual
  tool_and_bounds: kernel doRealizeResult, applyOps(..., 'trial')
  fixture: any realize result frame
expected:
  state: a candidate is readable at trial level and never accepted
  allowed: [trial-level setHead on a candidate]
  forbidden: [any accepted-level change from a result]
observed:
  state: the realize result writes a candidate batch and applies only its putObject and trial setHead ops under the seed authority; accepted-level ops wait for publish. That is a ref change outside a published batch.
  action_space: n/a
  messages: n/a
  minimized_trace: chapter 1 frame 4
classification: missing_representation
impact: Either P1 needs a trial-publication batch kind, or 'trial authorized' must be a derived reading.
proposed_change: >-
  Derive trial-ness instead of storing a trial ref: a candidate is the trial head of an artifact iff it is the latest non-late candidate batch of an authorized scope and no accepted head is newer.
what_stays_true: K6 trial work never satisfies an accepted need; F15.
verification_after_change: not run
```

```yaml
id: FND-016
motivation: P9 / R09 (judge conflicts and reevaluation)
hypothesis: >-
  With 'latest complete evaluation', a newer evaluation that has already rejected one slot but still waits for another changes nothing until it completes.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual
  tool_and_bounds: Derived.verdict
  fixture: chapter 9 U31 sequence
expected:
  state: a reject that has arrived should not be ignored
  allowed: [n/a]
  forbidden: [publish on an older acceptance while a reject sits in a newer evaluation]
observed:
  state: an older accepted evaluation keeps the publish legal until the newer evaluation finishes. This is literal P9, deliberately.
  action_space: n/a
  messages: n/a
  minimized_trace: chapter 9
classification: spec_ambiguous
impact: A race: publish can win against an incoming reject of a rerun the owner itself requested.
proposed_change: >-
  Option A: a deterministic reject in any newer evaluation withholds immediately. Option B: requesting a reevaluation freezes publication of that subject until it completes. B needs no new rule in the verdict.
what_stays_true: no most-favorable selection.
verification_after_change: not run
```

```yaml
id: FND-017
motivation: L13 / D104 / D110
hypothesis: >-
  A later legal revoke must not make legal history look unauthorized. The same must hold for a non-revoking qualification revision.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual + unit
  tool_and_bounds: Judgment.counted, qualificationCurrent; chapter 9 U32; tests/l13.test.ts
  fixture: revoke Q:codex-sess after OS was accepted under it
expected:
  state: acceptance withheld for OS and the artifacts that need it; S0, D0 and independent artifacts stay valid; all K-predicates green
  allowed: [publish of anything that needs OS]
  forbidden: [re-judging a stored judgment against today's revocation set]
observed:
  state: current acceptance is derived from the current qualification ref; a judgment pinned to an older revision stops counting even when the new revision is active (any change forces a new evaluation). Conservative: broadening a scope also invalidates.
  action_space: n/a
  messages: M8 to the owners of the users and their dependents
  minimized_trace: chapter 9
classification: spec_ambiguous
impact: A harmless qualification edit (for example adding a second scope) invalidates every acceptance that relied on it.
proposed_change: >-
  Distinguish revocation (active:false) from refinement: store on the revision whether it narrows, keeps or widens scope; widening keeps judgments, narrowing invalidates.
what_stays_true: evidence and commits retained; no optional judgment substitutes for a revoked required slot.
verification_after_change: not run
```

```yaml
id: FND-018
motivation: D08 / U34 / core 5 (what the five actions plus the listed runtime events can express)
hypothesis: >-
  The five actions and the listed runtime events should express every scenario step.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual
  tool_and_bounds: chapters 3 and 5
  fixture: world/ch3.ts, ch5.ts
expected:
  state: running a retained module again and releasing a slot are expressible
  allowed: [decompose, dispatch]
  forbidden: [none]
observed:
  state: two steps needed extra vocabulary: (a) 'run the retained module IA again for another assignment' is decompose with reuse (no new records, only a Neon invocation); (b) 'the actor finished its turn and releases the worker slot' is a yield runtime event. Neither adds a mutation tool; both extend request and event shapes.
  action_space: n/a
  messages: n/a
  minimized_trace: chapter 3 (module run), chapter 5 yields
classification: missing_representation
impact: Without them a retained module cannot run twice and a waiting parent cannot release its slot.
proposed_change: >-
  Name them in the spec: decompose may target an existing retained child Idea; the runtime emits yield when an actor ends its turn.
what_stays_true: five actions, one reducer, one message policy.
verification_after_change: not run
```

```yaml
id: FND-019
motivation: D09 / F23 / M3 (first publish of a new anchor)
hypothesis: >-
  M3 notifies declared consumers of a changed anchor. The first publish of an anchor changes it from absent to present.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: manual
  tool_and_bounds: publishFacts
  fixture: chapter 3 module activation
expected:
  state: a consumer that declared a need on an anchor not yet published learns when it appears
  allowed: [M3 to the declared consumer]
  forbidden: [M3 to unrelated owners]
observed:
  state: M3 and M4 reach the DAG owner at module activation, and it is also the publisher: a self-notification. The spec names the owner and does not say whether the publisher is excluded.
  action_space: n/a
  messages: M3 and M4 to N0 at publish
  minimized_trace: chapter 3
classification: spec_ambiguous
impact: Noise in inboxes; no correctness impact.
proposed_change: >-
  Say whether the publisher is excluded from its own M3-M5 recipients; the prototype includes it.
what_stays_true: M3/M4 recipients are exactly the declared owners and consumers.
verification_after_change: not run
```


```yaml
id: FND-020
motivation: U34 / F10 / core 5 (what makes a return 'verified')
hypothesis: >-
  A verified return should cite evidence that belongs to the returning assignment, not any accepted candidate in the state.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: generated (chapter 7/10 world)
  tool_and_bounds: guard K3-return-evidence; world/ch7.ts, ch10.ts
  fixture: N:DOCS returned citing B:storeW, a candidate of another scope
expected:
  state: the return is rejected unless its evidence was produced under the returning assignment
  allowed: [return with evidence of its own scope]
  forbidden: [return citing another scope's accepted candidate]
observed:
  state: the guard only checks that each cited candidate is accepted under its own contract, so a foreign accepted candidate is accepted as evidence
  action_space: K3-return-evidence passes
  messages: M1/M2 would carry foreign evidence
  minimized_trace: chapter 10 frame citing B:storeW
classification: missing_representation
impact: A child can satisfy a verified return with someone else's accepted work; the parent still validates through its own review, so the damage is wasted review, not a false accept.
proposed_change: >-
  Require each cited batch's scope to be the returning actor's Idea or one of its descendants (batch.scope in the actor's subtree).
what_stays_true: K3 returns only close the current assignment; unresolved returns stay always legal.
verification_after_change: not run
```

```yaml
id: FND-021
motivation: P5 / L10 (aggregate section versus completion)
hypothesis: >-
  The aggregate Results Sheet section and the completion rule should agree on what 'accepted' means.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: generated (chapter 8 world)
  tool_and_bounds: Derived.sections and stopReason
  fixture: chapter 8 aggregate review of D0#agg under C:root
expected:
  state: an accepted aggregate section implies halt complete is reachable
  allowed: [tick]
  forbidden: [tick gives complete on a section that reads accepted without a root acceptance record]
observed:
  state: the aggregate section reads `accepted` when its contract is accepted on the evaluated candidate (latest evaluation), while `halt complete` keys on the acceptance record of the root output head, whose contract must be the policy root contract. The two can disagree.
  action_space: n/a
  messages: n/a
  minimized_trace: chapter 8
classification: redundant_structure
impact: A viewer shows a green aggregate while the run cannot complete.
proposed_change: >-
  Derive the aggregate section from the same predicate as completion (a published acceptance whose contract is the root contract), or make completion read the aggregate section. One definition.
what_stays_true: L10 completion rule; node passes never imply completion.
verification_after_change: not run
```

```yaml
id: FND-022
motivation: U32 (restoring acceptance after revocation)
hypothesis: >-
  After a required qualification is revoked and later re-qualified, the original candidate should be restorable by a new valid review.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: generated (chapter 9 world)
  tool_and_bounds: qualificationCurrent; chapter 9
  fixture: OS accepted under Q:codex-sess, revoked, re-qualified
expected:
  state: a new valid review restores acceptance
  allowed: [review under the new qualification revision]
  forbidden: [restoring from the old judgments]
observed:
  state: judgments pin the qualification revision they used (L13, FND-017); a re-qualified revision is a different ref, so the old acceptance never becomes current again and publish-once forbids republishing the same batch. A new candidate (new batch) is the only route.
  action_space: n/a
  messages: M8 only at revocation
  minimized_trace: chapter 9
classification: spec_ambiguous
impact: Restoring costs a full new candidate and publication even when the code is identical.
proposed_change: >-
  Allow a re-evaluation of the same subject under the new qualification and a `restore` publish that re-points the acceptance record (a new acceptance record for the same batch), or accept the cost and say so.
what_stays_true: evidence retained; no optional judgment replaces a revoked required slot.
verification_after_change: not run
```

```yaml
id: FND-023
motivation: P1 / core 3 (current revision of an object without a ref)
hypothesis: >-
  A staged candidate must not become current before it is published.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: generated (chapter 9) + unit
  tool_and_bounds: kernel doStage; core/derive.ts latest-revision accessors
  fixture: stage of a Qualification revision with active:false
expected:
  state: staging is evidence only; nothing is withheld until publish
  allowed: [stage]
  forbidden: [withholding acceptance at stage time]
observed:
  state: Idea, Problem and Qualification revisions have no ref, so 'current' means 'latest object'. Writing a staged revision into the object store made it current at stage time. The reducer now holds those revisions back until publish; the representation gap remains.
  action_space: n/a
  messages: n/a
  minimized_trace: chapter 9 stage of B:revoke
classification: missing_representation
impact: Without the fix, staging a revocation withheld acceptance before any review or publication.
proposed_change: >-
  Give these objects a current-revision ref (like head) so current is always a ref and never 'latest object' (extends P1 to Idea, Problem, Qualification and Contract).
what_stays_true: K1/K8 immutability; refs change only by publish.
verification_after_change: new evidence: chapter 9 passes with the hold-back
```

```yaml
id: FND-024
motivation: L11 / F29 (a stranded scope), extends FND-014
hypothesis: >-
  A scope that has spent its last step of fuel must still be able to end honestly, and a parent must be able to close a stuck child.
experiment:
  baseline: spec 0.6 (three files in docs/updated-improved-specs); implementation v06/ (uncommitted)
  method: generated (chapter 10 world)
  tool_and_bounds: guards K7-fuel and K7-close-settled; chapter 10 N:IMP2
  fixture: an impossible task burns every step
expected:
  state: the scope returns unresolved with its evidence and the parent can close it
  allowed: [return unresolved]
  forbidden: [a scope alive forever with zero fuel]
observed:
  state: N:IMP2 cannot return (a return costs a step) and the parent cannot force-close it (no action closes a child); it stays open and blocks its parent's close.
  action_space: K7-fuel disables return
  messages: none
  minimized_trace: chapter 10 final frames
classification: spec_overconstrained
impact: A scope can strand itself; the run can then only halt blocked.
proposed_change: >-
  Reserve one closing step at allocation, or let the parent return the child's assignment as 'cancelled' (a supervisor request that settles and closes). The first keeps the five actions.
what_stays_true: K7 conservation and honest terminal reason.
verification_after_change: not run
```
