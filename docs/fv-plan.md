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

## How the Results Sheets argue (work backwards from risk)

The root risk is **R-thesis: the functional core is not a viable substrate for a supervised, emergent, recursive scientific search toward the user's goal.** The FV can retire the *structural* part of that risk. It cannot retire the *intelligence* part, because mocks make every semantic choice. That residual is stated in every verdict.

```mermaid
flowchart TD
    RT["R-thesis · core is not a viable emergent substrate"] --> R0["R0 · claims too vague to fail (FV01)"]
    RT --> R1["R1 · cannot express the whole process (FV02, FV04)"]
    RT --> RS["Safety · illegal acceptance, lost evidence, overspend (FV04–FV07)"]
    RT --> RP["Progress · deadlock, runaway recursion (FV04, FV06)"]
    RT --> R8["R8 · no useful structure emerges (FV04, FV09)"]
    RT --> R7["R7 · checks are vacuous or mirror the code (FV03, FV05, FV07)"]
    RT --> R9["R9 · evidence describes a stale version (FV08)"]
    RT --> RC["R-communication · reviewer can't see it (FV09 viewer)"]
    RT -.-> RX["Residual · real models may not produce good search (out of scope)"]
```

Every phase's Results Sheet has the same five fields:
- **Risk retired:** which branch of the risk tree this phase addresses.
- **Claim to the judge:** one falsifiable sentence.
- **Hard evidence:** machine-produced artifacts in `evidence/<phase>/`, never a self-report.
- **Would refute the claim:** what the judge should look for to reject it.
- **Story beat:** the sentence this phase adds to the overall argument.

The gate reviewer is a fresh subagent (A5). It receives the pinned sheets, the code, the tests and the evidence. It reruns the commands itself and checks that each property constrains the intended behaviour rather than mirroring the code (sub-spec §8.4). It does not receive the builder's report or the coordinator's conclusions. Its job is to **try to refute** each claim and report PASS, REVISE or BLOCKED with reasons. The sheets read in order as one argument:
1. Here is what we claim (FV01).
2. It all runs (FV02–FV04).
3. Independent methods agree (FV05–FV06).
4. The checks catch planted faults (FV07).
5. We fixed what they found without weakening anything (FV08).
6. Watch a long run, and here is what it taught us about the thesis (FV09).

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
    G3 --> FV09["FV09 · Long-run replay, viewer, handoff"]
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
FV09	Long-run replay, viewer, handoff	S11 replay, 3-pane D3 viewer + Results tab, GO / REVISE / BLOCKED
Edges are prerequisites, not calendar durations. G2 may be incomplete if the formal tool is blocked; never mark that as a pass. Revisions loop outside the acyclic plan.
G0 – G1  /  BUILD THE EXPERIMENT
Make the entire core executable
The real code under test is a pure reducer. Only semantic intelligence, virtual time and the outside world are mocked. This avoids testing a toy workflow that omits the very relationships we care about.

<a id="fv01"></a>
FV01 — Freeze claims and transition contract
Depends on: Parent kernel contract snapshot = `docs/parent-spec-v0.2.md` + sub-spec §§4–5 (A1); reconcile R1–R9 in `docs/assumptions.md`

Procedure. Read the v0.2 spec, audit and companion FV sub-spec. Pin assumptions, IDs, version semantics, authority tiers, contract aggregation, finite fuel, actor epoch, budget accounting and I01–I13 / G01–G03. Define all event payloads and explicit failure classes; resolve ambiguities as experiment assumptions.

Results Sheet (worked backwards from risk).
- **Risk retired:** R0, the claims are too vague to fail. If that's true, every later green result is meaningless.
- **Claim to the judge:** Every claim in this experiment is precise enough that a concrete trace can violate it.
- **Hard evidence:** `docs/contract-v0.md` with event payloads and failure classes. An invariant catalogue giving each I/G its predicate signature and **one hand-built violating trace that the predicate flags**. The R1–R9 resolution table, the exclusions list (A7–A9), and a minimal S01 witness trace. A /statechart diagram of the event lifecycle.
- **Would refute the claim:** An invariant with no possible violating example. A reducer signature that takes prose or makes a semantic decision.
- **Story beat:** "Here is exactly what we claim, and what would prove us wrong."

Exit criterion. Every claimed invariant has a machine-checkable predicate or explicitly documented assumption. No semantic inference hidden in the reducer.

Back to research DAG

<a id="fv02"></a>
FV02 — Implement the whole pure functional core
Depends on: FV01

Procedure. Implement schema/store, selection and provenance, five typed artifact views, DAG/actor scope, frontier, legality, selection, reserve, reduce, aggregate, invalidation, integration and review projection. Encode decompose, refine, iterate and qualify with typed events. Separate proposed/draft/accepted states and recheck freshness atomically.

