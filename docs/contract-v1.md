# Transition contract v1

Version `v1`, frozen by the FV01 revision on 2026-12-07 after the G0 review (`evidence/gates/G0-review.md`, verdict REVISE). It supersedes `v0` (commit `34cd41e`); the changelog below lists every change. `CONTRACT_VERSION` in `contract/state.ts` is `"v1"`. Sources: `docs/parent-spec-v0.2.md` and `docs/fv-subspec.md` §§4–7. Where they disagree, the sub-spec's experiment choice wins (A1), and §13 records the mapping back to parent terms.

This document is reference. The TypeScript in `contract/` is authoritative for shapes. This document is authoritative for preconditions, effects and rejections, which FV02 implements and FV03 models independently. A change to either needs a new contract version and a row in `evidence/defects.md` or `evidence/coordination-log.md`.

## Changelog

### v1 (2026-12-07, G0 revision)

Blocking fixes, each logged as a defect before it was fixed:

| Defect | Change | Where |
|---|---|---|
| D007 | Halt is terminal and honest. New I11.T2 (after halt: never accepted, fuel 0, `halt` unchanged), I11.6 (`halt` is set exactly by the halting log entry; nothing is accepted after it), I11.7 (the reason holds, `haltReasonHolds`). The `halt` reasons in §8.2 are now exact predicates. Guards `halt-terminal`, `honest-halt` | §7, §8.2 `halt`, §11; `contract/invariants.ts` |
| D008 | `ScenarioRun` has no self-reported `outcome`. G01 reads the outcome off `final` (`reached`); an infeasible world must never accept its root DAG and must stop with a reason that holds | §11.1; `contract/scenario.ts` |
| D009 | Premises: a node depends on the Idea it realizes (validity only), a DAG on its target Spec (validity and currency). Both go in `basis.deps` (I06.4) and are checked (I06.1, I06.T1). Invalidation cascades to every recorded standing, Ideas included (I07.5), and a new record may not depend on an invalid subject (common precondition 9). An Idea revision supersedes nothing | §4, §5, §8.1; A26 |
| D010 | `falsify` needs an experiment that tests the subject or a finding on it, and required-slot accepts as authority (I07.2). `qualify` and `revoke` cite evidence or judgments, none by the key itself (I05.4, I05.5). A15 restated. Guards `falsify-authority`, `trust-evidence` | §6, §8.2; A15 |
| D011 | Authorship is stamped from the event actor: a payload `authoredBy` or `grantedBy` that differs is `malformed_payload` (I05.T1). "Unless root" means the actor is root. Guard `author-stamp` | §8.1, §8.2 |

Non-blocking changes from the review: violating examples for every conjunct the review's weakening script showed untested, plus `scripts/weaken.mjs` (`npm run weaken`), which must turn the suite red for every weakening; `Step`, `StepResult`, `MakeStep` moved to `contract/step.ts`; frontier rules (§8.4); per-kind precondition order (§8.1); effect emission and draining (§10); A13 relabelled as a weakening, currency and supersession scoped so old-revision acceptances really survive a replan (D012, a v0 contradiction found while checking this), and G03.4 added; I06 added to the `invalidation` guard and the I05 mutant mapped to `integration-base` and `required-verifier`; R9 discloses `allowedEffects`; rankings are not replayable (§2). Deferred items are in §18.

## 1. Files

| File | Holds |
|---|---|
| `contract/ids.ts` | Prefixed ID types (`p:`, `i:`, `dag:`, `ag:` and so on), `Ref`, `ContentToken`, `WriteKey`, `SubjectKey` |
| `contract/records.ts` | The four primitives, the five artifacts, supporting records, `Standing`, `AcceptanceBasis` |
| `contract/state.ts` | `State`, `Budget`, `Fuel`, `AuthorityPolicy`, `LogEntry`, `HaltReason`, `ProtectedState` |
| `contract/events.ts` | `Event` (28 kinds), `ADAPTER_COMMANDS`, `EVENT_FAMILIES`, `AUTHORS`, `AGENT_ROLES`, `FUEL_COST` |
| `contract/effects.ts` | `Effect` intents |
| `contract/rejection.ts` | `FailureClass`, `RejectionReason`, `Rejection` (reason → class fixed by type) |
| `contract/candidate.ts` | `Candidate`, `RecordedScores`, `Scope`, `ResultsView`, `NodeStatus`, `CoverageTag` |
| `contract/invariants.ts` | Clause catalogue `CLAUSES`, `invariantViolations(s)`, `transitionViolations(prev, next)`, `subjectKey`, `canonical`, `protectedState`, `structuralDeps`, `premises`, `haltReasonHolds`, `rootDagAccepted` |
| `contract/scenario.ts` | `reached`, `g01`, `g02`, `g03` over `ScenarioRun` |
| `contract/guards.ts` | `GuardId`, `GUARD_INVARIANTS`, `SUBSTITUTIONS`, `REQUIRED_MUTANTS` |
| `contract/step.ts` | `Step`, `StepResult`, `MakeStep`: the reducer's type, so `sim/` can type the injected reducer without importing `core/` |
| `core/step.ts` | Stub: `makeStep`, `step`, `deriveFrontier`, `isLegal`, `select`, `projectResults` |

## 2. Signatures

```ts
type StepResult = { state: State; effects: readonly Effect[]; rejection?: Rejection }   // contract/step.ts
type Step = (s: State, e: Event) => StepResult
const makeStep: (disabled: ReadonlySet<GuardId>) => Step                              // type MakeStep
const step = makeStep(new Set())
function deriveFrontier(s: State): Candidate[]
function isLegal(s: State, c: Candidate): boolean
function select(s: State, scores: RecordedScores): Candidate | undefined
function projectResults(s: State, scope: Scope): ResultsView
function invariantViolations(s: State): Violation[]          // contract/invariants.ts
function transitionViolations(prev: State, next: State): Violation[]
function haltReasonHolds(s: State, reason?: HaltReason): boolean
function reached(final: State, o: TerminalOutcome): boolean     // contract/scenario.ts
```

No signature takes prose. Every free-text field is a `ContentToken` (`tok:…`). No precondition, guard, frontier rule or projection reads a token's text. A few plain `string` fields are identifiers compared by exact equality only, never parsed: `QualificationKey.assessor` and `scopeTag`, `Snapshot.fingerprint`, `WriteKey`, `Assessor.id` (external), `EvidenceRequirement.id` and the verifier actor `id`. Decisions key only on enums, IDs, `Ref`s and integers. Semantic choices (diagnoses, verdicts, rankings, plans, findings) arrive only as recorded event payloads. `select` ranks by `RecordedScores` from the mock Neon, then review-deadline priority, then `unblocks`, then candidate ID as a stable tie-break. No event kind carries `RecordedScores`: the log records only the event the selection leads to (for example the `requestSpawn`), so `select` itself cannot be replayed from the log. Replay determinism (I08.D1) is about `step`, not `select`.

