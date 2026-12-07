# Inputs, assumptions and reconciliations (as of 2026-12-07)

## Inputs

| Input cited by the sub-spec | Status | Used as |
|---|---|---|
| `recursive_scientific_engineering_spec_v0.2.md` | **Supplied** → `docs/parent-spec-v0.2.md` | The parent kernel contract snapshot (with sub-spec §§4–5) |
| Parent research DAG v0.2 | Not needed (user decision) | — |
| Engineering audit, `Pasted markdown(6).md` | Does not exist | A2 |
| `functional_core_verification_research_dag.docx` | Does not exist | A3 |
| Essay `Pasted markdown(2).md` (cited by the parent spec) | Does not exist | A6 |

## Assumptions (A-series)

Each assumption is reviewed again at FV09.

- **A1. Contract snapshot.** FV01 freezes `docs/parent-spec-v0.2.md` plus sub-spec §§4–5 into `docs/contract-v0.md`, revised after G0 into `docs/contract-v1.md` and after G0 round 2 into `docs/contract-v2.md` (current). Where the two documents disagree, the sub-spec's experiment choices win, and the mapping back to parent terms is recorded (see R-series below).
- **A2. Audit.** The audit findings the sub-spec names are taken to be covered as follows:
  - acceptance deadlock → I04/I12
  - versioning → I06/I08
  - semantic/deterministic boundary → the §5 rule that semantic inputs enter as recorded events
  - budget → I09
  - interleaving → the TLC model

  No other audit content is assumed. Parent §12 confirms the audit left isolation, compatibility semantics, durable recovery and concurrency guarantees to focused experiments; these line up with sub-spec non-goals.
- **A3. Plan.** `docs/fv-plan.md` is the authoritative FV01–FV09 DAG.
- **A4. Parent T-mapping.** Resolved: the parent spec defines T01–T20, and T20 (live UI/demo) is excluded. The draft mapping is in `docs/fv-plan.md` § "Parent test mapping" and gets finalised in FV01.
- **A5. Gate reviews.** G0–G4 are reviewed by a fresh subagent that sees only the artifacts, not the author's reasoning. These are labelled "independent agent review", not human review.
- **A6. Essay.** The parent spec's source essay isn't needed. The parent spec is self-contained for structural purposes.
- **A7. Budget dimensions.** The parent Budget has time, compute and an optional human-attention allowance. The experiment models integer compute units, an absolute virtual deadline and step fuel. Human attention is modelled only as the review reserve and review-queue entries; it has no separate numeric budget.
- **A8. Restart (parent T15).** Restart is modelled as folding the event log and resuming pending effect tokens (S10). The FV makes no claim about crash durability, filesystem journaling or exactly-once effects in a real adapter. These remain an out-of-model risk, and T15 is reported as partially covered.
- **A9. Review usefulness (parent T10).** Only the structural part is checked: the queue entry exists from planning onward, it links exact evidence and affected Problems, unresolved decisions are explicit, and the reserve is protected. Whether a review is "useful" is semantic and is not verified.

## Parent ↔ sub-spec reconciliations (R-series, settled in FV01)

| # | Parent v0.2 | Sub-spec v0.1 | Experiment choice |
|---|---|---|---|
| R1 | `Ref = {id, version}` | `{id, v}` | `{id, v}`; mapping noted |
| R2 | `Idea.problem: Ref`, `subproblems: Ref[]` | `problem: string`, `subproblems: string[]` | Stable IDs for topology, pinned Refs at attempt/contract/evidence boundaries (parent §4.4); `Idea.problem` is a Ref pin |
| R3 | `Judgment.criteria[]`, `qualification?: Ref`, `reason` | `contract`, `slot`, `qualification?: string`, `findings[]` | Sub-spec shape plus `reason`; criteria come from the pinned contract |
| R4 | `Agent.agents`, `lifecycle`, `context`, `session` | `children`, `status`, `epoch`, `assignment.contract` | Sub-spec shape plus `epoch`; `children` is derived and validated (parent: "Agent.agents is derived or validated") |
| R5 | Adapter commands: `proposePlan`, `requestSpawn`, `checkpoint`, `reportDivergence`, `proposeSteering`, `submitReturn` | §5 event families | The event vocabulary includes all six as role-gated proposal events |
| R6 | Node state: pending, blocked, ready, running, awaiting verification/review, accepted, failed, stale | Coverage list: accepted, rejected, stale, provisional, delegated, reviewed, replanned, terminal | Node state is a derived projection; coverage requires the union of both lists |
| R7 | `DAGNode.target` includes allowed writes | Snapshot write-set | `target.allowedWrites`; integration rejects a write-set outside it |
| R8 | Judgment verdict "abstain" (§2) | `uncertain` | Abstain is represented as `uncertain` |
| R9 | Parent §10 invariants 1–9 | I01–I13 | 1→I01, 2→I05/I06, 3→I02, 4→I04, 5→I05, 6→I06/I07, 7→I09/I11, 8→I10, 9→I03/I12 |

