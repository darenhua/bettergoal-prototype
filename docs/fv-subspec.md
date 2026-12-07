Functional core verification — research sub-spec
FV / v0.1 · Disposable prototype · Proposed, not executed
> Status 2026-12-07: the parent spec is in the repo at `docs/parent-spec-v0.2.md`. The parent DAG, audit and companion docx don't exist; see `docs/assumptions.md` (A1–A9, R1–R9).

Parent: recursive_scientific_engineering_spec_v0.2.md, §§2–11; research DAG v0.2, kernel / orchestration / evidence branches. Engineering audit: Pasted markdown(6).md, especially the acceptance deadlock, versioning, semantic/deterministic boundary, budget and interleaving findings. Companion: functional_core_verification_research_dag.docx.
1. Problem, hypothesis and deliverable
Problem. The four scientific primitives, five artifact types and supervised recursive search may sound coherent while allowing illegal acceptance, runaway recursion, incorrect replan/invalidation, lost evidence or deadlocks. We need to expose these failures before integrating Neon, Claude Code, Codex, Git or a dashboard.

Hypothesis. A small, pure transition system can represent the complete structural scientific process and supervise arbitrarily nested logical agent frames. Realizing this system with adversarial mocked intelligence, then testing actual state transitions and independently modeling the most consequential invariants, will reveal structural flaws cheaply. Domain reasoning remains an explicit untrusted input; the core enforces consequences, not the truth of semantic assertions.

