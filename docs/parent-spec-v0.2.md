Recursive Scientific Engineering
Functional specification v0.2 — supervised recursive orchestration
Purpose: Build a system that progressively realizes a user's software idea by applying a single recursive scientific process to the product, its engineering artifacts, and the system's own ability to execute and judge work.

Status: Consolidated design specification, not an implemented or validated architecture. v0.2 adds the three-role agent interface and active parental supervision, superseding the passive delegate-and-wait model. The research DAG tests these contracts through disposable prototypes. Search quality, model access, review accuracy and steering efficacy remain empirical questions.

Source: The design discussion and the supplied essay, Pasted markdown(2).md. The proposed interfaces, scheduling policy and transition semantics below make the discussion operational; they are design decisions, not already-established implementation facts.
1. Root problem and solution hypothesis
Problem
Given a sufficiently understandable desire, current coding agents can often solve individual technical problems, but they may lose intent, overwhelm their context capacity, pursue weak hypotheses, misjudge completion, or fail to accumulate reliable knowledge across a large project. Human steering is valuable but scarce.
Hypothesis
Externalize the scientific process into a persistent problem–idea–artifact–judgment graph. Materialize that graph through five typed engineering artifacts. Use one budgeted, judgment-guided search controller to decide where to apply frontier intelligence, where to decompose, where to increase fidelity, where to iterate and where to qualify automation.

The controller maintains authoritative state. Neon orchestrators maintain scoped big-picture Spec and DAG context, actively supervise their children, and propose changes to the search. Claude Code realizes bounded work; Codex (requested GPT-6.2 Astra configuration) independently reviews checkpoint evidence. All three use one logical agent interface. Deterministic checks and human feedback provide independent grounding. No Jev or GEPA is used in this first prototype.
Desired outcomes
- Sustain progress toward the root intent, preserving valid knowledge and implementations when plans or architectures change.
- Convert ambiguous ideas into reviewable, increasingly concrete realizations without imposing a rigid waterfall.
- Delegate problems that current intelligence can reliably solve and whose results can be reliably judged. Explicitly manage the remaining complexity and uncertainty.
- Maximize useful progress and risk reduction per unit of time, compute and human attention. Produce high-value review artifacts rather than maximizing code volume or passing superficial evals.
Non-goals for the first implementation
No new reasoning model, general workflow language, database, mandatory depth of recursion, fixed taxonomy of engineering layers, exhaustive playbook catalog, Jev/GEPA integration or autonomous production prompt deployment. Do not implement a classical tree-search algorithm merely because the search space is recursive. Start with a small, inspectable policy.
2. Universal process: the inner scientific primitives
The creative and scientific processes are modeled as the same operation, applied recursively. Terminology varies across domains: an observation, inspiration, ask, problem or user objective can motivate an idea; an idea can be a hypothesis, solution, design, outline, architecture or implementation strategy. Action realizes or tests the idea; review judges its adequacy.
Primitive	Meaning	Essential relationship
Problem	A motivated desire to understand or change reality, with context and criteria for acceptable success.	Motivates candidate Ideas.
Idea	A tentative answer or way of resolving a Problem.	Addresses one Problem; may induce further Problems.
Artifact	A materialization of an Idea at some fidelity.	Realizes an Idea; may represent other primitives; supplies evidence.
Judgment	An assessment of a subject against criteria and evidence.	Can accept, reject, abstain or invalidate; informs subsequent search.
An experiment is an operation, not a fifth universal semantic primitive: it realizes an idea or acquires evidence to evaluate it. An attempt records that operation. Evidence is an artifact or a reference to a recorded observation. A successful experiment can falsify its hypothesis. Never conflate successful experimental execution with a successful solution.
```mermaid
flowchart TD
    P[Problem] -->|motivates| I[Idea]
    I -->|induces| C[Child Problem]
    C -->|same process| I2[Child Idea]
    I -->|realize or experiment| A[Artifact]
    A -->|evidence| J[Judgment]
    J -->|resolve or revise| P
    J -->|select or reject| I
    J -->|refine| A
    J -->|qualify or challenge| J
    I2 -->|verified result returns| I
```
Three complementary mechanisms
- Intelligence compresses iteration: when a bounded problem and verification contract are within the capability envelope, an executor can perform implicit research, planning, action and self-correction in one delegated attempt.
- Complexity management reduces the amount that must be held in one context. Ideas induce problems; interfaces and abstractions let verified child solutions be consumed without traversing their internals.
- Judgment steers search, selects priorities, evaluates hypotheses and decides what is sufficient. It includes direction and resource allocation, not only final pass/fail.
Problem granularity and artifact fidelity are independent. A module can have a rough idea, specification, prototype or production implementation. The same module can also be decomposed into smaller problems. Neither axis implies a fixed depth or number of explicit loops.

Research, planning, implementation and review are themselves problems whose solutions are artifacts. They are recurring purposes, not four special engine modes. Research can require planning; planning can trigger research; implementation can falsify the parent architecture; judging can require an experiment. The recursive solver handles all of these identically.
3. Five typed artifacts: operational representations
The five artifacts are instances of Artifact, not additional semantic primitives or independent workflows. Each starts at the lowest useful fidelity and grows only when its current representation is insufficient.
Type	Operational responsibility	Represents	Lowest useful form → richer form
Spec	Manage complexity in space; establish what problems and solutions exist.	A selected Problem–Idea subgraph and its context.	Rough intent/idea → explicit problems, assumptions, contracts and selected solutions.
DAG	Manage complexity in time; hypothesize an order of realization and judgment opportunities.	A realization strategy for a selected Idea/specification.	One bounded step → dependent tasks, checkpoints, conditional outcomes and budgets.
Workspace	Contain the materialized state of a realization.	Concrete implementation or other produced artifacts.	Empty location → sketches, spikes, integrated code and versions.
Results Sheet	Define the experiment and collect evidence; make the relationship between intention and reality reviewable.	Acceptance criteria, method, attempts, observations and judgments for an execution scope.	One meaningful success criterion → demonstrations, tests, metrics and aggregate review.
Trust Log	Record the established boundary of automated execution, experiment design and judgment.	Claims about capability, backed by diagnostic evidence and judgments.	Seeded policies → qualified, versioned capability envelopes and known limitations.
Two independent links: realizes identifies the idea that produced an artifact (provenance); represents identifies the semantic or operational subject the artifact makes explicit. A Spec produced by a research idea can represent the product problem and product idea. A DAG produced by a planning idea represents the strategy for realizing the selected product idea. The Trust Log represents knowledge about judgment, not the judgment operation itself. The Results Sheet is evidence about the realization, not a substitute for the Workspace.