## 3. State root

`State` is one immutable JSON value. All maps are keyed by stable ID.

| Field | Meaning |
|---|---|
| `contract`, `seeded`, `clock` | Contract version `"v1"`, seed done, virtual time (non-decreasing) |
| `fuel` | `{initial, remaining}` step fuel |
| `budget` | `{initial, free, reserve, spent}` integer compute units |
| `slots` | `{capacity, holders}` worker slots; holders are the running actors |
| `policy` | Seeded authority table, `maxRetries`, `maxDepth`, `reviewReserveMin` |
| `problems`, `ideas` | Version arrays: element i is version i + 1 |
| `artifacts.{spec,dag,workspace,results,trust,other}` | Version arrays per artifact kind |
| `judgments` | Immutable judgments by ID |
| `standing` | Authority tier and validity per subject version, keyed by `subjectKey` |
| `sheets` | Per Results Sheet: append-only `attempts` and `judgments` |
| `snapshots`, `integrations` | Mock workspace snapshots and the integrations that advanced a head |
| `qualifications`, `revocations` | Trust Log records |
| `agents`, `mailboxes`, `reservations`, `attempts` | Actor tree, messages, escrow, attempt history |
| `reviewQueue` | Review items, created when a checkpoint is planned |
| `log` | Every processed event with its disposition, fuel charged and effects |
| `pendingEffects` | Effect tokens a log-fold restart resumes |
| `halt` | Halt reason, once halted |

The current version of an entity is the last element of its version array. Acceptance is never a pointer. It lives in `standing`. A workspace's accepted content is the `head` of its latest `Workspace` version. Provisional snapshots live in `snapshots` and become a head only through `integrate`.

**Protected state** is `State` minus `log`, `fuel` and `halt` (`protectedState`). A rejected or duplicate event leaves it unchanged, `clock` included.

## 4. Authority tiers and standing

A subject is a pinned Problem, Idea or artifact version, a node of one DAG revision (`{dag: Ref, node}`), or a judgment. `subjectKey` renders it as `problem:p:x@1`, `artifact:dag:x@2`, `node:dag:x@2/n:a` or `judgment:j:x`.

`Standing = {subject, tier, basis?, invalid?}` with three tiers:

| Tier | Reached by | Permits |
|---|---|---|
| `proposed` | Any accepted proposal event | Being referenced by later proposals |
| `authorized` | A proposal whose `policy.rules` entry grants `authorized` for that role and command, or a seed artifact | Reversible experimentation: dispatch work that reads it, write provisional snapshots |
| `accepted` | `commit` or `integrate` only, with a basis | Dependents may rely on it; a workspace head may advance |

No policy rule grants `accepted`. A provisional child return never implies parent acceptance. `invalid = {kind, cause, event}` marks a version `rejected`, `stale` or `falsified`. An invalidation is permanent for that version. Re-verification creates a new version or a new contract version and commits it afresh. Identical content does not restore authority.

`AcceptanceBasis` pins, at commit time: the contract version, one judgment per required slot, the validity dependencies (`deps`, as subject keys: acceptance dependencies and premises, §5), the qualifications used, and for nodes the integration, epoch and base snapshot.

## 5. Version and staleness semantics

- A new version appends to its array with `v = latest + 1` and `previous` pointing at `v − 1`. Anything else is rejected `stale_version`.
- Topology uses stable IDs (`Idea.subproblems`, `DagNode.results`, `DagContent.workspace`). Reads and verification use pinned `Ref`s (`Idea.problem`, `DagNode.contract`, `Reservation.contract`, `Judgment.contract`).
- A subject's validity dependencies come in two classes (`structuralDeps` and `premises` in `contract/invariants.ts`). Both must appear in `basis.deps` at commit (I06.4). Incidental reads are not dependencies.
  - **Acceptance dependencies** must be valid and accepted: an artifact's `dependsOn`; an Idea's `problem`, `deps` and `reuses`; a node's prerequisites in the same revision and, when it delegates, its child DAG's aggregate (I12.2).
  - **Premises** must not be invalid, transitively through their own dependencies, but need no acceptance: a node's `idea`, and a DAG's `targetSpec`. A Spec premise must also be current: a new Spec version supersedes the DAGs that target it (parent §7.2 "re-evaluate against the new version"). An Idea premise need not be current: an Idea revision (iterate, decompose) refines the hypothesis, and the plan keeps the version it pinned until that version is invalidated.
- **Currency.** While a subject is itself current, its dependencies must be current too, except an Idea premise (I06.1). A subject that is no longer current, such as every node of a replanned DAG revision, keeps its acceptance as history even though its dependencies were superseded with it.
- **Supersession** (a new version of X) marks stale exactly the valid accepted *current* subjects whose `basis.deps` contain the old version of X as an acceptance dependency or a Spec premise (`cause: superseded`). An Idea revision supersedes nothing that realizes the old version, and a node is never marked stale for the supersession of a node in its own DAG revision (both I07.1). A new contract version marks stale exactly the subjects whose `basis.contract` is the old version (`cause: contract_superseded`). Staleness cascades through `basis.deps`.
- **Invalidation** (falsify, required reject, revocation) marks the subject, then cascades stale (`cause: dependency`) to every subject with a standing whose validity dependencies include an invalid subject: through `basis.deps` for an accepted subject, through its structural dependencies and premises for one without a basis (an Idea whose `deps` include a falsified assumption goes stale). Revocation cascades through `basis.qualifications` (`cause: revocation`). Nothing outside a subject's dependencies becomes stale (I07.1), and nothing inside them stays valid (I07.5). This is the S05 rule: old work goes stale selectively.
- Replanning creates a DAG revision. Nodes of the new revision start `proposed`. Acceptances on the old revision stay valid as history, but nothing current may depend on them (I06.1). v1 does not carry node acceptance across revisions and has no revalidation event (A13, a disclosed weakening). G03.4 checks that old-revision acceptances survive a replan.

## 6. Verifier-slot aggregation

A Results Sheet contract (`ResultsArtifact` version) has `slots: VerifierSlot[]`. Each slot is `required` or optional and lists the exact `QualificationKey`s that may fill it. More than one key means the contract explicitly permits alternatives.

A judgment is **applicable** to a slot when its `assessorKey` exactly equals a key the slot lists, its `qualification` exists with that same key, and that qualification is not revoked. A judgment by the subject's own author (artifact author, or the agent of the integrated attempt) never counts (`no-self-acceptance`).