Final reviewable artifact. A disposable TypeScript repository with (1) executable core, (2) scripted and generative mock actors, (3) model-based property suite, (4) independent formal model/check, (5) replayable shrunk counterexamples and a one-command verification skill, (6) a Results Sheet summarizing what is proved, bounded-checked, sampled, falsified or unresolved. The core must exercise the full lifecycle of all four primitives and five artifacts, not merely a task DAG. Run in parallel with the parent project's real adapter/dashboard spikes after agreeing on a contract snapshot. The gate informs the fresh integrated prototype; code need not be reused.
Non-goals
No live LLMs, Jev/GEPA, actual Git or network, dashboard, persistence service, real sandbox, full production scheduler, or proof of coding intelligence. Simulate these effects as events and content tokens. No claim that mocked agents model real model behavior. No formal claim about actual filesystem isolation, provider billing or crash durability. Proofs must state their assumptions and model-to-code mapping. A bug in a mock or abstraction must not be misreported as a product bug.
2. Research questions and evidence design
Risk / question	Experiment	Evidence needed
R1 — Can the graph express the entire process?	Script all parent-spec scenarios against actual reducer	State deltas, artifacts, closure and invariant results
R2 — Can exploration bootstrap without self-certified success?	No qualified semantic planner/reviewer; reversible draft work	Progress to evidence or explicit awaiting review, never false acceptance
R3 — Can parent supervision and nested work coexist?	Checkpoint review, steering, replan, cancellation, child returns, out-of-order delivery	Actor/event trace; no slot deadlock; parent verifies child return
R4 — Can the system preserve trustworthy history across revisions?	Stale input, changed contract, abandoned branch, reusable module	Selective staleness and re-verification; immutable evidence
R5 — Do judgment and trust failures propagate correctly?	Falsifying spike, conflicting checks, revocation, qualification attempt	Experiment passes without accepting falsified hypothesis; no unauthorized acceptance
R6 — Can repeated and concurrent work respect limits?	Generated sequences; adversarial interleavings; deep/wide actor stress	Conserved budget, bounded termination, no duplicate settlement or stale commit
R7 — Are we verifying real behavior rather than a self-consistent mock?	Independent oracle, broken variants, formal counterexample replay	Mutants rejected; correspondence matrix; shortest/ minimized traces
R8 — Does the search actually generate useful structure?	Small synthetic worlds with known blockers, alternative solutions and review deadlines	Reachable goal/witness, explicit blockage when impossible, progress/overhead measurements; not a proof of real-world effectiveness
3. Architecture: one core with two independent testing surfaces
```mermaid
flowchart TD
    W[Scenario world / generator] --> M[Mock Neon / Claude / Codex + external events]
    M --> E[Typed proposals and event log]
    E --> C[Actual pure TypeScript core]
    C --> P[Graph + artifacts + actor tree + results]
    P --> M
    E --> O[Independent reference oracle]
    P --> X[Property assertions and projection equivalence]
    O --> X
    F[Independent bounded formal model] --> T[Counterexample trace / witness]
    T --> E
    X --> R[Verification Results Sheet]
    T --> R
```
The reducer is the subject under test, not a mock. Mock semantic selection, execution, review, time and environment; do not mock legality, state transitions, frontier derivation, resource accounting, integration or staleness. The oracle must not import implementation helpers. Formal actions correspond to named atomic reducer events; any abstraction is documented. Where feasible replay formal traces on TypeScript; otherwise record the unimplemented mapping as a gap.
Component interfaces
Component	Input → output	Responsibility
Graph store / schema	Snapshot, patch → validated graph	Identity, provenance, representation, dependencies, acyclicity
Search	Snapshot + recorded assessment → legal frontier / selection	Mechanical candidate generation and legality; explicit mock ranking; stable tie breaks
Transition reducer	State + event → new state + effect intents or rejection	Atomic state changes, growth, actor supervision, aggregation, invalidation
Mock runtime	Effect intent + scripted world → event(s)	Bounded turns, mailbox, work snapshots, fake test evidence, virtual time, failures
Verification	Contract + exact evidence + authority → verdict	Required slots, independent judgments, findings distinct from pass/fail
Projections	State / log → Spec, DAG status, Results Sheets, trust, actor tree, review queue	Deterministic; no separate mutation authority
Test harness	Seeds / traces → checks, minimal reproduction	Execute same reducer; record seed/path, commands and diffs
Formal model	Abstract state + nondeterministic events → reachable states / proof obligations	Independent checking of safety and bounded progress
4. Minimal state and explicit decisions for this experiment
Retain the parent spec's semantic entities. Supporting records are operational, not new scientific primitives. Use JSON-compatible immutable records; no classes that hide effects. Choose TypeScript + fast-check (stateful commands and shrinking). Use a single writer and a virtual clock; event order represents concurrent effects. Actual async execution is out of scope.
type Ref = { id: string; v: number }
type Problem = { id: string; v: number; objective: string; criteria: Criterion[]; context: Ref[] }
type Idea = { id: string; v: number; problem: string; subproblems: string[]; description: string; deps: Ref[] }
type Artifact<K, T> = { id: string; v: number; kind: K; realizes: Ref; represents: Subject[];
  dependsOn: Ref[]; previous?: Ref; fidelity: string; content: T }
type Judgment = { id: string; subject: Subject; contract: Ref; slot: string; assessor: string;
  qualification?: string; verdict: 'accept'|'reject'|'uncertain'; evidence: Ref[];
  findings: Finding[]; confidence?: number }