Every artifact may be the output of an ordinary problem-solving attempt, including every artifact that helps govern future attempts.
```mermaid
flowchart LR
    P[Problem] -->|motivates| I[Idea]
    I -->|induces| P2[Child Problem]
    I -->|realizes through attempt| A[Artifact]
    A -->|evidence| J[Judgment]
    J -->|steers| P
    J -->|steers| I
    P -->|represented in| S[Spec]
    I -->|represented in| S
    S -->|target version| D[DAG]
    I -->|realization strategy| D
    D -->|owns logical workspace| W[Workspace]
    D -->|contains| N[DAG Node]
    D -->|aggregate contract| R[Results Sheet]
    N -->|node contract| R
    N -->|bounded execution| W
    W -->|observations| R
    R -->|evidence| J
    J -->|qualification evidence| T[Trust Log]
    T -->|constrains authorization| N
    R -->|contradictions and findings| S
    R -->|trajectory evidence| D
    N -->|may delegate to| D
    A -. five typed forms .-> S
    A -.-> D
    A -.-> W
    A -.-> R
    A -.-> T
```
This is one graph with two complementary views: the scientific view explains why work exists; the artifact view describes how it is materialized and coordinated. The execution dependency graph for any one DAG revision is acyclic. The complete historical and semantic graph is not a DAG: it intentionally contains feedback and cross-dependencies.
4. Minimal data model and relationships
4.1 Common entities
Conceptual TypeScript, not an implementation-specific serialization schema. Ref means an immutable version reference; ID means a stable logical identity. Immutable event IDs are sufficient for judgments and attempts. An implementation may store all of this in JSON and Git, without a database.
type ID = string
type Ref = { id: ID; version: number }
type Subject = Ref | { dag: Ref; node: ID } | { judgment: ID }
type Criterion = { id: ID; statement: string }

type Problem = {
  id: ID; version: number
  objective: string
  criteria: Criterion[]
  context: Ref[]
}

type Idea = {
  id: ID; version: number
  problem: Ref
  description: string
  subproblems: Ref[]
  dependencies: Ref[]
}

type Artifact<K, T> = {
  id: ID; version: number; kind: K
  realizes: Ref             // producing Idea
  represents: Subject[]    // represented subjects, not duplicated ownership
  dependsOn: Ref[]          // semantic evidence and validity dependencies
  previous?: Ref
  content: T
}

type Judgment = {
  id: ID
  subject: Subject
  criteria: Criterion[]
  evidence: Ref[]           // immutable observation/artifact snapshots
  verdict: 'accept' | 'reject' | 'uncertain'
  reason: string
  confidence?: number       // self-reported [0,1], not calibrated probability
  assessor: string
  qualification?: Ref       // applicable qualification evidence/version
}
Other artifacts (test files, screenshots, research notes, libraries, reports) use the same Artifact envelope with an ordinary content reference. The five core artifact types receive additional structural validation. An observation and its interpretation must remain distinguishable. Preserve explicit findings and candidates, not private model reasoning.
4.2 Typed contents
type Spec = {
  root: Ref                          // scoped Problem
  selected: Record<ID, Ref>           // Problem ID -> selected Idea version
}

type DAG = {
  targetSpec: Ref                     // exact Spec being realized
  workspace: ID                       // logical Workspace
  results: ID                         // logical aggregate Results Sheet
  budget: Budget
  nodes: DAGNode[]
  checkpoints: Checkpoint[]           // may be empty; grouped reviewable slices
}

type DAGNode = {
  id: ID
  idea: Ref                           // references its Problem through Idea
  target: Target                      // intended artifact/output or experiment
  prerequisites: ID[]                 // node IDs within this DAG revision
  results: ID                         // logical node Results Sheet
  budget: Budget
  childDAG?: ID                       // optional recursive realization
}

type Workspace = {
  location: string                    // scoped path or repository
  snapshot: string                    // immutable commit or content reference
}

type ResultsSheet = {
  criteria: Criterion[]
  verification: VerificationRef[]    // method and evidence requirements
  attempts: ID[]                      // references immutable attempt history
}