For a subject under the sheet's current contract version, each required slot's verdict is computed over all applicable judgments for (subject, contract version, slot):

1. Any applicable `reject` gives `reject`.
2. Otherwise any applicable `uncertain` gives `uncertain`.
3. Otherwise any applicable `accept` gives `accept`.
4. Otherwise the slot is `missing`, or `unqualified` when only inapplicable judgments exist.

The subject aggregate is `accept` when the contract has at least one required slot and every required slot is `accept`. It is `reject` when any required slot is `reject`. Otherwise it is `unresolved`. An empty contract never accepts. Optional slots never change the aggregate. `confidence` is never read. A veto stands for that contract version. Clearing it needs a strengthened contract version or a revocation of the vetoing qualification, and a revocation must cite evidence or judgments, none by the revoked key (I05.5, A15).

A DAG aggregate sheet is its own contract. Accepting a DAG needs a judgment on the DAG subject whose evidence includes at least one ref that is not a node attempt output (I13.4). Node pass counts never accept a DAG.

## 7. Budget, reserve, deadline, fuel and epoch

- **Conservation.** `free + reserve + Σ held(open reservations) + Σ charged(all reservations) = initial`, and `spent = Σ charged` (I09.2, I09.3).
- **Ancestor escrow.** A root reservation draws `envelope` from `free`. A child reservation is carved from its parent's `held` (`source: "parent"`), so nesting never multiplies budget. A review reservation draws from `reserve` when the reserve covers its envelope, otherwise from its parent's `held`.
- **Review reserve.** Only `purpose: "review"` reservations draw from `reserve` (I09.5). The seed sets the initial reserve.
- **Settle.** Charges `attempt.actual` exactly once, refunds `held − actual` to the source (parent `held`, `free` or `reserve`), sets `held = 0` and `state = "settled"`. A second settle is rejected `reservation_settled`. All child reservations must settle first.
- **Overrun.** A return reporting `actual > held` is rejected `overrun` (protocol class). The shell then sends `fail`, which charges the full `held`. A real external overrun is an out-of-model risk.
- **Deadline.** Absolute virtual time, inherited: a child deadline is at most its parent's (I09.4). Time is never subtracted, so parallel children cannot double-count it. `tick` past a deadline cancels the actor.
- **Fuel.** Every processed event, accepted, rejected or duplicate, charges `FUEL_COST[kind]` (at least 1) while the run is not halted. When `remaining < cost` the event is rejected `fuel_exhausted` and charges all remaining fuel. Whenever a step leaves `remaining = 0`, the same step sets `halt = "fuel_exhausted"` and emits `halted` (I11.4), except an accepted `halt` that spends the last fuel: its own reason wins. After halt, events are recorded with fuel 0, are never accepted, and change nothing protected (I11.6, I11.T2). Changed inputs never refill fuel.
- **Retry bound.** `requestSpawn` for a work reservation is rejected `retry_limit` when work attempts plus open work reservations for (node, contract version) reach `policy.maxRetries`. A new contract version is a new bound, but fuel still bounds the total.
- **Depth.** `requestSpawn` is rejected `depth_limit` when the child would exceed `policy.maxDepth`.
- **Epoch.** Each actor has an integer `epoch`, carried in every agent event envelope. `proposeSteering` with `changes` increments the target's epoch. Agent events with an older epoch are rejected `stale_epoch`, except `submitReturn`, which is accepted as an attempt with `disposition: "observation"`: recorded evidence, never integrated or accepted (I06.T1). The parent then starts a fresh child for the new contract.
- **Worker slots.** `dispatch` moves an actor to `running` and takes a slot. `yield`, `submitReturn`, `fail` and cancellation release it. Waiting actors hold no slot but keep their reservation and their children's escrow (I12.1).

## 8. Events

Every event is `{id, at, kind, actor, payload}`. `actor` is `agent {agent, epoch}`, `controller`, `root` (human or root policy fixture), `verifier {id, key}` (external test runner) or `clock`.

### 8.1 Common preconditions

The reducer checks these, in order, before any kind-specific rule. The first failure decides the rejection.

