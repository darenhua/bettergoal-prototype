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

- **A1. Contract snapshot.** FV01 freezes `docs/parent-spec-v0.2.md` plus sub-spec §§4–5 into `docs/contract-v0.md`. Where the two documents disagree, the sub-spec's experiment choices win, and the mapping back to parent terms is recorded (see R-series below).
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