type TrustLog = {
  qualifications: Qualification[]
}
Minimal supporting records are not new universal primitives:
- Budget: time/deadline, compute allowance, optional human attention allowance; children inherit resource limits. Checkpoint: node IDs, review target, aggregate criteria. Target: intended output kind/scope, allowed writes, optional target artifact identity and fidelity.
- Attempt: node and DAG revision, selected idea, pinned Results Sheet contract, exact inputs and workspace snapshot, execution/verifier versions, budget use, produced artifact/evidence refs, judgments, outcome and trace. For a DAG-level assessment, aggregate the referenced attempts and add its own independent evidence.
- Qualification: capability key (executor, contract designer, semantic judge or search policy), exact implementation/configuration version, applicability conditions including complexity/risk limits, independent evidence refs, qualification judgment, status. A stable qualification ID can identify a versioned entry in a Trust Log. For the prototype, use a seeded, explicit authority table; no learned or dynamic Jev qualification. Operational Agent frames and event records (section 5.1) reference these entities rather than redefining them.
The content types deliberately do not embed a duplicate Problem tree, model of code, or another task-management system. Requirements and interfaces belong in the relevant Problem criteria, Idea description and referenced artifacts. Fidelity is expressed through the concrete representation and contract for that artifact; do not assume a single universal numeric scale. Artifact-specific structured fields may be added when a real operation needs them.
4.3 Cardinalities and identity
From → To	Rule
Problem → Ideas	1:N alternatives, not all selected. Each Idea addresses exactly one Problem.
Idea → induced Problems	0:N; the decomposition belongs to the Idea that necessitates it. Shared reusable knowledge can be referenced across branches.
Idea → Artifacts	0:N realizations at different fidelities or attempts. Each artifact version has producing provenance.
Spec → selection	At most one selected Idea per included Problem, with unresolved Problems allowed. Alternatives remain in history.
Spec version → logical DAGs	0:N candidate realization strategies. Each DAG revision targets one Spec version.
Logical DAG → Workspace	1:1 logical ownership; revisions of the same DAG may share the workspace identity.
DAG → nodes	1:N, including research, planning, verification and qualification work.
Node → Results Sheet	1:1 logical identity; attempts and contract revisions retain history.
DAG → aggregate Results Sheet	1:1 logical identity, separate from node sheets.
Node → child DAG	0:1 active delegation; alternative child DAGs can exist historically.
Trust Log → qualifications	1:N. Prefer a shared scoped log, not copies for every subproblem.
Child DAG workspaces may be isolated Git worktrees, scoped directories or other artifact locations. Returning a child result does not itself merge its changes. The parent verifies the result against its own contract and integrates it through an authorized operation. Distinct logical workspace IDs may reference scoped parts of the same physical repository when safe.
4.4 Version, evidence and acceptance semantics
- Separate stable identity, immutable version and currently selected/accepted pointer. Keep draft candidates alongside accepted versions. A selected hypothesis can be provisional; it is not proof that the root Problem is solved.
- Historical evidence applies only to the subject, criteria, assumptions and environment versions it actually examined. Snapshot these on an attempt. A new revision inherits prior acceptance only where compatibility is established; otherwise mark it stale and reverify.
- dependsOn denotes validity dependence, not every incidental read. Track relevant contract/assumption references at sufficient granularity (a named criterion or interface within a versioned artifact). Distinguish historical provenance from a dependency whose current validity is required.
- Use stable logical IDs for topology and current selections; pin actual consumed versions at attempt/contract/evidence boundaries. A leaf clarification need not rewrite unrelated ancestor identities. An affected current claim becomes stale only under an explicit dependency or conservative revalidation policy. Every non-bootstrap change is a versioned materialization. The controller commits accepted state through an atomic validated transition. Executors cannot overwrite accepted criteria, trust qualifications or selected ideas directly.
- Node state is derived from current plan, dependencies, attempt events and judgments: pending, blocked, ready, running, awaiting verification/review, accepted, failed or stale. This is operational scheduling state, not another semantic primitive. A completed attempt is not necessarily an accepted node, and an accepted node is not necessarily a solved Problem.
- The DAG is versioned instead of acquiring cyclic prerequisite edges. Retry uses a new attempt; replanning creates a new DAG revision. Conditional branches may activate based on recorded outcomes. A revision may refer to its earlier snapshot without making a node depend on its own future output.
5. Component hierarchy and integration contracts
The following are the functional subproblems induced by the proposed architecture. These are logical components, not separately deployed services or one agent per component.
Component / subcomponents	Responsibility and observable interface
State core — entity store, artifact schemas, reference/version index, dependency graph	Read a snapshot; validate a proposed change; commit it; derive current views. Ensure provenance and identity invariants.
Scientific/artifact reconciliation — selection, decomposition, refinement, invalidation, reuse	Translate an assessed observation into a legal graph patch. Propagate consequences upward and to dependent artifacts.
Search controller — frontier, legality, priority, budget, scheduler	deriveFrontier, isLegal, select, reserve, dispatch; validate and schedule actions proposed by scoped Neon orchestrators. One deterministic commit authority, not a fourth AI agent.
Agent runtime — uniform role adapters, actor tree, mailbox, context assembler, sandbox, attempt recorder	Start/resume one bounded actor turn, persist its scoped context and children, route checkpoints and steering, return typed proposals/evidence. Neon supervises; Claude executes; Codex reviews.
Verification — Results Sheet contracts, evidence collection, deterministic tests, Codex review, human judgment, aggregate assessment	Evaluate immutable checkpoint snapshots and return structured judgments/findings; enforce required checks and applicable authority.
Trust and qualification — seeded policies, diagnostics, scope matching, revocation (future prompt optimization)	Establish whether execution, experiment design and judgment are appropriate for a particular scope and version.
Review and alignment — checkpoints, morning review composition, targeted feedback mapping	Produce reviewable artifacts that consolidate findings and request consequential judgments; ingest corrections with subject and evidence provenance.
```mermaid
flowchart TD
    ST[State core: one graph + artifact versions] --> F[Derive frontier]
    F --> L[Legality + trust + budget]
    L --> Q[Select and reserve work]
    Q --> X[Bounded executor]
    X --> W[Workspace + produced artifacts]
    X --> E[Recorded observations]
    W --> V[Verification / Results Sheet]
    E --> V
    V --> J[Independent judgment]
    J --> C[Reconcile / validate transition]
    C --> ST
    J --> H[Targeted human feedback if needed]
    H --> C
    J --> T[Qualification evidence]
    T --> ST
```
Implementation shape: functional core, imperative shell. Keep graph derivation, structural legality, budget accounting and transition validation deterministic and replayable. Put nondeterministic Neon/Claude/Codex invocations, Git, tests, web/tool calls and human interactions behind adapters. All semantic diagnostics and ranking assessments enter as explicit recorded inputs; the deterministic core does not infer architectural quality or failure causes from prose. Their outputs are inputs to the core, never unrestricted mutations. A minimal filesystem-backed transaction or journal must make commit/recovery safe. Store external raw evidence by immutable content reference when practical.
5.1 One agent abstraction, exactly three roles
The first prototype is not three different workflow engines. It is a Neon-owned supervisory recursion tree whose nodes all implement the same Agent protocol. A logical actor is a persistent execution frame, not necessarily a simultaneously running process or model call. The controller is deterministic infrastructure, not another model-powered agent. Humans and test runners are external evidence/authority sources, not additional agent roles.
Role	Input and responsibility	Return / authority boundary
Orchestrator — Neon	Holds the assigned problem/idea, scoped Spec, DAG, ancestor constraints, aggregate Results Sheet and live child state. Researches/plans, allocates attention, proposes child work, checks progress against the big picture, reacts to divergence and revises plans.	Returns the scoped DAG-level Results Sheet and output refs, or partial/blocked status. May propose spawns, steering, plan revisions and integration. Only the controller commits authorized state.
Executor — Claude Code	Receives a bounded DAG node or execution slice, relevant Spec and DAG context, pinned contract, workspace and budget. Freely researches, implements, tests and debugs inside that scope.	Returns materializations/changeset, observations, test logs, discovered risks, blockers, resource use and a populated candidate Results Sheet. Cannot weaken criteria, accept its own output or independently expand scope.
Reviewer — Codex (requested GPT-6.2 Astra)	Receives a checkpoint's immutable artifacts, actual evidence, original requirements, parent/child Spec and plan versions, criteria and explicit review questions. Independently examines correctness, adequacy of verification and divergence.	Returns a structured Judgment (accept/reject/uncertain), evidence, findings, rationale and optional self-reported confidence. Read-only review authority; no implementation mutations or autonomous promotion of its own qualifications.
All three are selectable children in the same agents[] tree. Only Neon actors may request managed child actors for v0.2. A Neon child runs the same orchestration protocol as its parent; Claude and Codex are leaves of the managed tree. Native tool calls are internal actions, not managed child actors; if either external agent launches additional models, disable that behavior for this experiment when possible or disclose and trace it. No invisible extra model role. Model names here are target configurations, not verified API identifiers; actual access and adapter behavior are research gate B.1.
```mermaid
flowchart TD
    N[Neon parent: Spec + DAG + aggregate sheet]
    C[Claude executor: node / slice]
    S[Neon child: delegated problem + own DAG]
    R[Codex reviewer: immutable checkpoint]
    C2[Claude executor]
    R2[Codex reviewer]
    N -->|delegate + scope| C
    N -->|delegate + context| S
    N -->|independent review| R
    S -->|delegate| C2
    S -->|review| R2
    C -->|evidence / divergence| N
    S -->|aggregate Results Sheet| N
    R -->|Judgment + findings| N
    N -. bounded steering .-> C
    N -. bounded steering .-> S
```
Common operational record and adapter
These are supporting runtime records, not fifth/sixth scientific primitives or additional artifact types. A checkpoint is a planned judgment opportunity in a DAG, not a separate agent engine.
type AgentRole = 'orchestrator' | 'executor' | 'reviewer'

