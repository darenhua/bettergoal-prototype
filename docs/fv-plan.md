Prove the functional core first
Research sub-DAG / Formal & generative verification

A disposable, executable model of the whole scientific-engineering controller. Work backward from a replayable, independently checked run; carry forward verified contracts and counterexamples, not production code.

Parent: v0.2 functional spec and research DAG. Parallel branch after the kernel contract snapshot; feeds the final integrated prototype. No live models, Jev, UI or actual Git. Use the node links below to jump to each procedure.

## Status and changes (2026-12-07)

- **Inputs.** The parent spec v0.2 is supplied at `docs/parent-spec-v0.2.md`. The parent DAG isn't needed, and the audit, companion docx and source essay don't exist. These gaps are filled by assumptions A1–A9 in `docs/assumptions.md`, and the parent-vs-sub-spec schema differences are tracked as R1–R9 for FV01 to settle.
- **Tools (FV06 unblocked).** TLC and Lean 4.36.0 are installed and each passed a smoke test. TypeScript, fast-check and vitest are dev dependencies. pstack 0.9.178 provides the three formal skills. Pins are in `TOOLCHAIN.md`.
- **Gates.** G0–G4 are reviewed by a fresh subagent given only the artifacts, and reported as agent review, not human review (A5).
- **Repo.** `coding-agent/fv-prototype/` is a local git repo with no remote.

## Parent test mapping (draft; finalised in FV01)

| Parent test | FV scenario(s) | Invariants / goals | Coverage note |
|---|---|---|---|
| T01 Seed | S01 | I01, I05, G02 | |
| T02 Direct resolution | S02 | G01 | |
| T03 Decompose | S03 | I09, G03 | |
| T04 Fidelity | S04 | I04, G03 | |
| T05 Falsification | S05 | I07 | |
| T06 Replan | S06 | I02, I08, G03 | |
| T07 Extract/reuse | S05 | G03, I01 | |
| T08 Aggregate | S06 | I13 | |
| T09 Trust | S07 | I07, I04 | |
| T10 Review | S01, S09 | I13 | Structural only (A9) |
| T11 Recursion | S03, S04 | G03 | Nested plan/test production goes through a child DAG |
| T12 Integrity | S04, PBT hostile events | I05, I08 | |
| T13 Limits | S09 | I09, I11 | |
| T14 Concurrency | S08 | I06, I10 | |
| T15 Restart | S10 | I08 | Log-fold restart only; crash durability excluded (A8) |
| T16 Uniform agents | S03 | I03 | |
| T17 Active steering | S03 | I03, I06 | |
| T18 Nested supervision | S03, S09 | I12 | |
| T19 Review integrity | S04 | I04 | |
| T20 Observable demo | — | — | Excluded (UI/live integration) |

<a id="research-dag"></a>
Research DAG
```mermaid
flowchart TD
    FV01["FV01 · Freeze claims and contract"] --> G0["G0 · Review the research contract"]
    G0 --> FV02["FV02 · Implement pure core"]
    G0 --> FV03["FV03 · Build adversarial simulator"]
    FV02 --> FV04["FV04 · Exercise full lifecycle"]
    FV03 --> FV04
    FV04 --> G1["G1 · Full mocked lifecycle is executable"]
    G1 --> FV05["FV05 · Property-based testing"]
    G1 --> FV06["FV06 · Formal verification"]
    FV05 --> G2["G2 · Independent verification evidence"]
    FV06 --> G2
    G2 --> FV07["FV07 · Break and replay"]
    FV07 --> FV08["FV08 · Reconcile and maintain"]
    FV08 --> G3["G3 · Evidence survives intentional faults"]
    G3 --> FV09["FV09 · Review and handoff"]
    FV09 --> G4["G4 · Research gate, not production certification"]
    classDef gate fill:#e6f2e9,stroke:#47845c,color:#173d24;
    class G0,G1,G2,G3,G4 gate;
```
Node	Procedure	Focus
FV01	Freeze claims and contract	State, roles, event vocabulary, invariant IDs
FV02	Implement pure core	All four primitives, five artifacts, transitions
FV03	Build adversarial simulator	Mock actors, world, independent oracle
FV04	Exercise full lifecycle	Scripted worlds; coverage and replay
FV05	Property-based testing	Generated traces, shrink, regression
FV06	Formal verification	pstack: TLC; targeted Lean theorem
FV07	Break and replay	Mutation checks; replay formal counterexamples
FV08	Reconcile and maintain	Fix model/core drift; rerun; mapping
FV09	Review and handoff	GO / REVISE / BLOCKED; parent DAG input
Edges are prerequisites, not calendar durations. G2 may be incomplete if the formal tool is blocked; never mark that as a pass. Revisions loop outside the acyclic plan.
G0 – G1  /  BUILD THE EXPERIMENT
Make the entire core executable
The real code under test is a pure reducer. Only semantic intelligence, virtual time and the outside world are mocked. This avoids testing a toy workflow that omits the very relationships we care about.