Results Sheet (worked backwards from risk).
- **Risk retired:** R1, the four primitives and five artifacts can't express the whole process without side channels.
- **Claim to the judge:** Every parent transition is a typed event over the four primitives, the five artifacts and the declared supporting records, handled by one pure function. That covers parent §7.1 rows, §7.2 rows and the six §5.1 adapter commands.
- **Hard evidence:** A transition coverage matrix: parent rule → event type → unit test ID → pass. A state-field audit mapping every `State` field to a primitive, artifact or supporting record. A test that a rejected event leaves the protected-state hash unchanged. An import check showing the core has no effectful dependencies. One canonical replay format.
- **Would refute the claim:** A parent rule that needs an unmapped field. A reducer branch that inspects free text.
- **Story beat:** "The whole scientific process fits in one pure function."

Exit criterion. No live effects or LLM dependencies; rejected proposals cannot alter protected state; every event yields typed effects or a rejection.

Back to research DAG

<a id="fv03"></a>
FV03 — Build mocked intelligence and independent oracle
Depends on: FV01; may run in parallel with FV02

Procedure. Build the virtual event driver, mock Neon/Claude/Codex adapters, fake snapshots/tests, explicit time/budget and independent reference oracle. Generate good, bad, stale, duplicated and adversarial outputs; simulate delayed returns, steering, reviewer contradictions and trust loss. Do not reuse core helpers in the oracle.

Results Sheet (worked backwards from risk).
- **Risk retired:** R7a, the mocks are too cooperative or the oracle mirrors the core, so tests pass vacuously.
- **Claim to the judge:** The simulator produces every hostile class in sub-spec §6, and the oracle shares no code with the core.
- **Hard evidence:** A hostile-class catalogue with a histogram of generated instances per class. An import graph showing the oracle never imports from `core/`. A sanity mutant: a deliberately wrong reducer that the oracle disagrees with on fixtures. One mock protocol serving all three roles.
- **Would refute the claim:** A hostile class with zero generated instances. Any shared helper between the oracle and the core.
- **Story beat:** "Our adversary is real and our referee is independent."

Exit criterion. Same mock protocol serves every agent role and every problem type; hostile events are possible, not filtered out by the generator.

Back to research DAG
G1 – G2  /  ESTABLISH EVIDENCE
Run the core against independent checks
<a id="fv04"></a>
FV04 — Exercise complete scientific lifecycles
Depends on: FV02 + FV03

Procedure. Implement S01–S10 from the sub-spec: bootstrap, direct resolution, nested supervision, fidelity growth, falsification, replan, reusable library, revocation, race/timeout and replay/scale. Verify aggregate sheets separately and record planned review queue entries. Include feasible and impossible worlds.

Results Sheet (worked backwards from risk).
- **Risk retired:** R1–R5 and R8 at scenario level: the full lifecycle doesn't run end to end, or feasible and impossible worlds look the same.
- **Claim to the judge:** S01–S10 each reach their designated outcome by a path that respects every required judgment. Feasible, blocked and impossible worlds end differently. Nested supervision doesn't deadlock at 1,000+ frames.
- **Hard evidence:** One sheet per scenario: expected vs actual terminal state, the key causal path traced event by event (S03 checkpoint → review → steer → return, S05 falsify → extract → reuse), and the invariant report after every event. Coverage of the union of required states (R6). Stress stats: frames, max depth, peak runnable vs slots, end reason. Replay hash equality.
- **Would refute the claim:** A scenario that reaches its outcome by skipping a required judgment. An impossible world that reports success. A required state that is never reached.
- **Story beat:** "Watch it work, and watch it fail honestly."

Exit criterion. All growth operations reachable; happy path and adversarial scenarios distinguish success, partial/blockage and failure. No claim about real model throughput.

Back to research DAG

<a id="fv05"></a>
FV05 — Stateful property-based test the actual reducer
Depends on: FV04; parallel with FV06

Procedure. Use fast-check stateful commands or generated event sequences against the real TypeScript reducer. Assert I01–I13 after every event, compare independent projections, replay deterministically. Target 2,000+ sequences up to 100 events; bias generators toward valid deep prefixes, then inject hostile events. Shrink failures and persist seeds/path.

Results Sheet (worked backwards from risk).
- **Risk retired:** R6/R7b, the scenarios only test paths we already thought of.
- **Claim to the judge:** Across at least 2,000 generated hostile sequences, no invariant breaks, and the generated runs reach deep, varied states rather than trivial ones.
- **Hard evidence:** A run manifest (seeds, counts, max length, elapsed time). Coverage histograms of node states, event kinds, nesting depth and accepted/rejected ratio. The oracle agreement count. Every failure with its shrunk trace, state diff, invariant ID and fix status.
- **Would refute the claim:** Coverage concentrated in shallow states, or most events rejected trivially. Any unresolved in-scope violation.
- **Story beat:** "Random adversaries couldn't break it, and they got deep."