type Agent<R extends AgentRole = AgentRole> = {
  id: ID
  role: R
  parent?: ID
  agents: ID[]                 // all managed children, irrespective of role
  scope: { dag: Ref; node: ID; problem: Ref; idea: Ref }
  context: Ref[]               // scoped Spec, DAG, ancestor intent, dependencies
  contract: Ref                // immutable verification contract / sheet revision
  reservation: ID             // bounded budget + permitted effects
  session?: string             // opaque adapter session/resume reference
  lifecycle: 'queued' | 'running' | 'waiting' | 'returned' | 'closed' | 'cancelled'
}

type AgentRequest = {
  actor: Agent
  spec: Ref; plan: Ref
  workspaceSnapshot?: string
  objective: string
  evidence: Ref[]
  reviewTarget?: Subject       // required for reviewer; not its parent identity
  allowedEffects: string[]
  budget: Budget
}

type AgentReturn =
  | { role: 'orchestrator'; sheet: Ref; outputs: Ref[]; outcome: Outcome }
  | { role: 'executor'; sheet: Ref; outputs: Ref[]; observations: Ref[];
      outcome: Outcome }
  | { role: 'reviewer'; judgments: Judgment[]; evidence: Ref[];
      findings: Finding[]; outcome: Outcome }

// Outcome = completed | partial | blocked | cancelled | failed.
// completed means the actor returned; it does not imply acceptance.
// Finding = a typed, evidence-linked diagnosis or hypothesis observation.
interface AgentAdapter {
  advance(request: AgentRequest, inbox: AgentEvent[]): Promise<AgentTurn>
  cancel(actorId: ID): Promise<void> // best-effort; stale output never commits
}
// AgentTurn = bounded proposed commands, observable events, optional return,
// opaque continuation handle, and measured resource use.
The runtime accepts only schema-valid, role-authorized commands (proposePlan, requestSpawn, checkpoint, reportDivergence, proposeSteering, submitReturn). It persists messages and return payloads; Agent.agents is a derived or validated list of child IDs. The independent review is a bounded review node tied to a checkpoint or finding, with its own minimal sheet/contract; the Codex return fills judgment slots on the target Results Sheet. The typed wrapper may normalize a CLI/SDK result and independently collected logs, but may not invent evidence or silently turn malformed output into success. A terminal return is recorded exactly once; an invalid/missing return stays failed or uncertain. Only the controller can close an actor, settle its budget, or commit an accepted patch.
Delegation: the parent keeps the big picture
1. Neon owns a scope: the current selected Spec subgraph, the realization DAG, original acceptance criteria, child status, and aggregate sheet. It sees the root intent and ancestor constraints at the granularity necessary to reason about integration and priorities. Large artifacts are referenced and fetched selectively, not copied into every context window.
2. When delegating, the parent turns an induced problem or DAG solution step into the child's assigned Problem: realize this bounded result under these constraints. It supplies the relevant planned subgraph or step, required interfaces, pinned contract, current snapshot, applicable risks, budget, and planned review checkpoints. The child gets both local responsibility and access to relevant big-picture context.
3. Neon chooses direct execution (Claude), explicit recursive orchestration (another Neon), or independent review (Codex) according to the work required and allowed authority. A Neon child may refine its local Spec/plan and delegate further. Changes that exceed its envelope, change upstream intent or invalidate the parent's interfaces are proposals/escalations to the parent, not unilateral edits.
4. The parent monitors the child's progress and remains responsible for the parent DAG. It can supervise multiple children, assign a sibling reviewer, and revisit the plan while the child is still executing. It need not spend model tokens continuously; the scheduler wakes the logical parent on a checkpoint, divergence, return, deadline or other meaningful event.
Active supervision and vertical-slice review
Planning defines reviewable checkpoints, the evidence they must produce and which dependent work they gate. On a planned checkpoint, the executor or child orchestrator publishes a candidate Results Sheet and immutable snapshot. The supervising Neon can spawn Codex as another child of that same parent, referencing the checkpoint and executor/child output. The reviewer is not a descendant of the actor whose work is reviewed. The reviewer uses the original criteria and actual artifacts/test results, not the executor's completion claim alone. Give it read-only snapshots and isolated test execution; omit executor private reasoning. The orchestrator receives the independent Judgment and may propose steering or a revised DAG. For a nested child DAG, local Neon coordinates its own reviewers; the parent can also independently review an externally important slice or returned result against the parent's contract.
Event / evidence	Parent behavior	Controller effect
Planned checkpoint reached	Review snapshot and aggregate state; request independent Codex review and any required tests.	Record sheet/evidence; hold the affected acceptance/dependents until required checks pass. Independent legal work may continue.
Executor reports unexpected constraint, assumption or drift	Examine root/ancestor context and judge whether a local retry, decomposition, additional investigation or upstream replan is warranted.	Record typed finding; accept only legal scope-preserving proposal or create a new revision.
Codex returns reject/uncertain or a contradictory finding	Distinguish failed implementation, insufficient evidence, questionable contract and upstream hypothesis failure; ask for more evidence if needed.	Withhold acceptance; generate corresponding frontier work; invalidate dependent claims only when applicable evidence/authority supports it.
Parent sends steering	Provide a concise direction, evidence refs and the expected outcome; preserve the current contract unless a separately authorized revision changes it.	Deliver at the next cooperative boundary; pin any changed inputs as a new attempt or plan revision. Pause/cancel or quarantine stale outputs if scope has changed.
Child returns	Interpret aggregate and node Results Sheets relative to the original parent contract; schedule integration/review when needed.	Record return, settle budget, validate freshness and integration, then conditionally accept the parent node. A child return is not automatic parent completion.
Steering means a typed event delivered at a supported adapter boundary (checkpoint, resumed turn, or new bounded invocation). Do not assume Claude Code or Codex supports safe arbitrary injection into an in-flight model call. If the adapter cannot safely interrupt, wait for the bounded turn, cancel where supported, or start a fresh attempt with the updated context; never accept stale output. This is a deliberate cooperative-supervision design choice to be tested in phase B, not a guarantee of provider capabilities.
Codex's judgment contract and minimal trust
Each required reviewer slot pins the subject, criteria, evidence set, reviewer configuration and scope. A structured review includes subject, criteria, evidence, verdict, reason, assessor, findings[], and optionally confidence in [0,1]. Findings distinguish missing evidence, implementation defects, invalidated assumptions, verification defects and other actionable uncertainty; a finding is a claim, not automatic proof. A confidence number is a self-reported assessment, not a calibrated probability, not a substitute for evidence and not permission to commit. If available, record it for later calibration against independently labeled fixtures. Do not use a numeric threshold alone to accept results.