// Subject = pinned artifact/idea/problem, pinned DAG node/checkpoint, or judgment ID.
// Criterion = immutable ID, statement, root authority; Finding = typed target + evidence + diagnosis.
Five typed artifacts, even if some views compile from normalized records:
- Spec: root logical ID, explicit selection snapshot (problem + idea version refs), unresolved problems, represented assumptions/interfaces. Keep source Problem/Idea records canonical. Preserve history without rewriting every ancestor on an edit.
- DAG: logical ID, versioned target Spec, logical workspace ID, logical aggregate sheet ID, nodes with stable IDs and pinned assignment/contract, prerequisites, optional outcome guard, checkpoint groups and budget. Node has one logical sheet. A node may have one active child DAG, alternatives historical. Aggregate sheet has its own contract and evidence, never derived from pass count alone.
- Workspace: logical ID and accepted content snapshot; provisional attempt snapshots kept separately. Mock snapshots have parent IDs, write-set, content fingerprint. No physical Git. An integration changes the head only with matching base and verified candidate; a divergent base needs a new integrate/recheck attempt.
- Results Sheet: immutable contract (criteria refs, non-empty required verifier slots, evidence requirements, fidelity), append-only attempt/judgment refs; rendered logical sheet per scope. Creating better verification is an ordinary problem; replacing criteria or verifier meaning is not a retry. Keep unsuccessful attempts and experimental findings.
- Trust Log: seeded authority policies plus immutable scoped qualification/revocation evidence. Exact (role or verifier, version, scopeTag) match for prototype. Semantic assessments of scope enter as explicit proposals; no prose matching in core. Confidence is advisory only.
State root includes current version pointers, selection/acceptance/provisional status, all entities, current DAGs and workspace heads, actors, mailboxes, attempt/reservation/event ledgers, additive resource totals, virtual clock/deadline, remaining step fuel, review reserve and authority policy. Maintain immutable historical version records; store stable IDs for topology, current pointers for discovery, pinned versions for actual reads/verification. Supersession marks only explicit validity dependencies stale (conservative by default; same hash alone does not restore authority). Compatibility claims require new evidence and a checked revalidation event.
Supporting runtime records
type Role = 'orchestrator'|'executor'|'reviewer'
type Agent = { id: string; role: Role; parent?: string; children: string[];
  assignment: { dag: Ref; node: string; problem: Ref; idea: Ref; contract: Ref };
  reservation: string; epoch: number; status: 'queued'|'running'|'waiting'|'returned'|'closed'|'cancelled' }
type Reservation = { id: string; actor: string; envelope: number; deadline: number;
  inputRefs: Ref[]; baseSnapshot: string; contract: Ref; epoch: number; state: 'open'|'settled' }
type Attempt = { id: string; reservation: string; outcome: 'completed'|'partial'|'blocked'|'failed'|'cancelled';
  outputRefs: Ref[]; candidateSnapshot?: string; observations: Ref[]; actual: number }