<a id="fv01"></a>
FV01 — Freeze claims and transition contract
Depends on: Parent kernel contract snapshot = `docs/parent-spec-v0.2.md` + sub-spec §§4–5 (A1); reconcile R1–R9 in `docs/assumptions.md`

Procedure. Read the v0.2 spec, audit and companion FV sub-spec. Pin assumptions, IDs, version semantics, authority tiers, contract aggregation, finite fuel, actor epoch, budget accounting and I01–I13 / G01–G03. Define all event payloads and explicit failure classes; resolve ambiguities as experiment assumptions.

Results Sheet. Versioned contract, invariant catalogue, state/event diagrams, known exclusions and a minimal witness trace.

Exit criterion. Every claimed invariant has a machine-checkable predicate or explicitly documented assumption. No semantic inference hidden in the reducer.

Back to research DAG

<a id="fv02"></a>
FV02 — Implement the whole pure functional core
Depends on: FV01

Procedure. Implement schema/store, selection and provenance, five typed artifact views, DAG/actor scope, frontier, legality, selection, reserve, reduce, aggregate, invalidation, integration and review projection. Encode decompose, refine, iterate and qualify with typed events. Separate proposed/draft/accepted states and recheck freshness atomically.

Results Sheet. Runnable TypeScript core; unit fixtures for each transition family; stable event and artifact IDs; one canonical replay representation.

Exit criterion. No live effects or LLM dependencies; rejected proposals cannot alter protected state; every event yields typed effects or a rejection.

Back to research DAG

<a id="fv03"></a>
FV03 — Build mocked intelligence and independent oracle
Depends on: FV01; may run in parallel with FV02

Procedure. Build the virtual event driver, mock Neon/Claude/Codex adapters, fake snapshots/tests, explicit time/budget and independent reference oracle. Generate good, bad, stale, duplicated and adversarial outputs; simulate delayed returns, steering, reviewer contradictions and trust loss. Do not reuse core helpers in the oracle.

Results Sheet. Seedable scenario DSL or fixtures, independent checks for ownership/authority/accounting, actor and workspace event traces.

Exit criterion. Same mock protocol serves every agent role and every problem type; hostile events are possible, not filtered out by the generator.

Back to research DAG
G1 – G2  /  ESTABLISH EVIDENCE
Run the core against independent checks
<a id="fv04"></a>
FV04 — Exercise complete scientific lifecycles
Depends on: FV02 + FV03

Procedure. Implement S01–S10 from the sub-spec: bootstrap, direct resolution, nested supervision, fidelity growth, falsification, replan, reusable library, revocation, race/timeout and replay/scale. Verify aggregate sheets separately and record planned review queue entries. Include feasible and impossible worlds.

Results Sheet. Event logs, invariant reports, expected/actual states, parent/child and evidence traces. Run a 1,000+ logical-frame mock stress scenario with bounded worker slots.

Exit criterion. All growth operations reachable; happy path and adversarial scenarios distinguish success, partial/blockage and failure. No claim about real model throughput.

Back to research DAG