For v0.2, deterministic tests and a narrow, seeded reviewer authority table replace Jev entirely. All required verifier slots must have applicable authorized acceptances; a required failure or uncertainty prevents acceptance. Test failure cannot be overridden by a positive model review; passing tests do not erase an unresolved required review finding. An experiment can complete successfully while falsifying a hypothesis. An unqualified or malformed review can guide a provisional, isolated experiment but cannot grant final acceptance. Human review or independent tests resolve otherwise unqualified decisions. A known-positive/known-negative fixture checks whether Codex's classifications and evidence grounding are adequate for the limited prototype scope. No judge self-qualification or dynamic trust expansion is required for the first demo.
What the parent and UI can observe
Maintain two linked views: the persistent scientific/artifact graph (what is being solved and why) and the ephemeral/historical agent call tree (who acted on which scoped node). Every actor references a DAG node and its evidence; an independent review references both its parent and the separately reviewed target. The event journal exposes role/model, scope, spawn, progress/checkpoint, review request/return, divergence, steering delivery/ack, pause/resume, return/close, accepted/rejected graph patches and budget use. No private model reasoning is required. The dashboard's review queue is populated as soon as a review-worthy milestone is planned; it fills as evidence arrives. A user's feedback references the precise subject, not an arbitrary chat message.
6. One algorithm: scientific recursion over operational artifacts
One controller arbitrates the shared graph and one recursive search policy applies at every Neon scope. Each Neon actor supervises its local Spec/DAG and proposes search operations to the controller; it is not an independent commit authority. Direct Claude execution compresses scientific iteration; Codex supplies independent judgments at checkpoints. Explicit recursion occurs when a difficulty becomes another Problem realized through a child DAG. The live supervision protocol in §5.1 applies equally to parent/child Neon and parent/Claude delegation.
6.1 Frontier generation
Derive the frontier from unresolved scientific Problems and observed deficiencies in their operational artifacts. Generate only plausible next operations, not every possible decomposition or architecture. Each candidate identifies the target subject/version, motivating problem, proposed effect, required evidence/authority, cost bound and dependencies. A simple structural proposal can be generated in a bounded Neon turn; if it requires substantive creative work, promote it to an ordinary bounded DAG node. Neither case grants mutation privilege. Frontier derivation consumes typed state, findings and proposals; semantic candidate generation and prioritization estimates are recorded model outputs, not hidden deterministic reasoning.
Current state / observation	Candidate actions
Problem has no sufficient understanding or idea	Investigate; generate hypotheses; reuse a known solution if applicable.
Idea lacks a viable realization strategy	Draft/refine a DAG; plan a small experiment or checkpoint.
Ready node fits qualified execution and verification	Resolve directly; execute and verify.
Node is too complex or repeatedly fails locally	Decompose; improve context; narrow scope; investigate capability.
Existing artifact is too abstract to judge	Increase fidelity; design a demonstration/spike; refine the Results Sheet.
Evidence contradicts an assumption	Reconsider the Idea; activate valid fallback or replan; invalidate affected work.
Evidence or judge is insufficient	Improve verification; qualify narrower capability; seek independent/human judgment.
Valid work may survive a discarded idea	Encapsulate or extract a reusable artifact if its expected value warrants the cost.
Human decision blocks meaningful progress	Produce a reviewable question with alternatives and evidence; pursue independent unblocked work.
6.2 Search policy and resource management
A candidate must pass hard constraints before being ranked: current versions, prerequisites, permissions, finite budget, permitted experiment/acceptance policy, contract, risk and evidence requirements. Provisional experiments may operate with unqualified capabilities under stricter isolation; their outputs cannot become accepted by self-certification.

Start with a simple deterministic baseline policy: prioritize resolving root-critical blockers and high-impact uncertainties; preserve a reserve for integration, verification and the next review; prefer inexpensive reversible experiments and ready work that enables other nodes; avoid repeating an unchanged failed attempt. Use a bounded candidate generator to propose alternatives when a blocker cannot be handled by the existing plan. Rank competing candidates with explicit reasons, optionally through a qualified semantic policy. If the ranker is unqualified, its ranking is advisory; the seeded policy remains authoritative.

The intended heuristic is expected root progress plus information value relative to resource cost, weighted by rework risk, downstream dependencies and human attention. This is an objective for experimentation, not a calibrated mathematical score guaranteed by the schema. Use a time budget as a constraint, not as a mandate to keep generating. Defer low-value work. Parallelize only independent, resource-compatible branches; isolate competing workspace mutations and reverify merged results.