Exit criterion. Nonvacuous reachable-state coverage; no unresolved in-scope invariant violation. Reduced run budget is disclosed, not disguised as a full pass.

Back to research DAG

<a id="fv06"></a>
FV06 — Formal model or proof via Poteto pstack
Depends on: FV04; parallel with FV05

Procedure. Pin upstream pstack and read its Claude Code adapter; use /create-formal-verification-skill for highest-impact transitions. Default: TLA+/TLC with finite budget, siblings, dependency, child, worker slots, required checks, revocation, steering and commit interleavings. Timebox Lean 4 preservation proof for budget or acceptance. Use /statechart for diagrams/counterexample paths.

Results Sheet (worked backwards from risk).
- **Risk retired:** R3/R6, event-ordering bugs that sampling misses.
- **Claim to the judge:** Within the declared bounds, no interleaving of the modelled actions violates I02, I04, I06, I07, I09, I10, I11 or I12. Budget conservation (or required-slot acceptance) is proved for all naturals in Lean.
- **Hard evidence:** The TLC config, distinct states, diameter and bounds, plus **reachability witnesses** showing the interesting states are actually reached. An action ↔ reducer-event mapping table, and formal traces replayed on the TypeScript reducer. The Lean theorem statement with `#print axioms`. A /statechart rendering. A project-local recheck skill.
- **Would refute the claim:** A reachability witness fails, meaning the check was vacuous. An unresolved counterexample. Lean using `sorry` or custom axioms.
- **Story beat:** "Every ordering, not just the ones we sampled."

Exit criterion. At least one meaningful formal check completed; no unresolved in-scope counterexample. Lean abstraction alone is not a proof of TypeScript or interleaving safety.

Back to research DAG
G3 – G4  /  FALSIFY AND CONSOLIDATE
Make the checks earn trust
<a id="fv07"></a>
FV07 — Mutation and counterexample replay
Depends on: FV05 + FV06 (including explicit blocked status)

Procedure. Deliberately remove or break each safety guard: stale commit check, required verifier, budget escrow, parent slot release, role authority, cycle detection, append-only history and similar. Run relevant PBT/formal mutants. Check always-halt/always-accept baselines against scenario goals. Replay formal counterexamples through mapped reducer events wherever representable.

Results Sheet (worked backwards from risk).
- **Risk retired:** R7, the checks are decorative.
- **Claim to the judge:** Every claimed safety property detects its planted fault, and the goals reject always-halt and always-accept baselines.
- **Hard evidence:** A mutant × detector matrix (scenario, PBT, TLC) with time to detect and shrunk trace per cell. Results of replaying formal counterexamples on the reducer, plus the list of replay gaps.
- **Would refute the claim:** A mutant that survives for a claimed property.
- **Story beat:** "We broke it on purpose, and the checks noticed every time."

Exit criterion. Every claimed safety property demonstrably detects its intended fault; nontrivial goals reject vacuous behavior. No weakening tests to get green.

Back to research DAG

<a id="fv08"></a>
FV08 — Reconcile defects and maintain verification
Depends on: FV07

Procedure. Classify discrepancies as core bug, wrong requirement, mock/model drift or abstraction gap. Preserve original evidence; propose versioned fixes. Update formal correspondence and rerun with /maintain-formal-verification-skill after covered code changes. Provide npm run verify (or equivalent) and quick subset, with explicit missing-tool errors.

Results Sheet (worked backwards from risk).
- **Risk retired:** R9, the evidence describes a stale version, or defects were "fixed" by weakening a check.
- **Claim to the judge:** Every defect found is classified and fixed without weakening anything, and all evidence is regenerated at the final commit.
- **Hard evidence:** A defect ledger: trace, invariant, root cause, fix, recheck. A diff of the invariant catalogue showing no silent removals or weakenings. An `npm run verify` log stamped with the final commit hash. The /maintain-formal-verification-skill drift report.
- **Would refute the claim:** An invariant changed without a ledger entry. An evidence hash that doesn't match the final commit.
- **Story beat:** "What we found, how we fixed it, and proof nothing got quietly weaker."

Exit criterion. No known in-scope safety defect left unaddressed; every claimed check corresponds to the final prototype revision. Unresolved items remain named blockers.

Back to research DAG

<a id="fv09"></a>
FV09 — Final Results Sheet and parent handoff
Depends on: FV08

