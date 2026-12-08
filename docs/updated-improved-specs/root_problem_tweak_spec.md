Recursive Scientific Engineering — root project spec v0.5
Status: Research-stage design hypothesis; not implemented or verified. Replaces the root functional spec v0.2. [Functional core v0.5](recursive_scientific_engineering_functional_core_v0.5.md) is normative for the data model, five tool actions, messaging policy, and invariants. The two documents deliberately separate what the product should accomplish from the smallest reusable mechanism that can accomplish it.
1. Root Problem, Idea and definition of success
Problem. A capable coding agent can solve many isolated problems directly, but an ambitious software objective can exceed its ability to keep the big picture in context, manage interacting responsibilities, choose a productive build order, judge completion, and preserve what it learns. Repeated work and scarce human attention can prevent the intended product from compounding.

Idea. Externalize the recursive scientific process into a small graph of Problems, Ideas, Artifacts and Judgments. Maintain persistent Specs, DAGs, Results Sheets and Trust Logs where explicit complexity management is valuable. Let a Neon orchestrator navigate this graph through a small, generic tool surface and software-engineering skills. Let Claude Code realize bounded work, and Codex independently judge it. Let the controller route messages and enforce the legal boundaries within which these agents operate.

Product promise. Given a sufficiently understood intent, progressively realize a working product, discover missing understanding through experimentation, and compound useful implementations, plans, evidence and judgment knowledge. When intent is incomplete, prioritize resolving consequential uncertainty. The system need not know every subproblem or possible plan at initialization.

The root orchestrator remains accountable for the final integrated product, not for generating the maximum number of artifacts or agents. Auxiliary work is justified by how it advances that outcome or establishes useful knowledge about it.
Definition of success for the research prototype
1. A user supplies a root objective; the system produces and iterates its four control artifacts and actual product output, rather than just producing a conversation or static plan.
2. Direct Claude execution resolves sufficiently simple work. Difficult work can be delegated to nested Neon orchestrators, which use exactly the same actions and agent interface at any depth.
3. Independent review and unexpected evidence cause meaningful local revisions, recursive replans, or escalation; accepted work and useful evidence survive compatible changes.
4. A deeply nested local module can compound in its own workspace with its own controls and interface, without inflating the essential architecture. Verified phase changesets can integrate upward into the root product. Explicit essential promotion remains possible but is not a prerequisite for modularity.
5. Research, design and verification of artifacts can themselves recurse. Their accepted findings return via the owning Spec and propagate to the relevant plan, demonstration or implementation without arbitrary sibling writes.
6. The user can observe actual execution through a live dashboard and review consequential evidence/decisions, including whether the system's own review artifacts are useful.
7. Mocked adversarial tests demonstrate the core invariants; a real three-role run demonstrates the behavior. A matched-budget experiment tests whether the architecture actually improves verified task completion/recovery over a conventional coding loop.
The first prototype validates the harness, not a claim of frontier benchmark superiority. It excludes Jev, GEPA, distributed infrastructure, automatic cleanup, general workflow languages and comprehensive production-grade PR automation.
2. Product architecture — the essential components
There are five enduring responsibilities for this project. Keep them as modules, not necessarily processes or services. Each may have its own local subproblems and controls before it deserves a permanent essential node.
```mermaid
flowchart TD
  U[User intent and review] --> N[Neon coordinator and skills]
  N -->|five scoped actions| K[Functional kernel]
  K -->|bounded effects| A[Agent and workspace runtime]
  A -->|results and checkpoints| K
  K -->|review requests| V[Verification adapters]
  V -->|evidence and judgments| K
  K -->|messages + read-only projections| N
  K -->|event stream| UI[Live review dashboard]
  UI -->|explicit user decisions| K
```
C1 — Functional kernel
Problem: keep the scientific and operational graph coherent despite arbitrary agent proposals and event orderings.

Solution: one pure reducer, a legality predicate, and one routing policy. Store four semantic primitives, four control artifact roles and their content/workspace references, stable anchors, needs and return bindings. Maintain one current selected Idea per Problem and explicit local ownership. Compute readiness, current validity and views from recorded state; don't invent semantic judgments. The accepted state can change only through the reducer's validated transitions.