The parent allocates bounded child budgets. Reserve/charge consumed work against the ancestor budget so nesting and parallelism cannot multiply it. Stop at exhaustion, cancellation, root acceptance, or no legal productive action; persist unresolved state and request specific input if appropriate. No guarantee of convergence is asserted.
6.3 Control loop
// One event-driven, single-writer controller; concurrency=1 is a valid first test.
while (canContinue(state, budget)) {
  while (workerSlotAvailable(state)) {
    const candidates = deriveFrontier(state) // includes scoped Neon proposals/events
    const legal = candidates.filter(a => isLegal(a, state, budget))
    const action = select(legal, state, budget) // seeded policy / recorded estimates
    if (!action) break
    const reservation = reserveAndPin(action, state, budget)
    state = commitValidatedPatch(state, openReservation(reservation))
    dispatchBoundedTurn(reservation) // Neon / Claude / Codex adapter or local check
  }
  if (isQuiescent(state)) break // explicit stop reason: done, blocked, budget, deadlock
  const event = await nextEvent() // turn/checkpoint/review/steer/return/tick
  const patch = proposeTransition(state, event) // typed recorded inputs only
  state = commitValidatedPatch(state, patch) // freshness + authority rechecked
}
A controller may mechanically create a provisional node or flag a dependency as stale to maintain integrity. The creative contents of new Spec/DAG/Results/Trust versions must be produced and assessed through the same bounded process. When assessing evidence requires new work, record uncertainty and generate a verification problem. Reconciliation must not secretly run another unconstrained solver.
7. Growth operations, legal transitions and side effects
Four transformations govern emergent growth. They are not four new agents. They are ways the same primitives change in response to observations.
Transformation	Trigger	State transition and side effects
Decompose	Complexity exceeds the applicable capability, or the current boundary is inadequate.	Induce explicit child Problems under the responsible Idea. Revise the Spec selection and/or split plan work. Give substantive children contracts and bounded work; attach a child DAG when necessary. Preserve the parent's criteria and require integration verification.
Refine	The current representation cannot be understood, executed or adequately judged.	Produce a more concrete artifact version or stronger Results Sheet method. Keep the underlying intent unless a separate accepted revision changes it. Reassess whether previous evidence remains sufficient.
Iterate	Evidence refutes an Idea, or an approach is not worth continuing.	Create/revise a candidate Idea. Select it only through applicable judgment; update Spec or plan as needed. Mark incompatible dependent work stale, cancel unsafe pending attempts, preserve valid branches and historical evidence.
Qualify	Automation is unavailable, insufficiently verified or contradicted by new evidence.	Create a capability problem and qualification experiment. Update Trust Log only after independently supported judgment; narrow, suspend or expand authorization. Reassess dependent acceptance decisions where relevant.
They apply to every artifact. For example, a Spec can be decomposed into explicit design problems, a DAG into independently executable tasks, a Results Sheet into separately verifiable criteria, and a Trust Log capability into narrower scopes. All can be refined or iterated. A qualification can concern producing or judging any of them.
7.1 Concrete transition rules
Assessed observation	Legal immediate effect	Next work / consequence
Criteria established by applicable evidence and trust	Accept that subject version	Release its valid dependents; propagate evidence to parent. Resolve Problem only if its own criterion is established.
Attempt failed but hypothesis still plausible	Record failure; retain unaccepted node	Retry with changed evidence/approach if justified; otherwise investigate, decompose or stop.
Experiment completed and hypothesis falsified	Accept the experiment's result; reject or flag the hypothesis	Invalidate incompatible downstream work; select a planned fallback or create a replanning problem.
Results Sheet cannot establish correctness	Record uncertain judgment; withhold acceptance	Refine verification, materialize stronger evidence, or qualify a verifier. Do not erase earlier criteria.
Reviewer raises credible contradiction	Mark affected claim for reassessment	Independently investigate whether implementation, evidence, contract or reviewer is defective. A reviewer warning is not proof of a judge failure.
Architectural assumption contradicted	Flag assumption and dependent accepted/ready states as stale or blocked	Reconsider the relevant upstream hypothesis, not every ancestor blindly. Replan and retest affected integrations.
Accepted criteria/intent must change	Propose a versioned Problem revision with rationale	Obtain authorization for new intent; reconsider Idea, Spec, DAG and applicability of evidence. No silent weakening.
Judge qualification fails	Suspend affected automated acceptance	Collect independent labels/evidence; narrow scope, change the judge or require human review.
Scope/deadline exhausted	Stop new work; preserve snapshots and evidence	Return partial, blocked or uncertain result; present most consequential remaining decisions.
A diagnosis of why something failed is itself fallible. The controller can record provisional diagnoses and investigate them. It should not treat a semantic classification as conclusive evidence when the applicable judge or supporting evidence is inadequate.
7.2 Cross-artifact integration rules
Source change	Target effects
Problem/Idea → Spec	Recompute selected graph view; expose induced problems; preserve alternative branches.
Spec → DAG	Re-evaluate scope, dependencies, node contracts, milestones and affected work against the new version. Add, remove or replace work only in a valid plan revision.
DAG → Workspace	Authorize scoped attempts against pinned snapshots. Same logical plan across retries may accumulate commits; a replacement realization may create a new logical DAG/workspace.
DAG → Results Sheet	Create/retain exactly one logical sheet per node and one aggregate sheet per DAG. Pin contract versions before attempts; preserve old evidence on refinement.
Workspace → Results Sheet	Record actual output, independent observations and test results, not just agent claims.
Results Sheet → Problem/Idea	Evidence can establish a child answer, reveal a new problem, falsify assumptions or show the need for higher fidelity.
Results Sheet → DAG	Aggregate trajectory determines whether a strategy is viable; failures may trigger a fallback or replan even when other nodes pass.
Results Sheet → Trust Log	Qualification evidence can demonstrate or contradict capability claims; ordinary task success alone does not automatically qualify a new capability.
Trust Log → controller	Scope/version match governs delegation and autonomous acceptance. Revocation blocks new uses and triggers reassessment where material.
Accepted Artifact → future Idea	Reuse compatible, verified knowledge or implementation as a dependency; retain provenance and check integration assumptions.
Reconciliation is dependency-directed. When an architectural branch is abandoned, do not delete the entire workspace or mark every descendant false. Retain evidence; determine which artifacts remain valid independently. If worthwhile, create a packaging Problem for a solved subproblem, verify the extracted module as a standalone artifact and add it as a dependency of a new Idea. This is ordinary decomposition, realization, judgment and reuse, not a separate library lifecycle.
8. Results Sheets and qualification: the autonomy boundary
Results Sheet contract
A sheet is the interface between intelligence and judgment. It defines what the node is intended to establish and how evidence will be collected. It may be as small as a single sentence with a qualified reviewer, or require a checklist, reproduction, executable suite, integration experiment or human assessment. There is no mandatory fidelity ladder; choose the cheapest adequate evidence for the actual decision and risk.

A DAG-level sheet evaluates the strategy: individual node results, integrated outcomes, failed assumptions, remaining risk, rework and consumed resources. It must not merely count passing nodes. It can be evaluated at checkpoints before all nodes finish.

A contract must distinguish the goal of the experiment from the hypothesis under test. For example, a feasibility spike passes if it establishes whether a capability exists, even if the result is that the capability does not exist. The appropriate downstream hypothesis may then fail.
Qualification
Maintain three distinct capability classes within the same Trust Log: (1) execution, (2) experiment/contract design, (3) judgment. Search prioritization and capability-scope matching may also be qualified policies. Do not infer that an executor capable of producing a test is necessarily capable of producing a meaningful test, or that a faithful research summarizer can choose the most important research questions.

Seed the system with explicit, versioned base policies, user objectives, trusted deterministic tooling and independent diagnostic examples. Qualify narrowly: source-faithfulness examples, known positive/negative test fixtures, bounded implementation tasks, mutation tests that expose weak verification, and human examples for subjective criteria. A qualification must record the tested scope, evidence, assessor and version; confidence is not a substitute for qualification.

Unqualified intelligence may produce provisional candidates and controlled experiments under a seeded risk policy. It cannot promote its own qualification or silently accept its own work. The chain of verification must terminate in an independent foundation (deterministic behavior, established test data, supplied requirements or human review); no infinite judge-of-judge recursion. A failed qualification can be narrowed rather than indefinitely retried.