Procedure. Compile per-scenario and invariant status, coverage, mutants, formal bounds/proofs, replay traces and risk conclusions. Separate sampled reducer evidence, bounded model evidence, theorem scope and empirical search effectiveness. Review whether the five artifacts and four primitives actually support the intended recursion. Run **S11 Long trajectory** (sub-spec §6) on the final reducer and export it as a static replay. Build the **replay viewer** (below), take screenshots, and hand the gate reviewer the packet plus screenshots.

Results Sheet (worked backwards from risk).
- **Risk retired:** R-thesis, the core is not a viable substrate for supervised, emergent, recursive search toward a user's goal. Also R-communication: even if it is viable, a reviewer can't see why.
- **Claim to the judge:** Over one long synthetic trajectory, starting from a vague intent, the core carries emergent structure:
  - it grows by decompose, refine, iterate and qualify only where a typed reason exists
  - it keeps knowledge through falsification and contracts through reuse
  - parents supervise children without deadlock
  - it stops honestly

  Every safety claim is backed by the FV02–FV08 evidence. Stated limit: the mocks make the semantic choices, so this shows the core *permits and preserves* emergence. It does not show that real models will *produce* it.
- **Hard evidence:**
  - the S11 replay, generated by the real reducer, with an invariant check on every frame
  - growth and overhead metrics: structure created vs later used, rework, budget spent on meta versus object work, wasted or cancelled work, review-queue latency, nesting depth over time
  - the GO / REVISE / BLOCKED verdict, with the highest-value counterexample
  - the viewer, with a Results tab
  - the updated transition contract, fixtures and project-local skills
- **Would refute the claim:**
  - the trajectory only works with hand-edited events outside the mock world
  - structure grows that is never used (bloat)
  - meta-work overhead dominates object work
  - the viewer disagrees with the event log
- **Story beat:** "Here is a long run you can watch, and here is what it taught us about the thesis."

Replay viewer (deliverable of FV09; the browser runs no core).
- **Files.** `viewer/index.html`, `app.js`, `style.css`, `vendor/d3.v7.min.js` (vendored, works offline) and `replay.js` (`window.REPLAY = {...}`). It opens straight from `file://` with no build step. `replay.js` is static and committed: it is produced once by `npm run export:replay`, which runs S11 against the final reducer. It contains event-by-event projections (diff-encoded frames), chapter markers with hand-written captions, and per-frame invariant status. The data is hardcoded from the viewer's point of view but generated by the real core, not invented.
- **Tab "Replay", three linked panes driven by one animation loop** (play/pause, step, speed, scrubber with chapter markers such as bootstrap, nested delegation, checkpoint review, steering, falsification, extraction/reuse, revocation, race, review deadline, honest halt):
  1. **Search graph** (D3 force layout). Problems, Ideas, Artifacts (five kinds, shape-coded) and Judgments, linked by motivates/induces/realizes/evidence edges. Node colour shows status: proposed, provisional, accepted, rejected, stale. Frontier candidates are outlined and the selected candidate pulses. Superseded versions fade but stay visible.
  2. **Agent recursion tree** (D3 tree layout). Neon, Claude and Codex are distinguished by colour and glyph. Each node shows lifecycle state, epoch badge and reservation bar. Spawns grow the tree and returns collapse it. Waiting parents are dimmed, showing their slot was released. Steering messages animate along the edges.
  3. **Ledger.** The event stream (accepted, or rejected with its reason class), the Results Sheet queue (planned → evidence arriving → slot verdicts → aggregate), a budget gauge (spent / free / escrow / review reserve), fuel, virtual clock and invariant status light.

  Clicking an entity opens a drawer with its versions, provenance and evidence refs.
- **Tab "Results".**
  - The findings ledger: constructive lessons, each linked to the replay frame and trace or evidence file that supports it.
  - Status tables for S01–S11, I01–I13, G01–G03 and parent T01–T19.
  - The verdict and its residual risks.
  - A copyable **brainstorm prompt**, generated from the findings, that asks a model to propose adjustments to the parent spec and thesis. It names which pieces of the core or thesis to re-examine (for example the primitives, artifact boundaries, authority tiers, supervision cost, search policy), quotes the evidence for each, and separates structural findings from what mocked intelligence cannot establish.
- **Viewer acceptance.** A test checks that the replay frames agree with the event log (event count and final canonical state hash). Screenshots of each chapter and of the Results tab go in `evidence/`. Real and synthetic content are labelled as such.

Exit criterion. GO only when sub-spec §9 gates pass. Otherwise revise or disclose partial. Parent final integration consumes evidence and rechecks the actual new code; disposable prototype code is optional.

Back to research DAG
Companion specification: [functional_core_verification_research_spec.md](functional_core_verification_research_spec.md) · sections 4–9 contain the authoritative experiment schema, event contracts, fixtures, invariants and gate.