Use integer compute units, ancestor escrow without double-counting parent/child reservations, inherited absolute deadline, and finite fuel charged for every search/verification/transition (including rejected proposals); no real money estimates. Bounded retry count per pinned assignment and strategy; changed inputs do not reset global fuel. A mock event reporting more than its reserved budget is a protocol violation, not permission to overspend. Represent actual external overrun as an explicit out-of-model risk. Waiting actors release runnable slots, not their ownership of child budget. Review reserve is protected from non-review dispatch; a due review can halt with incomplete evidence and explicit blockers.
Authority and bootstrap (experiment choices)
Use three distinct authority states: proposed, authorized for reversible experimentation, accepted. Seed one Problem and Idea, all five minimal artifacts and base role/authority definitions; initial policy permits bounded draft research/planning/spikes without requiring already-qualified architecture judgment. No candidate writes to accepted workspace. Only explicitly allowed, version-matched required evidence/authority can promote a subject; a provisional child may return a draft but cannot imply parent acceptance. A parent can steer at cooperative boundaries without silently changing the child's contract or epoch. Review is read-only. Human/root policy fixtures may authorize a versioned requirement/verification change; automatic strengthening is limited to syntactically retaining existing immutable criterion and verifier slots and appending new ones. Broader changes remain provisional. A reviewer cannot confer authority on itself. Seed known ground truth checks and fixture authority; leave subjective claims unqualified. This is deliberately simpler than dynamic capability matching; the test should expose if it cannot bootstrap.
5. Typed transition contract
All semantic decisions are events with explicit target, evidence, scope and reason class. A finding is not automatically true because an actor reported it. Distinguish accept experiment (informative evidence obtained) from falsifies hypothesis (authorized evidence about a separate subject). Only authenticated fixture policy or required independent verification authorizes a consequential finding. No model calls in pure core.
function step(s: State, e: Event): { state: State; effects: Effect[]; rejection?: Reason }
function deriveFrontier(s: State): Candidate[]
function isLegal(s: State, c: Candidate): boolean
function select(s: State, scores: RecordedScores): Candidate | undefined
function projectResults(s: State, scope: Scope): ResultsView
function invariantViolations(s: State): Violation[]
Implement and test the following event families. Every accepted event is atomic; duplicates are no-ops or explicit rejections; rejected events cannot mutate accepted graph/workspace/trust (audit and fuel accounting may advance). All subsequent effects are emitted, never performed by the reducer.
Event / operation	Precondition	Side effect / next frontier
Seed / propose idea / select candidate	Valid provenance and scope; seed exception only once	Candidate/selected Problem–Idea view, provisional until appropriate judgment
Decompose	Typed complexity diagnosis or authorized proposal; finite child allocation	Induced Problem/Idea nodes; child DAG or split steps; unresolved parent
Refine	Evidence of insufficiency or valid candidate; no weakening	New artifact/contract version; superseded verification stale if affected
Iterate / replan	Evidence or authorized alternative; valid acyclic plan	New revision/branch; invalidate exact dependents; retain old history and independent artifacts
Reserve / dispatch / checkpoint	Ready inputs or permitted draft; nonempty contract; role/effect/budget limits	Pinned attempt, actor, mailbox event; checkpoint sheet queued; review child request possible
Steer / divergence / delegate	Neon owns scope; proposal authorized; valid child and budget	Route message; suspend at boundary; new epoch if contract/plan changes; child owns local scope
Return / integrate	Matching assignment/epoch; valid snapshot; live or historically retained reservation	Record output/evidence; parent awaits integration and own verification; stale result cannot publish
Verify / aggregate	Matching target, contract, evidence and verifier slot	All required qualified accepts → accept; any required reject → reject; missing/uncertain/unqualified → unresolved; empty never passes
Falsify / invalidate	Authorized finding; exact subject version	Reject assumption/idea, block dependent work, cancel obsolete attempts best-effort; preserve observations; same-event accepted dependencies rechecked
Qualify / revoke	Independent seeded or authorized evidence; exact key/version/scope	Add or revoke capability; stale acceptance requiring that slot; independently valid alternative allowed only if contract explicitly permits it
Extract / reuse	New idea references old valid candidate; bounded work	New artifact provenance; independent extraction/integration verification; old branch retained
Settle / cancel / fail / expire	Open reservation or known event identity	Charge once, refund unused escrow, retain evidence; terminal outcome/next candidate
Review / feedback	Scheduled checkpoint or reserve deadline; linked question target	Condensed evidence and explicit unresolved decisions; authorized feedback may update exact targets and trust evidence
At commit recheck pinned references, current dependency acceptances, applicable qualification, epoch, contract and workspace base. A stale completion can be an observation, never accepted work. Revoked judge invalidates required slot, not necessarily the execution; re-evaluate with authorized evidence. If an experiment's finding invalidates its own target assumption, accept the informative experiment only if its experiment contract independently remains valid; never accept a now-invalid dependent implementation. No implicit "all node passes = root done".
6. Search and supervision experiments
Baseline selector: recorded scores from mock Neon plus deterministic legality, review-deadline priority, useful integration/unblock priority, stable tie-break. No hidden semantic intelligence. Derive blocked candidates from explicit typed diagnoses (e.g. complexity, evidence_insufficient, falsified, unqualified, ambiguous_intent, transient, conflict); generate structural proposals through the same bounded agent interface. Direct resolution is allowed where eligible. If a structural proposal itself needs elaboration, use the same problem/idea and child DAG mechanism; no permanent special workflow tier. Use finite fuel + budget and bounded active frames, not an artificial assumption that recursion always succeeds.