Subproblems: stable identity and pinned evidence; direct vs expanded work; local/essential scope admission; nested plan steps and slices; legal revision and return; dependency freshness; resource accounting and idempotent event handling. These are specified in core §§3–10. Do not implement a separate search algorithm for each artifact or module kind.
C2 — Neon coordination and engineering skills
Problem: select valuable work, communicate enough context and supervise child agents while preserving the root objective.

Solution: each scoped Neon orchestrator holds its Problem/Idea, relevant parent context, current Spec/DAG, available actions and delivered messages. It chooses decompose, realize, review, revise or return. Its engineering knowledge is available through registered skills/tool recipes for research, design, interface definition, planning, vertical slicing, tests, review communication and extraction. These recipes suggest objectives, content kinds, context and contracts; they do not add kernel transitions.

Subproblems: scope-appropriate context projection; criteria for direct execution vs explicit decomposition; research-question selection; milestone design; parent steering; deciding whether a component should be local, retained or essential; how much evidence is worth acquiring. These are policy hypotheses, not functions whose correctness follows from the schema. Begin with simple skills and observe real decisions; do not attempt to encode all of software engineering into a fixed plan generator.
C3 — Agent and workspace runtime
Problem: turn scoped intentions into materializations while retaining supervision, isolation and finite resource bounds.

Solution: a common managed-agent protocol for exactly three roles:
Role	Primary responsibility	Return
Neon (orchestrator)	Own scoped Spec/DAG, direct search, supervise and integrate; recurse through decompose	Accepted or unresolved scoped result, aggregate Results Sheet, evidence
Claude Code (executor)	Directly initialize or improve any artifact/output, implement/test bounded work, report checkpoints/divergence	Candidate commit/output, node Results Sheet evidence and findings
Codex (reviewer; requested Astra configuration)	Independently evaluate exact snapshots/contracts; report concerns without editing implementation	Evidence-linked judgment, findings, optional advisory confidence
Each managed actor has one parent except root. Claude and Codex are leaf actors for this custom harness; their internal model/tool loops are allowed. The runtime exposes start, cooperative continuation/steering, checkpoint, result and cancellation through one adapter surface. Only Neon delegates managed orchestration children; realize/review start leaf work. The parent can continue other legal work or respond to a checkpoint while a child is running. Awaiting parents release worker slots. Use bounded workers and a simple ready queue; no global semantic search ranker.

Workspaces can be separate repositories or normalized subdirectories of one repository. A rolling Idea has an owned realization path and commit-backed artifacts; temporary trials operate in bounded snapshots. Enforce write boundaries, nested ownership, read-only reviewer access, and isolated candidate changes. Each canonical product slice produces a module-tagged PR candidate/changeset, reviewed and integrated into the owning workspace. The root codebase compounds as these are integrated. The first prototype may simulate PRs locally; no external merge authority implied. Precise sandboxing, Git atomicity and provider API/CLI capabilities must be tested, not assumed.
C4 — Verification and review
Problem: distinguish a claimed success from evidence that the intended outcome was achieved, and determine what failed when it was not.

Solution: use a Results Sheet contract for each node/slice and an aggregate sheet for the whole DAG. Tests and Codex reviews operate against pinned criteria and snapshots. A successful experiment may falsify the intended architecture. A reviewer can reject or abstain even if weak tests pass. The Trust Log records the scoped qualifications/policies used for acceptance and their independent evidence. Start with seed policies and deterministic fixtures; avoid self-certified trust and unlimited verification regress. No Jev or GEPA in this prototype.

Subproblems: experiment/acceptance test design; faithful observation; independent checkpoint review; interpretation of findings; review communication; scoped authority and feedback. Design of these artifacts is itself ordinary research/decomposition. Judgment can direct the next search, but only the controller publishes accepted changes. A provisional artifact can be inspected and used for bounded exploration without being represented as established truth.
C5 — Live review and observability dashboard
Problem: make the emerging reasoning, progress and uncertainty understandable enough to supervise and assess the architecture.