1. `id` already in the log, under any disposition: record as `duplicate` and change nothing protected. It charges `min(FUEL_COST[kind], remaining)`, or 0 when halted. Event IDs are idempotency keys: a retry of a rejected event needs a new ID.
2. Halted: record with fuel 0, reject `halted`.
3. `fuel.remaining < FUEL_COST[kind]`: reject `fuel_exhausted`, charge all remaining fuel, set `halt`.
4. `seed` after seeding: `already_seeded`. Any other kind before seeding: `not_seeded`.
5. `at < clock`: `malformed_payload`. Payload fails its schema: `malformed_payload`. A record in the payload whose `authoredBy` (or a qualification's `grantedBy`) differs from the actor's stamp: `malformed_payload`. The stamp is `seed` for `seed`, `root` for a root actor, `controller` for the controller, and `{agent, role}` with the sender's current role for an agent (I05.T1). The reducer stores payload records verbatim, so a stored author is always the actor's. Versions the reducer mints itself (the Trust Log version on `qualify` and `revoke`, the Workspace version on `integrate`) carry the same stamp.
6. `actor.kind` not in `AUTHORS[kind]`: `wrong_actor_kind`.
7. Agent actor: unknown agent `unknown_ref`; status not `queued`, `running` or `waiting` gives `agent_not_active`; role not in `AGENT_ROLES[kind]` gives `role_not_permitted`; older `actor.epoch` gives `stale_epoch` (except `submitReturn`, see §7).
8. Any `Ref` or ID in the payload that must exist does not: `unknown_ref`.
9. A record the event would append (Problem, Idea or artifact version) whose structural dependencies or premises (§5) include a subject that is invalid, transitively: `stale_dependency`. A new subject is therefore never born depending on an invalid one, and I07.5 holds from its first standing.

**Order within a kind.** After the common checks, the kind-specific preconditions in §8.2 run left to right in the order the Preconditions column lists them, and the first failure decides the rejection. Where one check names two reasons (`a` / `b`), they apply in the order the condition names its parts. The FV03 oracle compares the rejection reason, not only its class.

An accepted event sets `clock = at`, appends to `log`, and emits effects.

**Minted IDs.** IDs the reducer creates are derived, so FV02 and the oracle agree on them. A review item for checkpoint `cp` of DAG revision `d@v` is `rq:d@v/cp`. A message created by event `ev:x` is `m:ev:x/n`, with n counting from 0 in creation order (`proposeSteering` carries its own message ID). An effect is `fx:ev:x/n`. Every other new ID (agents, reservations, attempts, snapshots, judgments, integrations) arrives in the payload and must be unused.

**Message delivery.** `dispatch` marks every undelivered non-`steer` message in the actor's mailbox `delivered`: the turn receives its inbox. A `steer` message is delivered only by the target's `ackSteering`, at a cooperative boundary.

### 8.2 Event table

Columns: who may send it, payload, kind-specific preconditions (each with its rejection reason), and the state change and effects on acceptance. The six parent adapter commands are marked ⓐ. They are agent-authored and never grant more than the policy tier.

| Kind | By | Payload | Preconditions → rejection | On acceptance |
|---|---|---|---|---|
| `seed` | root | Problem, Idea, Spec, DAG, Workspace, root snapshot, sheets, Trust Log, qualifications, policy, budget `{initial, reserve}`, fuel, slots, root agent, root envelope | All records `v = 1`, consistent IDs, root agent `queued` → `malformed_payload`; reserve + envelope ≤ initial → `budget_exceeded` | Install records; Problem and Idea `proposed`, seed artifacts `authorized`; root reservation from `free`; one review item per checkpoint (`planned`) |
| `proposeProblem` | orchestrator, root | `problem` | Cause resolves; `v` rule → `stale_version`; a revision keeps criteria unless the actor is root → `weakens_criteria` | Append version; tier per policy |
| `proposeIdea` | orchestrator, root | `idea`, evidence, reason | Problem resolves; subproblems are Problems induced by this Idea → `malformed_payload`; every `reuses` ref is valid accepted and current → `stale_dependency`; `v` rule | Append version (iterate when `v > 1`, extract/reuse when `reuses` non-empty); tier per policy |
| `selectIdea` | orchestrator, root | spec ID, next Spec version | `next.v = latest + 1`; each selected Idea addresses its key's Problem → `malformed_payload` | Append Spec version (`proposed`); supersession cascade from §5 |
| `decompose` | orchestrator | Idea ref, diagnosis, evidence, induced Problems, next Idea version | Idea is current → `stale_version`; induced Problems are new, `cause.induced.by` = next Idea; next Idea lists them → `malformed_payload` | Append Problems and Idea version; parent Problem stays unresolved. A child DAG is attached later by `proposePlan` |
| `refine` | orchestrator, executor, root | target ref, next version, evidence, reason | Target is current → `stale_version`; same ID and kind, `v + 1`; Results or Problem revision keeps criteria and required slots unless the actor is root → `weakens_criteria`; executors refine only `other` artifacts they authored, nobody but root refines Trust Logs → `role_not_permitted` | Append version (`proposed`); supersession cascade; actors whose assignment contract was superseded get `cancelRequested` and `cancelActor` |
| `proposePlan` ⓐ | orchestrator | DAG version, new sheets, workspace (new logical DAG only), evidence, reason | DAG is the sender's assigned DAG or one a node of it delegates, or a new logical DAG → `role_not_permitted`; `v` rule; nodes unique, prerequisites local and acyclic → `prerequisite_cycle`; no delegation cycle → `delegation_cycle`; workspace and aggregate sheet unique to this DAG, node sheets unique → `malformed_payload`; Σ node compute ≤ DAG budget and DAG deadline ≤ sender deadline → `budget_exceeded` / `deadline_exceeds_parent` |  Append versions; tier per policy; one review item per checkpoint of the new revision (`rq:d@v/cp`); dependents of the old revision go stale (`superseded`); active actors on the old revision get `cancelRequested` and `cancelActor` unless their node is canonically identical, in which case `assignment.dag` is re-pinned |
| `requestSpawn` ⓐ | orchestrator | child ID, role, assignment, review target, reservation ID, purpose, envelope, deadline, inputs, base snapshot | Child and reservation IDs new → `malformed_payload`; assignment node is in the sender's scope → `role_not_permitted`; `assignment.contract = node.contract` → `stale_contract`; reviewer needs `reviews`, and the reviewed actor is not the sender or its ancestor → `reviewer_write`; envelope ≤ sender `held` (or reserve, for review) → `budget_exceeded` / `reserve_protected`; deadline ≤ sender deadline → `deadline_exceeds_parent`; depth → `depth_limit`; retries → `retry_limit`; ready inputs or a permitted draft: the node's prerequisites are valid, accepted and current, or the node's DAG revision is at least `authorized` → `stale_dependency`; the node contract has a required slot → `empty_contract` | New actor `queued`, parent = sender; reservation carved per §7; parent's `children` updated |
| `dispatch` | controller | agent | Actor `queued` or `waiting` → `invalid_lifecycle`; slot free → `no_worker_slot`; reservation open and deadline ≥ `at` → `deadline_passed` | `running`, takes a slot; non-`steer` messages marked delivered; effect `dispatchTurn` |
| `yield` | orchestrator, executor | awaiting | Sender `running`; has an active child or an undelivered message → `invalid_lifecycle` | `waiting`, slot released |
| `checkpoint` ⓐ | orchestrator, executor | DAG ref, checkpoint ID, snapshot, artifacts, evidence | DAG is the sender's current assigned revision → `stale_version`; checkpoint covers the sender's node → `malformed_payload`; snapshot workspace is the DAG's and its parent is the reservation base → `snapshot_lineage` | Snapshot and artifacts recorded (`proposed`, author = sender); review item `collecting` with evidence; message to parent; effects `wake` (parent) and `requestReview` |
| `reportDivergence` ⓐ | any role | finding | Sender has a parent → `invalid_lifecycle` (a root actor uses `raiseQuestion`) | Message to parent; effect `wake`. The finding is a claim and changes no standing |
| `proposeSteering` ⓐ | orchestrator | target, message ID, directive, evidence, changes | Target is the sender's child → `not_parent`; target active → `agent_not_active`; a changed contract is a newer version of the same sheet → `stale_contract` | Message to target's mailbox; with `changes`, target epoch + 1; effect `deliver` |
| `ackSteering` | any role | message | Message is an undelivered `steer` in the sender's mailbox → `invalid_lifecycle` | Message `delivered = true` |
| `submitReturn` ⓐ | any role | reservation, attempt ID, outcome, outputs, observations, candidate snapshot, artifacts, actual, judgments | Reservation is the sender's and open → `reservation_settled`; no earlier attempt → `duplicate_return`; `actual ≤ held` → `overrun`; reviewer sends no snapshot or artifacts → `reviewer_write`; only reviewers send judgments, each on its `reviews.target`, assessor = sender, under the assignment contract, never on its own work → `role_not_permitted` / `self_judgment`; snapshot parent = reservation base → `snapshot_lineage` | Attempt recorded (`observation` if the epoch is old); artifacts, snapshot and judgments recorded; attempt and judgments appended to sheet ledgers; actor `returned` (`cancelled` when `cancelRequested` and the outcome is `cancelled`), slot released; message to parent; effect `wake` |
| `recordJudgment` | verifier, root | judgment | See the note below this table | Judgment recorded and appended to its sheet ledger. Inapplicable judgments are recorded too; aggregation ignores them |
| `commit` | controller | subject, sheet | Subject not invalid → `invalid_lifecycle`; sheet scope matches subject → `malformed_payload`; contract is the sheet's current version; no required slot → `empty_contract`; every dependency valid, accepted and current → `stale_dependency`; delegating node needs its child DAG aggregate accepted → `stale_dependency`; aggregate `unresolved` → `missing_required_slot` / `required_uncertain` / `required_unqualified` | Aggregate `accept`: standing `accepted` with basis. Aggregate `reject`: standing invalid `rejected` (`required_reject`) and stale cascade. Nodes whose target writes a workspace accept only through `integrate` |
| `integrate` | controller | integration ID, workspace, node, attempt, sheet | Attempt `work`, `completed`, for this node → `invalid_lifecycle`; node in the current revision → `stale_version`; attempt epoch = actor epoch → `stale_epoch`; candidate parent = current head → `stale_base`; write-set ⊆ `allowedWrites` → `write_outside_target`; workspace is the DAG's → `malformed_payload`; aggregate on the node is `accept` (as in `commit`) | Atomically: node `accepted` with basis (integration, epoch, base); new Workspace version with `head = candidate`; integration record |
| `falsify` | controller, root | subject, experiment, finding, authority judgment IDs | Subject not already falsified → `invalid_lifecycle`; experiment valid accepted and ≠ subject → `stale_dependency`; the experiment is a node whose `target.tests` is the subject, or some authority judgment has a finding whose target is the subject → `unqualified_authority`; authority non-empty and each an applicable `accept` on a required slot, on the experiment → `unqualified_authority` | Subject invalid `falsified`; stale cascade (§5); experiment stays accepted; actors reading the subject get `cancelRequested` and `cancelActor` |
| `qualify` | root, controller | qualification | ID new → `malformed_payload`; evidence or supporting judgments non-empty → `unqualified_authority`; none has the qualified key → `self_judgment` | Record; Trust Log version appended |
| `revoke` | root, controller | revocation | Qualification exists and is unrevoked → `invalid_lifecycle`; evidence or supporting judgments non-empty → `unqualified_authority`; none has the revoked key → `self_judgment` | Record; Trust Log version; every subject using it goes stale (`revocation`) with cascade; no automatic reinstatement |
| `settle` | controller | reservation | Open → `reservation_settled`; actor `returned` or `cancelled` → `invalid_lifecycle`; child reservations settled → `invalid_lifecycle` | Charge, refund, close per §7; actor `returned` → `closed` |
| `cancel` | parent orchestrator, root, controller | agent, reason | Target active → `agent_not_active`; an agent sender is the target's parent → `not_parent` | `queued`: `cancelled`. `running`/`waiting`: `cancelRequested` on it and its active descendants; effect `cancelActor` |
| `fail` | controller | reservation, failure | Reservation open, no attempt yet → `duplicate_return` | Attempt `failed` with `actual = held`; actor `returned` (or `cancelled` if it was cancelled), slot released |
| `tick` | clock | `to` | `to > clock` → `malformed_payload` | `clock = to`; actors past their deadline get `cancelRequested` and `cancelActor`; due review items become `ready` with effect `requestReview` |
| `raiseQuestion` | orchestrator | review item, question | Item exists; question ID new; target resolves | Question appended; item `blocked` |
| `submitFeedback` | root | review item, answers | Each question is open in the item; each judgment is by root with a human key | Judgments recorded; questions `answered`; item `decided` when none remain open |
| `halt` | controller, root | reason | Reason is not `fuel_exhausted` (only fuel sets it) → `malformed_payload`; the reason holds mechanically → `invalid_lifecycle`. The root DAG is the DAG the seed installed, at its latest version. `budget_exhausted`: the reserve is 0 and no active orchestrator holds escrow (every new reservation is carved from an active orchestrator's `held` or from the reserve). `deadline`: `clock` ≥ the root DAG's `budget.deadline`. `root_accepted`: the root DAG is valid and accepted. `no_legal_action`: no active actor, no pending effect other than `halted`, and no legal candidate (§8.4). `blocked_on_human`: no active actor, an open question in some review item, and every legal candidate is `ask_human`. `cancelled`: the actor is root | `halt` set; effect `halted` |

Note on `recordJudgment`: the judgment's assessor must be the sending verifier (or root, for human judgments), its subject must exist, and the contract scope must match the subject. A mismatch is `self_judgment` when the assessor claims another identity and `malformed_payload` otherwise. Qualification is not a precondition: unqualified judgments are kept as evidence and ignored by aggregation.

Everything in the `halt` row except "no legal candidate" is the executable predicate `haltReasonHolds` (I11.7). The frontier part needs `deriveFrontier`; FV03's oracle models §8.4 and checks it at every halt.

### 8.3 Families

`EVENT_FAMILIES` maps each sub-spec §5 family to kinds. A test checks that every kind belongs to a family.

| Sub-spec §5 family | Kinds |
|---|---|
| Seed / propose idea / select candidate | `seed`, `proposeProblem`, `proposeIdea`, `selectIdea` |
| Decompose | `decompose` |
| Refine | `refine` |
| Iterate / replan | `proposeIdea` (v > 1), `proposePlan` |
| Reserve / dispatch / checkpoint | `requestSpawn`, `dispatch`, `yield`, `checkpoint` |
| Steer / divergence / delegate | `proposeSteering`, `ackSteering`, `reportDivergence`, `requestSpawn` |
| Return / integrate | `submitReturn`, `integrate` |
| Verify / aggregate | `recordJudgment`, `commit` |
| Falsify / invalidate | `falsify` |
| Qualify / revoke | `qualify`, `revoke` |
| Extract / reuse | `proposeIdea` (with `reuses`), `commit` |
| Settle / cancel / fail / expire | `settle`, `cancel`, `fail`, `tick` |
| Review / feedback | `raiseQuestion`, `submitFeedback`, `checkpoint` |
| Terminal | `halt` |

### 8.4 Frontier rules

`deriveFrontier(s)` returns one candidate per row and target below, with ID `cand:<op>:<subjectKey>` and `motivating` the target's Problem. It reads only typed state. `isLegal(s, c)` holds when the event in the last column passes every precondition in `s` for a payload built from state; a candidate that is not legal is still listed. This table fixes which candidates exist, not their payloads. The FV03 oracle models it independently and compares the set of (op, target) pairs. For the frontier half of `no_legal_action` and `blocked_on_human`, a candidate counts as legal when its row's condition holds (each row's condition implies the state preconditions of its event), so the oracle never has to guess a payload.

| Op | One candidate for each | Target | Leads to |
|---|---|---|---|
| `investigate` | current Problem with no current Idea whose `problem` pins it | problem | `proposeIdea` |
| `decompose` | node of a current DAG revision with a `blocked` work attempt under its current contract, and no child DAG | node | `decompose` |
| `refine` | Results contract version that is current and has a required slot none of whose keys has an unrevoked qualification | artifact | `refine` (root) |
| `plan` | node of a current revision with a `childDag` whose latest child revision is not valid accepted, and no active orchestrator assigned to that node | node | `requestSpawn` (orchestrator) |
| `execute` | node of a current revision, no `childDag`, not valid accepted, prerequisites valid accepted and current, contract with a required slot, no open work reservation, work attempts below `maxRetries` | node | `requestSpawn` (executor) |
| `verify` | (node, required `deterministic` slot) with a completed `work` attempt under the current contract and no judgment on that slot yet | node | `recordJudgment` via `runVerifier` |
| `review` | (node, required `semantic` slot) with a completed `work` attempt under the current contract, no applicable judgment on that slot, and no active reviewer of that node | node | `requestSpawn` (reviewer) |
| `integrate` | node or artifact whose aggregate is `accept` under its sheet's current contract and that is not yet valid accepted | node or artifact | `integrate` (workspace target) or `commit` |
| `replan` | current DAG revision with a node whose standing is invalid, or whose work attempts reached `maxRetries` without acceptance | artifact (DAG) | `proposePlan` |
| `extract` | valid accepted current `other` artifact that no Idea `reuses` | artifact | `proposeIdea` with `reuses` |
| `qualify` | key listed by a required slot of a current contract that has no qualification | artifact (sheet) | `qualify` (root) |
| `ask_human` | open question in a review item | problem the question targets | `submitFeedback` |

## 9. Failure classes

`Rejection = {event, reason, class}`. `ReasonClassMap` in `contract/rejection.ts` fixes each reason's class at the type level.

| Class | Meaning | Reasons |
|---|---|---|
| `malformed` | Schema-invalid payload or wrong actor kind | `malformed_payload`, `wrong_actor_kind` |
| `unknown_ref` | A referenced ID or version does not exist | `unknown_ref` |
| `unauthorized` | Role, tier or qualification does not permit it | `role_not_permitted`, `not_parent`, `reviewer_write`, `self_judgment`, `unqualified_authority` |
| `stale` | A pin is no longer current | `stale_version`, `stale_epoch`, `stale_contract`, `stale_base`, `stale_dependency`, `revoked_qualification` |
| `precondition` | Lifecycle does not allow it | `already_seeded`, `not_seeded`, `invalid_lifecycle`, `reservation_settled`, `agent_not_active`, `halted` |
| `resource` | Budget, reserve, slot, deadline, retry, depth or fuel | `budget_exceeded`, `reserve_protected`, `no_worker_slot`, `deadline_passed`, `deadline_exceeds_parent`, `retry_limit`, `depth_limit`, `fuel_exhausted` |
| `integrity` | Would weaken, cycle, rewrite or exceed the target | `weakens_criteria`, `prerequisite_cycle`, `delegation_cycle`, `history_rewrite`, `write_outside_target`, `empty_contract` |
| `protocol` | An adapter broke the protocol | `duplicate_return`, `overrun`, `snapshot_lineage` |
| `unresolved` | Aggregation is not `accept` | `missing_required_slot`, `required_uncertain`, `required_unqualified` |

## 10. Effects

The reducer emits effects and never performs them. Each has `id` (from the causing event ID and index), `cause` and `kind`: `dispatchTurn`, `deliver`, `wake`, `cancelActor` (best effort; stale output never commits), `runVerifier`, `requestReview`, `halted`. Unperformed effects stay in `pendingEffects` so a log-fold restart can resume them.

**Emission.** `dispatch` emits `dispatchTurn`. `proposeSteering` emits `deliver`. `checkpoint`, `reportDivergence` and `submitReturn` emit `wake` for the parent. `cancel`, `tick` past a deadline, and the cancellations of `refine`, `proposePlan` and `falsify` emit `cancelActor`. `checkpoint` and a `tick` that makes an item due emit `requestReview`. An accepted `work` `submitReturn` with outcome `completed` emits one `runVerifier` per required `deterministic` slot of its contract. `halt`, and the step that exhausts fuel, emit `halted`.

**Draining.** An effect leaves `pendingEffects` when a later accepted event answers it: `dispatchTurn(agent)` by that agent's `yield` or `submitReturn` or a `fail` of its reservation; `deliver(agent, m)` by `ackSteering` of `m`; `wake(agent)` by a `dispatch` of that agent, or when it is no longer active; `cancelActor(agent)` by its `submitReturn` or a `fail` of its reservation; `runVerifier(subject, contract, slot)` by a `recordJudgment` on that triple; `requestReview(item)` by a `raiseQuestion` on the item or the `submitFeedback` that decides it. `halted` never leaves. Rejected and duplicate events neither add nor remove effects.

## 11. Invariant catalogue

Each sub-spec §7 invariant is split into clauses (`CLAUSES` in `contract/invariants.ts`). `invariantViolations(s)` checks every `state` clause. `transitionViolations(prev, next)` checks every `transition` clause for one step, whose event is the last entry of `next.log`. Run both after every accepted or rejected event. `Violation = {invariant, clause, at}`.

| ID | State clauses | Transition clauses | Deferred or assumption |
|---|---|---|---|
| I01 refs and provenance | I01.1–I01.4 | | |
| I02 identity and acyclicity | I02.1–I02.5 | | |
| I03 roles and closure | I03.1–I03.6 | I03.T1 role gating | |
| I04 required verification | I04.1–I04.3 | | |
| I05 no weakening or self-acceptance | I05.1–I05.5 | I05.T1 authorship stamp | |
| I06 freshness at commit | I06.1–I06.4 | I06.T1 commit recheck | |
| I07 exact invalidation | I07.1–I07.5 | | |
| I08 append-only and idempotent | I08.1–I08.3 | I08.T1 append-only, I08.T2 protection, I08.T3 duplicates | I08.D1 replay determinism (FV04 S10, FV05) |
| I09 budget | I09.1–I09.6 | I09.T1 settle once | |
| I10 integration | I10.1–I10.4 | | |
| I11 bounded progress | I11.1–I11.7 | I11.T1 fuel strictly decreases, I11.T2 halt is terminal | I11.A1 termination under driver fairness |
| I12 supervision | I12.1–I12.4 | | |
| I13 evidence fidelity | I13.1–I13.5 | | I13.D1 statuses match log (FV02 projection vs FV03 oracle) |

The clause texts are in `CLAUSES`; this table does not repeat them. v1 has 73 clauses: 61 state, 9 transition, 2 deferred, 1 assumption. `tests/fv01-invariants.test.ts` builds, for every `state` and `transition` clause, a violating state or step that the predicate flags, and checks that every `deferred` or `assumption` clause states its reason. `scripts/weaken.mjs` (`npm run weaken`) weakens one conjunct at a time and requires the suite to go red for each. `tests/fv01-g0-regressions.test.ts` keeps the G0 review's refuting traces.

- **I08.D1** needs a reducer to replay. FV04 (S10) and FV05 check that folding the log from the seed gives the same `canonical(state)`.
- **I13.D1** needs `projectResults`. FV03 and FV05 compare it with the oracle's projection.
- **I11.A1**: fuel strictly decreases on every step before halt (I11.T1), so a run has at most `fuel.initial` steps. Stopping with a reason also needs the driver to stop at `halt` and the environment to deliver pending ticks. That is a driver fairness assumption, checked by FV04 and by the TLC model in FV06, not a property of `State`.

### 11.1 Scenario goals

`contract/scenario.ts` defines the goals over `ScenarioRun = {world, final}`, where `final.log` is the trace. There is no self-reported outcome: `reached(final, o)` reads it off the final state. `accepted` needs the subject valid and accepted; `halted` needs `final.halt` to be the reason and the reason to hold; `blocked` needs the blocking reason to hold and no other halt.

| Goal | Clauses | Rejects |
|---|---|---|
| `g01(run)` | G01.1 a feasible world's final state has reached `designated`, within `maxEvents`, with no invariant violation. G01.2 an infeasible world never accepts its root DAG and stops with a reason that holds: a halt whose reason holds, or `blocked_on_human` or `no_legal_action` holding | Always halt; always accept; a dishonest halt |
| `g02(run)` | G02.1 some accepted `submitReturn` has observations. G02.2 the first one precedes the first accepted `commit` or `qualify` | Always abstain; all drafts accepted before any experiment |
| `g03(runs)` | G03.1 `decompose`, `refine`, `proposePlan` and `qualify` are each accepted somewhere. G03.2 an orchestrator spawns an orchestrator. G03.3 after an accepted DAG revision, an accepted `proposeIdea` reuses artifacts that are still valid and accepted at the end. G03.4 after an accepted `proposePlan` of DAG d at v > 1, some node of d@(v − 1) accepted before the replan is still valid and accepted at the end | Growth disabled; every edit invalidates all history (G03.3 for artifacts, G03.4 for node evidence) |

The always-halt, always-accept and always-abstain baselines are mock or selector mutants in `sim/`. They are not reducer guards.

## 12. Guards and the mutation mechanism

`contract/guards.ts` names 35 safety guards (`GuardId`); v1 added `halt-terminal`, `honest-halt`, `author-stamp`, `trust-evidence` and `falsify-authority`. The reducer writes every safety check as `if (on("guard-id") && violated) return reject(...)` where `on = (g) => !disabled.has(g)`. FV07 builds a mutant with `makeStep(new Set(["stale-commit-recheck"]))`, never by copying the reducer. `step = makeStep(new Set())`.

- `GUARD_INVARIANTS` maps each guard to the invariants it protects. A test checks that every I01–I13 has a guard.
- `REQUIRED_MUTANTS` maps each sub-spec §7 "required counterexample mutant" to the guards FV07 disables.
- `SUBSTITUTIONS` lists the guards whose disabled form takes a named faulty branch instead of skipping a check: `veto` (confidence or a passing test overrides a required reject or uncertain), `falsify-separation` (accepting an experiment accepts its hypothesis), `settle-once` (a second settle charges and refunds again), `aggregate-independent` (aggregate accepts by node pass count), `invalidation` (falsify and revoke leave dependents untouched), `slot-release` (a waiting actor keeps its slot), `child-integration` (a child return auto-accepts the parent node).

## 13. Reconciliations R1–R9

| # | Parent v0.2 | Sub-spec v0.1 | Resolution | Where |
|---|---|---|---|---|
| R1 | `Ref = {id, version}` | `{id, v}` | `Ref = {id, v}`; `v` is the 1-based index into the version array | `contract/ids.ts` |
| R2 | `Idea.problem: Ref`, `subproblems: Ref[]` | strings | `Idea.problem: Ref<ProblemId>` (pin); `subproblems: ProblemId[]` (topology). An induced Problem's cause pins the inducing Idea version (`cause.induced.by`) | `Idea`, `ProblemCause` |
| R3 | `Judgment.criteria[]`, `qualification?: Ref`, `reason` | `contract`, `slot`, `qualification?: string`, `findings[]` | Sub-spec shape plus `reason: ContentToken` and `assessorKey`; `qualification?: QualificationId`; criteria come from the pinned contract | `Judgment` |
| R4 | `Agent.agents`, `lifecycle`, `context`, `session` | `children`, `status`, `epoch`, `assignment.contract` | Sub-spec shape plus `epoch`, `reviews`, `cancelRequested`. `children` is stored and checked against the derived set (I03.2). `context` is `Reservation.inputRefs`; `session` is an adapter concern, out of the core | `Agent` |
| R5 | Adapter commands | §5 families | The six commands are event kinds with their exact names, agent-authored, proposal tier only (`ADAPTER_COMMANDS`) | `contract/events.ts` |
| R6 | Node states pending … stale | Coverage tags accepted … terminal | Node status is a projection (`NodeStatus`); coverage tags are a separate type (`CoverageTag`); FV04 must reach the union | `contract/candidate.ts` |
| R7 | `DAGNode.target` has allowed writes | Snapshot write-set | `Target.allowedWrites: WriteKey[]`; `integrate` rejects `write_outside_target`; I10.3 | `Target`, I10.3 |
| R8 | Verdict "abstain" | `uncertain` | `Verdict = accept | reject | uncertain`; abstain is `uncertain` | `Verdict` |
| R9 | §10 invariants 1–9 | I01–I13 | 1→I01; 2→I05, I06 (plus `Reservation` pins); 3→I02; 4→I04; 5→I05; 6→I06, I07; 7→I09, I11; 8→I10; 9→I03, I12. Parent `AgentRequest.allowedEffects` and §10.2 "allowed effects" are modelled only through role gating (`AUTHORS`, `AGENT_ROLES`) and `Target.allowedWrites`; there is no per-request effect allowlist | §11 |

## 14. Parent test mapping (final)

| Parent test | FV scenario | Invariants and goals | Note |
|---|---|---|---|
| T01 Seed | S01 | I01, I05, G02 | S01 witness in `tests/fixtures/s01-witness.json` |
| T02 Direct resolution | S02 | G01 | |
| T03 Decompose | S03 | I09, G03 | |
| T04 Fidelity | S04 | I04, G03 | |
| T05 Falsification | S05 | I07 | |
| T06 Replan | S06 | I02, I08, G03 | Node acceptance is not carried across revisions and there is no revalidation event (A13, weakening); old-revision acceptances survive as history (G03.4) |
| T07 Extract/reuse | S05 | G03, I01 | |
| T08 Aggregate | S06 | I13 | |
| T09 Trust | S07 | I07, I04 | |
| T10 Review | S01, S09 | I13 | Structural only (A9) |
| T11 Recursion | S03, S04 | G03 | Nested artifact production goes through a child DAG |
| T12 Integrity | S04, PBT | I05, I08 | |
| T13 Limits | S09 | I09, I11 | |
| T14 Concurrency | S08 | I06, I10 | |
| T15 Restart | S10 | I08 | Log-fold restart only (A8) |
| T16 Uniform agents | S03 | I03 | |
| T17 Active steering | S03 | I03, I06 | |
| T18 Nested supervision | S03, S09 | I12 | |
| T19 Review integrity | S04 | I04 | |
| T20 Observable demo | none | none | Excluded: UI and live integration |

## 15. Lifecycle

Rendered with the `pstack:statechart` skill from `evidence/FV01/statechart/Lifecycle.tla`, using the local TLC (`TLA2TOOLS=/opt/tla/tla2tools.jar`). TLC explored 81 distinct states. WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid and NoDeadlock hold (`evidence/FV01/statechart/report.md`). The model has one actor, one reservation and one subject version (A23). The chart hides `recordJudgment`, which only enables `commit`. "Cancel requested" is a running or waiting frame with `cancelRequested` set. A cancelled return leaves the actor `cancelled`, and `settle` then closes the reservation.

```mermaid
---
title: "Contract v1 lifecycle: actor, reservation, subject version"
---
stateDiagram-v2
  direction LR
  state "At the same time" as all {
    state "Actor" as r0 {
      s0: Queued
      s1: Cancelled
      s2: Running (holds slot)
      s3: Cancel requested
      s4: Returned
      s5: Waiting (slot released)
      s6: Closed
      [*] --> s0
      s0 --> s1: cancel
      s0 --> s2: dispatch
      s2 --> s3: cancel or tick past deadline
      s2 --> s4: fail (attempt failed) or submitReturn
      s2 --> s5: yield (waits on child or message)
      s3 --> s1: submitReturn (outcome cancelled)
      s3 --> s4: fail (attempt failed)
      s4 --> s6: settle (charge once, refund rest)
      s5 --> s2: dispatch
      s5 --> s4: fail (attempt failed)
      s5 --> s3: cancel or tick past deadline
    }
    --
    state "Reservation" as r1 {
      s7: Escrow open
      s8: Settled
      [*] --> s7
      s7 --> s8: settle (charge once, refund rest) [when Actor is one of Cancelled, Returned]
    }
    --
    state "Subject" as r2 {
      s9: Proposed
      s10: Authorized (reversible)
      s11: Falsified
      s12: Rejected
      s13: Accepted
      s14: Stale
      [*] --> s9
      s9 --> s10: policy-granted proposal
      s9 --> s11: falsify
      s9 --> s12: required reject
      s10 --> s11: falsify
      s10 --> s12: required reject
      s10 --> s13: commit / integrate [all required applicable accepts]
      s13 --> s11: falsify
      s13 --> s14: revoke, dependency invalid or superseded, contract superseded
    }
  }
```

## 16. Import boundaries

`scripts/import-scan.ts`, run by `tests/fv01-boundaries.test.ts`, enforces:

- **R1.** Files under `sim/` and `tests/oracle*` never import `core/`, type-only included.
- **R2.** Files under `core/`, `sim/` and `tests/oracle*` import `contract/` with `import type` or `export type` only. Under `verbatimModuleSyntax`, `import { type A }` still loads the module, so it counts as a value import.
- **R3.** `contract/` never imports `core/`, `sim/` or `tests/`.

Ordinary tests may import the contract's runtime predicates (A10). The const tables in `contract/events.ts` are `as const`, so `core/` can declare its own copy as `typeof FUEL_COST` through `import type` and the compiler forces identical values.

## 17. Exclusions

- No live models, Jev, GEPA, Git, network, dashboard, persistence service or real sandbox. These are simulated as events and content tokens.
- Human attention has no numeric budget. It is modelled as the review reserve and review-queue entries (A7).
- Restart is a log fold with resumed effect tokens. No claim about crash durability, journaling or exactly-once effects in a real adapter (A8).
- Review usefulness is not verified. Only the structure is: the item exists from planning, links exact evidence and Problems, states open decisions, and the reserve is protected (A9).
- No claim that mocks model real model behaviour. A syntactically valid but mistaken authorized judgment can pass. That residual is quantified in FV04 and FV09, not prevented by types.
- No formal claim about filesystem isolation, provider billing or real overruns. An external overrun is an out-of-model risk.
- Parent T20 (observable live demo) is excluded.

## 18. Known gaps in v1

- Node acceptance is not carried across DAG revisions, and there is no revalidation event (A13). This weakens sub-spec §4 ("compatibility claims require new evidence and a checked revalidation event") and parent §4.4. FV04 S06 measures the re-verification cost.
- G0 review items deferred to a later contract version, each a non-blocking predicate addition that needs its own examples and weakening coverage: 15 (`reviewReserveMin` is read by nothing; no reserve-conservation clause; probe P12), 16 (I11.2 counts attempts only, not open work reservations), 17 (I13.4 accepts any reference that is not a node output, even the Spec; probe P7 flips today only through the I06.4 omission), 18 (no clause for executor-authored Spec or DAG versions, P9, or for a settled reservation whose actor is still active, P14).
- A14 changes the S08 expectation (review item 13): sub-spec §6 expects the stale return "rejected/no-op", while under A14 it is accepted as an observation and closes the frame. The FV04 S08 sheet must restate the expected outcome.
- The common precondition for "payload fails its schema" is stated, not yet written as a parser. FV02 writes the boundary parser.
- `ReviewItem.status` and `evidence` are mutable and not covered by I08.T1.
- The S01 witness type-checks against `Event` but is not replayed until FV02.