Three fake adapters implement the same request/turn/return protocol. Neon proposes plans, spawns/steers children and chooses among candidates; Claude emits candidate artifacts, checkpoints, evidence and return; Codex emits judgments/findings for immutable reviewed snapshots, never changes code. Model parent wake-up on child checkpoints and divergence; parent may perform independent ready work while children wait. Do not equate a logical actor to a live provider call. Mock model call slots are a resource. Generate late, duplicate, contradictory and invalid role messages, wrong scope, misclassified failures, fabricated evidence refs and unqualified confidence. Reject malformed/unauthorized inputs. A syntactically valid but mistaken authorized semantic judgment can still pass; quantify that residual assumption rather than claiming it is preventable by types.
Scripted synthetic worlds (required)
1. S01 Bootstrap: vague intent → research/planning drafts → reversible spike → review queue; no qualified subjective judge. Missing human preference becomes an explicit blocked question, not endless requalification.
2. S02 Direct: trivial task passes seeded deterministic contract in one attempt, no gratuitous decomposition.
3. S03 Nested: complex auth node decomposes; child Neon delegates Claude/Codex; checkpoint triggers review, steering and correction; returns sheet; parent independently integrates/verifies.
4. S04 Fidelity: test passes but Codex abstains; stronger Results Sheet or test-quality subproblem; weak test mutant survives; no acceptance until valid required slots pass.
5. S05 Falsification: spike passes, contradicts architecture assumption; new Spec/DAG; old work stale selectively; preserve independent library and verify extraction/reuse.
6. S06 Strategy: retry/replan same Spec, same logical workspace, stable node history; aggregate outcome fails despite individual accepted nodes.
7. S07 Trust: qualified mock reviewer later contradicted; revoke while another task runs; dependent acceptance stale; evidence retained; reverify or block. No automatic restoration from a different optional accept.
8. S08 Races: two branches same base, one commits, other must integrate; mid-flight contract/plan revision and cancellation; old return, duplicate result and double settle all rejected/no-op.
9. S09 Limits: deep nesting, repeated invalid proposals, impossible objective, tiny budget, deadline and review reserve, no worker slots. No deadlock due solely to waiting parents; halt with explicit reason and evidence.
10. S10 Replay and scale: event trace replay produces same canonical graph, artifact views, actor tree and accounting; restart simulated by folding log and resuming pending effect tokens; run ≥1,000 logical frames with bounded runnable slots. This is synthetic logical scale, not model throughput.
11. S11 Long trajectory (FV09): one synthetic project, a small team-scheduling app, runs from vague intent through research, planning, nested delegation, checkpoint review and steering, a falsifying spike, extraction and reuse, reviewer revocation, a branch race, review deadline and honest halt or acceptance. Target 300–800 events on the final reducer with scripted mocks and per-chapter captions. It is exported as the static replay for the FV09 viewer. The mocks make every semantic choice; the trajectory shows what the core permits and preserves, not what real models would choose.
7. Verification obligations (the properties to actually test)
IDs remain stable across prototype revisions. Tests should run after every accepted or rejected event, not only at end.
ID	Invariant / measurable goal	Required counterexample mutant
I01	All references resolve; idea owns one problem; induced problem retains cause; artifact provenance and represented subjects exist	Drop provenance/target validation
I02	Exactly one workspace and aggregate sheet per logical DAG, one logical sheet per node; per-revision dependencies and global active delegation/actor graph acyclic	Permit self-delegation / cross-DAG cycle
I03	Scoped actor roles; only Neon managed spawn/steer; reviewer read-only; child has one parent and one closure	Allow reviewer write/spawn or duplicate return
I04	Accepted work is supported by nonempty immutable contract and every required applicable verifier; confidence cannot override veto	Empty every, or test pass overrides uncertain/reject
I05	Executor cannot weaken root criteria/required verification or publish draft; only valid authority changes requirements	Remove required slot or allow draft to head
I06	Acceptance is fresh at commit; stale prerequisites, epoch, trust and workspace base cannot publish	Skip commit-time recheck
I07	Falsification/revocation invalidates exactly required dependent acceptances; unaffected evidence stays; experiment success separate from hypothesis truth	Treat successful spike as hypothesis acceptance / ignore revocation
I08	Append-only immutable history; replay deterministic; reject leaves protected state unchanged; event IDs idempotent	Overwrite earlier judgment or process duplicate
I09	Nonnegative compute; spent + free + outstanding disjoint escrow = root initial; child limits and deadlines; reserve protected; settle exactly once	Double spend/refund, subtract parallel wall-time twice
I10	Only authorized verified integration updates accepted snapshot; conflicting writes require new verification	Publish candidate against changed base
I11	Every loop consumes finite fuel or makes a bounded terminal transition; under virtual timeout/completion and finite inputs, runs stop with reason	Zero-cost meta-cycle or unlimited retry
I12	Waiting parents release worker slots; parent cannot close accepted until required child integration/verification; obsolete children do not silently block forever	Retain worker slot while waiting or auto-accept child return
I13	Evidence/projection fidelity: sheet references exact attempt and contract, aggregate judgment has independent evidence, queue created at planning checkpoint and statuses match log	Aggregate by count, omit planned sheet or link wrong snapshot
G01	Feasible scripted fixtures reach their designated outcomes within stated bounds; impossible fixture halts honestly	Always abstain, always halt, or always approve
G02	Reversible exploration creates useful observations without needing all meta judgments qualified	Require all drafts accepted before any experiment
G03	Each growth operation and nested artifact production exercised; prior verified subsolution reusable after branch change	Force all edits to invalidate all history; disable growth
I01–I10/I12–I13 are safety-style obligations (some depend on explicit authority assumptions). I11 is bounded progress under virtual clock/event fairness and enforced fuel, not proof of eventual success. G01–G03 are scenario capability goals, not universal theorems of intelligence. Add coverage assertions to prevent vacuous passes (must reach accepted, rejected, stale, provisional, delegated, reviewed, replanned and terminal states). For trust conflicts, test all required slots with reject/uncertain/unqualified and optional evidence separately.
8. Property-based and formal verification procedure
8.1 Actual TypeScript reducer — mandatory
Use fast-check commands or an explicit generated event sequence; independent small oracle holds ownership/authority/budget/snapshot projections, not duplicated reducer logic. Generate both legal and hostile events, preserve enough valid steps to reach deep states. Check each invariant, oracle comparison and deterministic replay. Include multi-branch races, new version selections, generated actor mailboxes, events for unknown IDs, duplicate IDs and invalid transitions. Shrinking must keep event dependencies meaningful or retain rejection semantics. Persist seed, shrink path, minimal event JSON, pre/post snapshots and failing invariant. Add minimized traces to regression suite. Target baseline ≥2,000 generated sequences, up to 100 events each, plus scripted deep/wide 1,000-frame stress. Measure achieved coverage; counts are research targets, not a statistical safety guarantee. Timebox and report if reduced. Run at least one independent broken variant per I01–I13 (group related mutants if each property demonstrably fails); G goals must fail always-halt/always-accept. Never turn off a property to obtain a passing report.
8.2 Poteto's pstack formal skills — mandatory workflow
Use the upstream Claude Code-adapted pstack source, pin the actual revision and read its adapter/skill instructions in the prototype repo. Do not assume a skill is installed or pretend it ran. After core files and invariant IDs exist, invoke /create-formal-verification-skill for the highest-impact transition subsystem, then for other independent obligations only where warranted. Produce project-local skill(s) with one executable verification command, exact source mapping, bounds/assumptions, witness/failure example and maintenance trigger. Use /statechart to render the formal state transitions or Lean theorem tree, especially shortest model counterexamples; use /maintain-formal-verification-skill after changing covered code, record drift vs. defect and rerun. Preserve findings before fixing code. This design follows the tool-selection, falsification and correspondence discipline in the upstream skills; the skills themselves do not certify the system.