Solution: a simple web dashboard driven only by real recorded events/projections. No separate graph or UI state serving as a source of truth. Layout:
┌──────────────────────────────┬──────────────────────────────────┐
│ Results Sheets               │ D3 scientific search graph      │
│                              │                                  │
│ Planned slice / draft        │ Problem → Idea → artifact        │
│ Ready for review             │ Local modules / exploration      │
│ Decision requested           │ Active actors attached to nodes  │
│ Evidence / current status    │      8;1:3u                            │
│                              ├─────────────────┬────────────────┤
│ Select sheet to inspect      │ Event/log trace │ Actor tree     │
│ outcome, criteria, evidence  │ checkpoint      │ Neon           │
│ and question for the user    │ judgment        │ ├ Claude       │
│                              │ revision        │ ├ Codex        │
│                              │ return          │ └ Neon ...     │
└──────────────────────────────┴─────────────────┴────────────────┘
The left half is a real-time Results Sheet queue; create an entry when a reviewable DAG slice is planned, not only after completion. Distinguish planned, collecting, ready, stale, blocked and awaiting-human evidence. Show the exact criterion, experiment/observation, decision needed, and the work that answering it enables. The right upper region uses D3 to visualize the scientific search graph with a toggle/filter for essential/local/exploration views, and active actors mapped to their targets. The lower region exposes a scoped event trace and separate recursion tree of managed agents. A click reveals scope, parent, current plan, materialization, review and return; support collapsing/filtering at scale. Do not suggest access to hidden model chain of thought: display explicit tool events, findings, decisions and artifacts.

Morning review is an ordinary artifact-design problem, not a distinct scheduler. Work backward from the highest-value unresolved decision, arrange a reviewable slice, and materialize the evidence. Human feedback targets the exact Spec/criterion/decision and can provide calibration evidence for future trust. If a question itself is inadequate, explore and improve its design using the same mechanisms.
3. The control artifact lifecycle
Each expanded rolling Idea has four current control identities plus its build output. Their useful revisions accumulate through commits, even if an individual design idea or experiment fails. Artifact content is selected by the motivating problem: a Spec may describe an interface, visual design, test design, research decomposition or implementation architecture. The DAG may plan any of those outputs, including the design of another DAG. The Results Sheet may be a sentence, test suite report, screenshot, review deck or interactive demonstration. The Trust Log may be minimal inherited policy or richer diagnostic evidence.