## FV01 settlement (2026-12-07)

R1–R9 are settled in `docs/contract-v2.md` §13 (v0 at commit `34cd41e`, v1 at `5babb4f`; the G0 revision added the `allowedEffects` note to R9). A4 is settled by the final parent test mapping in `docs/contract-v2.md` §14.

## Assumptions added by FV01 (A10+)

- **A10. Where the predicates live.** Sub-spec §5 and §10 put `invariantViolations` in `core/`. FV01 puts it, the scenario goals and the guard tables in `contract/`, because the reducer must not check itself and the oracle must not share the reducer's code. `core/`, `sim/` and `tests/oracle*` import `contract/` with `import type` only, and `sim/` and `tests/oracle*` never import `core/` (`scripts/import-scan.ts`). Ordinary tests may import the contract's runtime predicates.
- **A11. Supporting records beyond sub-spec §4.** `Standing`, `AcceptanceBasis`, `Invalidation`, `Snapshot`, `Integration`, `Qualification`, `Revocation`, `Message`, `ReviewItem`, `DecisionQuestion`, `LogEntry` and `Author` are operational records, not new scientific primitives. Each exists because an invariant quantifies over it.
- **A12. Induced problem cause.** `Problem.cause` is `seed`, `induced {by: Ref<IdeaId>, diagnosis}` or `motivated {by: Subject, diagnosis}`. The inducing Idea version also lists the Problem in `subproblems` (I01.2, I01.3). Verification, packaging and review problems use `motivated`.
- **A13. No acceptance carry-over across DAG revisions (a weakening, disclosed at G0).** Nodes of a new DAG revision start `proposed` and are re-verified; there is no revalidation event. This weakens sub-spec §4 ("compatibility claims require new evidence and a checked revalidation event") and parent §4.4 ("inherits prior acceptance only where compatibility is established"): the experiment never establishes compatibility, it always re-verifies. Acceptances on the old revision stay valid as history, and the workspace head is untouched, so evidence and code survive a replan. Contract v1 makes that true: currency is checked only for current subjects and a node is never stale for the supersession of its own revision (I06.1, I07.1), and G03.4 requires an old-revision node acceptance to survive a replan, so G03 tells this rule apart from "every edit invalidates all history". FV04 S06 measures the re-verification cost; a revalidation event stays a candidate if the cost dominates.
- **A14. Stale-epoch returns.** A `submitReturn` carrying an older epoch is accepted as an attempt with `disposition: "observation"`. It closes that frame, is kept as evidence, and can never be integrated or accepted. The parent starts a fresh child for the changed contract. All other stale-epoch agent events are rejected `stale_epoch`. This changes the S08 expectation: sub-spec §6 expects the old return "rejected/no-op", while here it is accepted as an observation and closes the frame (D006). The FV04 S08 sheet must restate the expected outcome.
- **A15. Veto per contract version.** Any applicable reject or uncertain on a required slot blocks acceptance under that contract version. A strengthened contract version or a revocation of the vetoing qualification clears it, and since contract v1 that revocation must cite evidence or judgments, none by the revoked key (I05.5). Since contract v2 the support must also be authoritative (D019): each cited judgment is an accept under an existing, unrevoked qualification of its own key, and each cited ref has standing `authorized` or `accepted` and is not invalid. The same rule binds `qualify` (I05.4). A later accept from the same key does not clear it.
- **A16. Charging.** `settle` charges `attempt.actual`. `fail` records an attempt charging the full `held` (conservative, usage unknown). A return with `actual > held` is rejected `overrun`.
- **A17. Fuel charges.** Every processed event, accepted, rejected or duplicate, charges `FUEL_COST[kind] ≥ 1` until the run halts. After halt, events are logged with fuel 0, are never accepted, and change nothing protected. Checked since contract v1 by I11.T2 and I11.6 (D007). An accepted `halt` that spends the last fuel keeps its own reason.
- **A18. Honest halt.** The reducer accepts `halt` only when its reason holds mechanically (contract §8.2, which states each reason as an exact predicate). Checked since contract v1 by I11.7 (`haltReasonHolds`). Since contract v2 (D013, D017) the frontier half is executable too: `haltReasonHolds` reads `haltFrontier` (contract §8.4) and pending effects, and I11.T3 checks the reason in the pre-state of the halting step, which may change only the clock and its `halted` effect. The controller cannot halt "no legal action" or "blocked on human" while a verifier or controller action is legal or an effect is pending. The S01 witness ends in such a halt (contract §8.5).
- **A19. IDs.** IDs are prefixed template-literal strings (`ag:…`, `dag:…`) rather than nominal brands. They stay type-distinct and remain plain JSON, so fixtures type-check with `satisfies` and round-trip losslessly.
- **A20. Review escrow.** A review reservation draws from the review reserve when it covers the envelope, otherwise from its parent's `held`. Refunds return to the source.
- **A21. Current pointer.** The current version is the last element of the version array. Acceptance is recorded only in `standing`, never by moving a pointer.
- **A22. Event vocabulary additions.** `yield` (running to waiting, releasing the slot) and `ackSteering` are added because sub-spec §4 and §6 need the transitions but name no event. `decompose` does not attach child DAGs; `proposePlan` does, because attaching one requires a parent DAG revision.
- **A23. Statechart scope.** The `pstack:statechart` model in `evidence/FV01/statechart/` has one actor, one reservation and one subject version. It renders the lifecycle and checks four local rules. It is not the FV06 interleaving model.
- **A24. Message delivery.** `dispatch` delivers an actor's non-steer messages (the turn reads its inbox). Steering is delivered only by the target's `ackSteering`.
- **A25. Minted IDs and idempotency.** Reducer-created IDs derive from the causing event or the checkpoint (`rq:d@v/cp`, `m:ev/n`, `fx:ev/n`). Event IDs are idempotency keys under every disposition, so a retried rejected event needs a new ID.
- **A26. Basis completeness and premises (restated in contract v1, D009).** A commit records every validity dependency in `basis.deps` (I06.4), so freshness (I06.1) cannot be bypassed by omission. Validity dependencies are the acceptance dependencies (an artifact's `dependsOn`; an Idea's `problem`, `deps`, `reuses`; a node's prerequisites and child aggregate), which must be valid and accepted, and the premises (a node's `idea`; a DAG's `targetSpec`; since contract v2, a Spec's `selected` Ideas and `assumptions`, D018), which must not be invalid, transitively, and for a DAG's Spec must be current. Since contract v2, `basis.deps` lists exactly these plus a delegating node's one child aggregate (I06.4, D022), and a staleness cause must be one of them (I07.1), so a padded basis cannot choose what goes stale. A falsified root Idea invalidates the Spec that selects it and every DAG targeting that Spec. A DAG aggregate does not depend on its nodes' standing; the aggregate's own judgment carries independent evidence (I13.4), and contract v2 §18 lists the consequence. Invalidation cascades along both to every recorded standing, Ideas included (I07.5). S05 consequence: falsifying an assumption stales the Ideas that depend on it and, through them, the nodes that realize those Ideas, while nodes on unrelated Ideas keep their acceptance; superseding a Spec stales the DAGs that target it. An Idea revision does not stale the nodes that realize the older version. Problem `context` is not a validity dependency.
- **A27. Halt frontier (contract v2, D013).** A halt that reads the frontier (`no_legal_action`, `blocked_on_human`) waits only for actions some sender can take now with a payload built from state. With no active actor, no agent can send, so only the `verify` row (the external test runner) and the `integrate` row (the controller's `commit` or `integrate`, with its state preconditions) count. Root-sent rows (`refine`, `qualify`, `ask_human`) need a payload only the human can choose, so they never block a halt. A run that waits on the human must raise a question, and an open question is what makes the halt `blocked_on_human` rather than `no_legal_action`. A pending effect other than `halted`, such as an unanswered `runVerifier` or `requestReview`, blocks both reasons. So a review request left with no question stops a run only on deadline, fuel or a root cancel (contract v2 §18). Rejected alternative: count unprompted root refine or qualify as legal work. Then `no_legal_action` could never hold while any slot lacked a qualified key, and the run could stop only by exhausting fuel.
- **A28. Assessor classes (contract v2, D014).** `policy.assessorKeys` is a seeded table of the keys each assessor class may carry: `reviewer` (model-backed reviewer agents, key fixed at spawn in `reviews.key`), `verifier` (external test runners and fixtures, key on the verifier actor) and `human` (root). The reducer stamps a judgment's assessor and key from the event actor (I05.T2), and I05.6 checks the binding on every state. A model reviewer can never carry a test-runner or human key. The table is trusted seed input, like the rest of the policy.