<a id="fv05"></a>
FV05 — Stateful property-based test the actual reducer
Depends on: FV04; parallel with FV06

Procedure. Use fast-check stateful commands or generated event sequences against the real TypeScript reducer. Assert I01–I13 after every event, compare independent projections, replay deterministically. Target 2,000+ sequences up to 100 events; bias generators toward valid deep prefixes, then inject hostile events. Shrink failures and persist seeds/path.

Results Sheet. Run manifest, achieved counts and coverage, minimal event JSON, exact state diff and invariant ID for each failure. Add shrunk traces as regression fixtures.

Exit criterion. Nonvacuous reachable-state coverage; no unresolved in-scope invariant violation. Reduced run budget is disclosed, not disguised as a full pass.

Back to research DAG

<a id="fv06"></a>
FV06 — Formal model or proof via Poteto pstack
Depends on: FV04; parallel with FV05

Procedure. Pin upstream pstack and read its Claude Code adapter; use /create-formal-verification-skill for highest-impact transitions. Default: TLA+/TLC with finite budget, siblings, dependency, child, worker slots, required checks, revocation, steering and commit interleavings. Timebox Lean 4 preservation proof for budget or acceptance. Use /statechart for diagrams/counterexample paths.

Results Sheet. Model/config or checked theorem, exact bounds, assumptions, code/action mapping, tool output and witnesses. Project-local recheck skill. Report missing tools or unfinished proofs explicitly.

Exit criterion. At least one meaningful formal check completed; no unresolved in-scope counterexample. Lean abstraction alone is not a proof of TypeScript or interleaving safety.

Back to research DAG
G3 – G4  /  FALSIFY AND CONSOLIDATE
Make the checks earn trust
<a id="fv07"></a>
FV07 — Mutation and counterexample replay
Depends on: FV05 + FV06 (including explicit blocked status)

Procedure. Deliberately remove or break each safety guard: stale commit check, required verifier, budget escrow, parent slot release, role authority, cycle detection, append-only history and similar. Run relevant PBT/formal mutants. Check always-halt/always-accept baselines against scenario goals. Replay formal counterexamples through mapped reducer events wherever representable.

Results Sheet. Invariant-to-mutant matrix; minimal counterexamples with reproduction commands; reachability witnesses; model-to-code replay gaps.

Exit criterion. Every claimed safety property demonstrably detects its intended fault; nontrivial goals reject vacuous behavior. No weakening tests to get green.

Back to research DAG

<a id="fv08"></a>
FV08 — Reconcile defects and maintain verification
Depends on: FV07

Procedure. Classify discrepancies as core bug, wrong requirement, mock/model drift or abstraction gap. Preserve original evidence; propose versioned fixes. Update formal correspondence and rerun with /maintain-formal-verification-skill after covered code changes. Provide npm run verify (or equivalent) and quick subset, with explicit missing-tool errors.

Results Sheet. Defect ledger, corrected contract and regression fixtures; exact version/commit and source mapping; repeatable verification command.

Exit criterion. No known in-scope safety defect left unaddressed; every claimed check corresponds to the final prototype revision. Unresolved items remain named blockers.

Back to research DAG

<a id="fv09"></a>
FV09 — Final Results Sheet and parent handoff
Depends on: FV08

Procedure. Compile per-scenario and invariant status, coverage, mutants, formal bounds/proofs, replay traces and risk conclusions. Separate sampled reducer evidence, bounded model evidence, theorem scope and empirical search effectiveness. Review whether the five artifacts and four primitives actually support the intended recursion.

Results Sheet. One review packet with GO / REVISE / BLOCKED verdict, highest-value counterexample, remaining decisions, updated transition contract, seeds/fixtures and project-local skills.

Exit criterion. GO only when sub-spec §9 gates pass. Otherwise revise or disclose partial. Parent final integration consumes evidence and rechecks the actual new code; disposable prototype code is optional.

Back to research DAG
Companion specification: [functional_core_verification_research_spec.md](functional_core_verification_research_spec.md) · sections 4–9 contain the authoritative experiment schema, event contracts, fixtures, invariants and gate.