The same lifecycle applies to all: initialize directly with a bounded Claude attempt when possible; if the current design is not sufficient, decompose its governing Spec; realize and independently review the child; return the useful result; revise the parent; propagate only affected changes; continue. A one-off output need not be retained. A persistent sub-Spec or code module can have further persistent subcomponents and trials. The essential tree is a projection, not the set of all durable workspaces.
Source	Fixed path of influence
Research/design child	Governing Spec element, never an unauthorized parent blob write
Spec revision	Affected DAG nodes and declared interface consumers
DAG revision	Scheduler/readiness; corresponding Results Sheet only if its planned slice/contract changes
Code/experiment/checkpoint	Evidence and judgments to supervisor and affected owner; may motivate Spec, plan, verification or trust revision
Trust revision	Validity of dependent judgments and future acceptance
Local module release	Parent integration and declared consumers; interface changes may require a parent replan
The kernel sends messages and invalidates affected pins. Agents generate the next useful content. A long chain of base cases can return into successive parent Specs and plans and culminate in an integrated root PR. No mandatory extra agents per control and no separate recursive algorithm for artifact design.
4. Research plan — de-risk the architecture, not the demo alone
Retain the earlier principle: each phase is a disposable research prototype; carry forward validated contracts, failure cases, design choices and evidence, not an obligation to reuse its code. These prototypes are themselves an example of the system's scientific process. The root research DAG and functional-core verification pack predate v0.5 and must be mapped to the revised contracts before execution; this document is not a rewrite of those detailed DAGs.
```mermaid
flowchart TD
  A[1. Minimal graph + five tools + message policy]
  B[2. Recursive three-role runtime and supervision]
  C[3. Evidence and nested module/replan behavior]
  D[4. Dashboard projections]
  V[Parallel verification research: mocked core + properties + formal model]
  E[5. Fresh integrated prototype]
  A --> B
  A --> V
  B --> C
  C --> D
  D --> E
  V --> E
```
Phase	Research question / reviewable result
1. Kernel	Can a tiny state model and router express direct execution, design returns, local nested modules, promotion and replan cascades without special engineering branches? Demonstrate traces with fake actors.
2. Runtime	Can Neon supervise live Claude/Codex and nested Neon scopes with bounded resources, cooperative checkpoints, steering, cancellation and return? Verify actual model identifiers, access and supported interaction boundaries.
3. Scientific behavior	Can verified child results revise Specs/plans, produce module slice changesets and meaningful review evidence, while preserving valid work? Test a false hypothesis, uncertain reviewer and late stale child.
4. Visibility	Can actual graph mutations, actor lifecycles and planned-to-completed sheets be observed consistently through the dashboard at useful scale?
Parallel verification	Implement the actual pure kernel with mocked intelligence. Stateful property tests, counterexample replay, mutation tests, bounded TLA+ interleavings; optionally Lean for selected pure invariants. Verify the core, not the mock's scripted intelligence.
5. Integration	Fresh scoped mini-product, real three-role supervised run, live dashboard, at least two nested modules without essential promotion, one evidence-driven cascade and a useful final review.
The synthetic scale test should create and retire 1,000+ managed actors with a bounded worker pool and adversarial event schedules. Real model calls are a separate, smaller measured experiment subject to API budgets/limits. Do not claim thousands of real concurrent model invocations based on simulation. Run the full deterministic core verification branch independently of the real adapter experiments, then incorporate discovered fixes into the fresh integrated prototype.
5. Final Results Sheet and research decisions
The final prototype should demonstrate a modest well-specified software objective, with an actual working implementation and independent acceptance tests. A recurring-task CLI with a session or recurrence module is one possible fixture, not a mandatory product. Include an injected architecture constraint so the initial plan can genuinely fail. Also exercise a review design problem (e.g. improving a confusing evidence view) to demonstrate process decomposition using the same core.

Record: root intent and accepted module interfaces, current DAG/slices, independent tests, a live trace of direct vs delegated work, Codex findings and parent interventions, rejected stale returns, nested module integration, the changed Results Sheet after a replan, budget and simulated/real actor counts, and what the final product actually does. Identify what is unresolved rather than reporting a false complete state.

Compare a conventional agent and this harness using the same implementation model, equal resource limits, independent tests and separate development/held-out tasks. Disclose all additional model calls and engineering costs. Measure task completion, false completion, recovery, wasted work/overhead and value of review. For a no-human benchmark run, freeze the harness and development evidence beforehand, substitute permitted independent tests for live human judgment, and retain blocked/uncertain results where intent cannot be resolved.

Open research risks: quality of decomposition and search choices; incomplete declared dependencies; contract design and reviewer reliability; path isolation and commit atomicity; model availability, cooperative steering and throughput; whether the graph/context overhead earns its cost. The functional core constrains illegal actions and coordinates known relationships. It cannot guarantee that the available legal actions include the best conceivable idea or that Neon chooses it. These are the important empirical questions, not reasons to expand the kernel with hardcoded business workflows.
6. Implementation boundary and success checklist
Keep the initial codebase small: core (pure model, rules, tests), runtime (actor adapters, queue, journal, workspace effects), skills (Neon recipes/tools), review (verification adapter and evidence projection), web (read-only views plus authorized feedback). These modules are suggested responsibility boundaries, not a prescribed directory hierarchy. Avoid services, a database and generalized distributed scheduling until an experiment establishes their necessity.

Before advancing beyond the research prototype, demonstrate that the eight invariant groups and nine behavioral traces in the core spec are testable; that the three-agent supervision and live observability operate on actual recorded state; and that adding a new content kind or engineering heuristic does not require a new kernel action or branch. A failure at any of these gates should produce a Results Sheet and a revised hypothesis, not a larger mandatory architecture.

Root design principle: the intelligence should be free to invent creative combinations of actions within a tiny legal toolbox. The persistent graph and message policy keep those actions aligned, composable and reviewable. Everything else is supporting materialization in pursuit of the actual product.