Upstream references (verified during preparation):
- create-formal-verification-skill
- maintain-formal-verification-skill
- statechart
8.3 Formal route — bounded interleaving check first; Lean targeted proof
Default formal check: TLA+ / TLC (the relevant risk is event order). Construct an independent small model with two sibling nodes, dependent node and delegated child; two workers; provisional/accepted snapshot tokens; a required deterministic and revocable semantic slot; finite integer budget (e.g. 6), review reserve (1), bounded attempts and virtual deadline. Model reservation, spawn/return, checkpoint/steer epoch, invalidation, revocation, commit/reject, duplicate delivery, cancellation and termination. Check I02/I04/I06/I07/I09/I10/I11/I12 within declared bounds; add other invariants if representable without distorting the model. Record TLC config, exact states explored, bounds, tool version, status and counterexample. Distinguish intentional terminal states from unexpected deadlock. Use bounded reachability/witnesses to prevent vacuity. Fairness/timeout assumptions must be explicit for progress. Do not assert that bounded TLC proves arbitrary recursion.

Lean 4 experiment: timebox a small pure transition theorem (e.g. reserve/settle preserves nonnegative conservation for arbitrary natural-number budgets, or required-slot acceptance entails every required slot's validity). Define state, transition and invariant independently and prove preservation inductively; use pstack statechart where toolchain supports it. No sorry/`admit`, invented custom axioms or circular premises; inspect theorem statement and axioms. A proof of the abstraction does not prove TypeScript correspondence. Map theorem preconditions to exact reducer functions and replay concrete fixtures; report any missing refinement proof. Lean may replace an optional additional model check, but cannot substitute for untested interleaving behavior or actual reducer PBT. The formal gate needs at least one completed, nonvacuous formal check; if the formal tool is unavailable or theorem unfinished, report the gap and keep this gate incomplete rather than claiming verification. If budget allows, do both.
8.4 Evidence and handoff
One command (e.g. npm run verify) runs deterministic fixtures, properties, mutation checks and selected formal checker via explicit configured adapter; missing tools fail clearly. Separate verify:quick for local iteration. Save version/commit, dependency locks, seeds, counterexamples, formal scope and mapping, command logs and coverage. An independent reviewer checks that properties constrain intended behavior, not just mirror code. If formal model disagrees with reducer, classify model drift, implementation bug, missing requirement or abstraction gap. Resolve by a versioned change and rerun; do not silently weaken an invariant. Carry forward the corrected transition contract, minimal fixtures and verification skill requirements to the parent DAG, not necessarily implementation code.
9. Acceptance Results Sheet and phase gate
The final research Results Sheet must include:
- Every S01–S10 outcome with event trace link; every I01–I13/G01–G03 status with evidence and mutant results; mapping to parent spec T01–T19 (T20 UI/live integration excluded). Trace the S03 checkpoint → review → steering → child return path and S05 falsification → reuse path.
- Actual generated sequence counts, maximum length, branch coverage, stress size, elapsed/compute and failing seeds; independent oracle checks. Formal result separately marked bounded checked, proved within stated abstraction, counterexample, or not run/blocked, including assumptions and correspondence gaps.
- A defect ledger: minimized trace, violated invariant, expected/actual state, root cause, proposed Spec/DAG/contract change, fix version, recheck result. Open issues grouped by safety, bounded progress, semantic effectiveness and external adapter risk.
- The FV09 viewer: an S11 replay whose frames agree with the event log, and a Results tab with the findings, each linked to evidence, plus a brainstorm prompt that questions the parent spec and thesis.
- A single plain-language verdict: GO only if scoped safety obligations pass fixtures/PBT, mutants expose violations, one relevant formal check is completed with no unresolved in-scope counterexamples, and feasible/blocked scenarios behave distinctly. REVISE if a structural flaw appears; BLOCKED/PARTIAL if tool access, assumptions or scope prevent evidence. Thresholds are proposed gates, not results. No automatic claim of production readiness or superiority over bare Claude Code.
10. Deliverable layout and dependency on companion DAG
fv-prototype/
  core/           # schema, selectors, reducer, invariants, projections
  sim/            # virtual clock, actor adapters, world, event driver
  tests/          # scripted worlds, model oracle, properties, mutants, regressions
  formal/         # TLA+ config/model, Lean experiment, source mapping
  .claude/skills/ # project-local formal verification skill(s), if generated
  evidence/       # run manifests, minimized JSON traces, charts, results.md
  viewer/         # static D3 replay viewer: Replay tab (search graph, agent tree, ledger) + Results tab with brainstorm prompt; replay.js exported from S11
Companion DAG IDs FV01–FV09 define procedures and evidence checkpoints. Begin FV01 when parent kernel contract snapshot is available. FV02–FV04 may overlap with independent adapter/dashboard research; FV05 and FV06 run in parallel once their respective inputs are ready. The final parent integrated prototype consumes the FV09 review packet. If the core changes after this experiment, rerun the mapped verification against the new version before relying on it. The prototype is an experiment to learn what must be true, not a commitment to preserve every line of code.