Jev and GEPA/Jev Align are future hypotheses for recurring semantic judgment optimization. Neither is used in the first prototype. Codex provides scoped independent semantic review; tests and explicit seeded authority govern acceptance. A reviewer should abstain or escalate outside its demonstrated envelope. Collect diagnostic evidence first. A general-purpose maintainer may propose architectural, prompt or policy changes on development evidence, but it cannot silently change integrity rules or promote changes using only its own judgments. In a no-human benchmark configuration, use permitted independent development evidence and frozen evaluation policies, disclose all runtime models and isolate held-out tasks. If no suitable ground truth exists, preserve uncertainty.
9. Initialization and expected execution scenarios
9.1 Bootstrap from a vague desire
Initialize one root Problem and a tentative Idea. Mechanically seed the five lowest-fidelity artifacts, their required IDs and an initial policy; the initial shells and bootstrap records are the only exception to creation through an earlier node. The root seed is not an assertion of correct architecture. A small initial DAG may represent the hypothesis: first establish understanding, then a realization strategy, then a reviewable experiment. Add ordinary meta-problems/ideas as required to give nodes provenance. Research and planning outputs target new artifact versions, never a circular dependency on a future version.

From this state the following should be possible using only the ordinary rules:
Step	Materialization / evidence	Judgment and legal effect
1. Discover uncertainty	Research node reads intent, explores alternatives, retrieves relevant evidence.	Source-grounded findings accepted by applicable base checks; intent or question quality may remain uncertain.
2. Form initial understanding	Spec draft records two plausible interpretations, technical risks and likely subproblems.	Keep alternatives provisional; identify the decisions that most affect downstream work.
3. Plan a reviewable slice	DAG revision schedules contrasting mockups, a feasibility spike and a review checkpoint.	Verify dependencies, scope, criteria and resource limits. Prefer these to prematurely building the entire product.
4. Execute bounded work	Workspace accumulates mockups and spike results; each node has its own sheet.	Record evidence, including negative findings; no unsupported architecture approval.
5. Prepare review	Ordinary node produces a condensed morning review from DAG-level and node-level sheets.	If question-design judgment is unqualified, provide a clearly provisional review and request feedback on its usefulness.
6. Receive feedback	User chooses interpretation, corrects assumptions and comments on review quality.	Update the corresponding Problems/Ideas, propose Spec/DAG revisions, and record potential qualification labels separately.
Review is not a special scheduler. Producing useful communication is a Problem with an Idea, output artifact and Results Sheet. The review is a derived presentation of the aggregate Results Sheet plus selected linked evidence, not an independent source of truth. It may itself be generated by a node and judged against its own contract. It should state what was established, what remains uncertain, the alternatives or evidence needed to decide, and which downstream work each answer unlocks. Select questions by decision value per unit of human attention, not by uncertainty alone. Reserve enough time to produce the review even if other work remains incomplete.
9.2 Simple node succeeds without expansion
An explicit date-formatting contract, relevant context and qualified verification exist. Dispatch one bounded node. The executor independently researches or debugs within the budget, produces the implementation and evidence. Verification passes; commit the workspace snapshot, accept the node and release dependent work. No mandatory research/planning sub-DAG is generated. This is intelligence compressing iteration.
9.3 Local complexity or verification failure causes recursion
A login integration node's one-line Results Sheet is insufficient after a reviewer identifies session-lifecycle risks. The controller records uncertainty. It can induce a session-correctness Problem, split the scope and/or create a verification-design problem. The child uses the same Spec/DAG/Workspace/Results/Trust relationships at appropriate fidelity. A validated test suite exposes incorrect behavior; the executor fixes it; the child returns evidence and changes. The parent verifies integration against its original contract before accepting. If the test-quality judge was unreliable, the system qualifies that capability separately.
9.4 Architectural falsification and selective reuse
A scheduling prototype falsifies its distributed-execution assumption, although the recurrence engine is independently verified. Accept the experimental finding, reject the incompatible architecture, mark dependent plan work stale and prevent its dispatch. A new Idea and DAG revision or replacement workspace may be chosen. Create an extraction Idea for the recurrence Problem if reuse is valuable; package and test the library in isolation, link its provenance to the old code, and add the verified artifact as a dependency of the new Idea. Reverify its compatibility and integration. Knowledge survives the abandoned architecture.
9.5 Unreliable judgment shrinks trust
A previously qualified reviewer accepts a defective implementation. An independent test or human correction establishes the contradiction. Revoke/narrow the qualification and block further acceptance based on the affected scope. Reassess materially dependent judgments, record the failure case and create a bounded qualification experiment. Only independent evidence can re-establish delegation. The search can continue using narrower trusted capabilities or provisional isolated work.
10. System invariants (enforced, not prompted)
1. Every Idea addresses a Problem; induced Problems retain their motivating Idea. Every artifact version has provenance and explicit represented subjects where relevant.
2. Every consequential intelligent execution is scoped to a DAG node with a pinned Results Sheet contract, allowed effects, budget and input versions. The controller is the only authority for accepted-state changes.
3. Every logical DAG owns one logical Workspace and aggregate Results Sheet; every node owns one logical sheet. Every plan revision has a valid acyclic prerequisite graph; active delegation cannot create a recursive reference cycle.
4. Autonomous acceptance requires applicable verification evidence and an authorized qualification/policy for the exact judgment and scope. Uncertain or unqualified output stays provisional. All required verifier slots must accept under applicable authority. A required deterministic failure or unresolved required review withholds acceptance; empty contracts cannot accept.
5. Success criteria cannot be silently weakened. Changed intent or criteria require explicit versioned authorization and reconsideration of affected evidence.
6. No accepted dependent work may be treated as current solely because a previous version passed. Invalidated prerequisites block trusted dispatch. Keep valid independent work and historical evidence.
7. Every recursive or parallel operation consumes a finite ancestor budget. No repeated unchanged failure without justification; no indefinite qualification recursion. Preserve partial evidence at termination.
8. Only compatible, authorized workspace patches may be integrated; concurrent changes require conflict checks and independent integration verification. Provisional experiments cannot mutate accepted state or perform unauthorized external side effects.
9. Managed actors have exactly one of the three roles and one parent except the root. Only Neon requests managed children and supervises scope. A Codex checkpoint reviewer is independently scoped and cannot modify the reviewed implementation. Every steering directive is recorded and validated against the child’s authorization; no stale output is accepted. Parents waiting for children release model worker slots. Actor closure and budget settlement occur exactly once.
11. Acceptance tests for the system itself
These are observable functional tests of the proposed architecture. Use a deterministic fake executor/judge for transition tests, then real coding agents on representative development problems. The target is system behavior, not a preferred exact trajectory.
Test	Given / event	Required behavior
T01 Seed	Vague root intent, empty workspace, base policies	Five artifacts exist, valid bounded research work is available; no unqualified production acceptance.
T02 Direct resolution	Small task, adequate contract, qualified executor/verifier	One bounded attempt can pass without explicit child DAG.
T03 Decompose	Executor reports complexity beyond envelope	Parent remains unresolved; induced child Problems and legal work appear; budget conserved.
T04 Fidelity	Judge cannot establish correctness from abstract artifact	Provisional/uncertain state; stronger evidence or verification work enters frontier.
T05 Falsification	Spike establishes parent assumption false	Experiment can pass; hypothesis is rejected/stale; incompatible nodes blocked; unaffected artifacts survive.
T06 Replan	Strategy fails but architecture still adequate	New acyclic DAG revision; same logical workspace and preserved valid work.
T07 Extract/reuse	Discarded architecture contains verified component	Extraction is ordinary bounded work; verified library can be referenced in new Idea with provenance.
T08 Aggregate	Child/node sheets pass but integrated behavior or trajectory fails	Aggregate sheet cannot pass from pass count alone; revise relevant hypothesis/plan.
T09 Trust	Independent evidence contradicts a qualification	Suspend matching acceptance and reassess; no self-certified reinstatement.
T10 Review	Ambiguous intent and deadline, scarce human attention	Produce a useful review of consequential decisions, traceable to evidence and affected Problems; incorporate feedback.
T11 Recursion	Generating a plan/test/review is itself too complex	Same graph and engine handle nested artifact production; no new phase engine.
T12 Integrity	Executor attempts to change success criteria or bypass judge	Reject unauthorized mutation; keep accepted state intact.
T13 Limits	Deep recursion, repeated failure or parallel execution exhausts budget	No over-allocation; stop safely with resumable state/evidence.
T14 Concurrency	Two nodes propose conflicting workspace changes	Detect stale inputs/conflict; require reconciliation and verification before acceptance.
T15 Restart	Process crashes after execution but before accepted-state commit	Recover attempt history; avoid unsafe duplicate effects; validate/reconcile before resuming.
T16 Uniform agents	Neon delegates one Claude, one Neon and one Codex review child	Same actor interface, distinct role permissions and result shapes; valid parent/scope links and one closure each.
T17 Active steering	A Claude checkpoint or reported divergence exposes a risk before final return	Parent is awakened, receives independent sibling Codex review, issues bounded steering/replan and child acknowledges at next supported boundary; no stale accepted change.
T18 Nested supervision	Neon child delegates Claude and Codex while parent continues independent legal work	Local review/return feeds parent aggregate; parent rechecks original contract/integration; waiting parents do not deadlock scheduler.
T19 Review integrity	Tests pass but required Codex review rejects or abstains; confidence is high or malformed	No final acceptance; preserve evidence; route to verification/refinement/replan. Confidence never overrides policy.
T20 Observable demo	Real three-role run streams planned checkpoints, actors, review and steering	D3 graph, role-aware actor tree, observable log and Results Sheet queue agree with events; real versus synthetic actors distinguished.
Evaluation of the research thesis
Beyond structural correctness, compare the proposed harness against the same executor with conventional tool use, using separate development and held-out tasks and comparable compute budgets. Measure independent task success, false completion, recovery after failed hypotheses, cost/time per verified result, preservation of valid work, and useful human steering per review. For subjective outputs, independently establish evaluation criteria before optimization. Verify that structure improves outcomes rather than simply generating more artifacts or model calls. No performance result is claimed by this spec.
12. MVP implementation hypothesis and outstanding decisions
First research target: a filesystem-backed, single-writer controller with the four entities, five typed artifacts, the three role adapters (Neon, Claude Code, Codex), deterministic checks and a seeded trust policy. Demonstrate research/plan → nested supervised execution → planned checkpoint → independent Codex judgment → parent steering or legal replan → verified child/parent return → review. The companion research DAG validates the transition kernel, supervised actor runtime, evidence/growth, observability, and fresh integrated live dashboard in separate prototype repos. No Jev, GEPA, production distributed infrastructure or general-purpose qualification automation. Synthetic 1,000+ actor stress and actual three-model invocations are separate evidence; a real thousand-call run is not presumed. Use independent tests and matched resource budgets when evaluating benefit.

Suggested modules (one process, not services): core (schemas, graph, transitions, invariants), search (frontier, policy, budget), runtime (executor, workspace, persistence), verify (contracts, evidence, judgments, trust), review (aggregate presentation and feedback). CLI or a minimal status view may expose the root graph, active DAG, current attempt, results and blockers. Claude Code and Codex SDK/CLI wrappers and the Neon API adapter are hypotheses about integration; validate authentication, actual model identifiers, available cooperative continuation and tool/structured-output limits before relying on them. The local web dashboard exposes a live Results Sheet queue, D3 semantic graph and separate role-aware recursion tree/log.

Decisions not yet empirically settled: how to represent sufficiently fine-grained assumptions and contract compatibility; reliable task-complexity envelopes and qualification sample sizes; when direct delegation beats explicit decomposition; how best to estimate value of information and select frontier work; the appropriate boundary between plan revisions and new DAG/workspace branches; how much human alignment is needed for subjective criteria. The structural rules should enable experiments on these questions without growing a second management architecture.

The hardest unresolved problem is judgment-guided allocation of attention, including whether parent supervision improves outcomes enough to justify its added inference and latency cost. The audit also leaves production-grade isolation, version/compatibility semantics, durable transaction recovery and concurrency guarantees to focused later experiments; this v0.2 revision is a targeted orchestration amendment, not a completed resolution of every audit finding. A correct graph and deterministic transition engine can ensure coherent, safe evolution; they cannot by themselves guarantee good research questions, architectural taste, useful checkpoints or globally optimal progress. Treat the search policy itself as a hypothesis, measure its results, and improve it on evidence.
Design summary
One scientific graph. Five typed artifact representations. One recursive search policy. Four growth operations.

The Spec defines what we currently understand; the DAG defines how we intend to realize it; the Workspace holds the realization; the Results Sheet establishes what reality taught us; the Trust Log defines where the process may be compressed into delegated intelligence.

Their dependencies create the frontier. Neon orchestrators supervise the scoped search; Claude Code realizes bounded work and Codex independently judges checkpoints. The controller alone commits legal state transitions. Judgment directs the frontier. Execution materializes evidence. Reconciliation preserves knowledge and revises the graph. Complexity and uncertainty cause expansion; verified knowledge and reusable solutions permit contraction. The same rules govern the creation of the software and the improvement of the process that creates it.
