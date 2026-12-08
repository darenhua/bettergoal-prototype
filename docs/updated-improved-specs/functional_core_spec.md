Recursive Scientific Engineering — functional core v0.6
Status: proposed normative contract for the mocked-core prototype; not implemented or verified. This is a verification-ready clarification of v0.5, not a new architecture. Read with [verification handoff](functional_core_verification_spec_v0.6.md) and [root project spec v0.5](recursive_scientific_engineering_spec_v0.5.md). This document supersedes conflicting functional-core requirements in root v0.2, core v0.3–v0.5 and the older verification research pack. The root product/dashboard objective remains unchanged.
1. The whole idea
A Problem motivates an Idea; realizing it produces an Artifact; Judgment establishes what was achieved and what is worth changing. An Idea can induce Problems. This is the creative/scientific process at every scale. Research, planning, implementation and verification are purposes of work, not different engines. Experiments are recorded attempts, not a fifth scientific primitive.

If a task can be resolved by Claude Code in one bounded attempt with adequate verification, do that. Intelligence compresses iteration into local reasoning, retrieval, debugging and testing. When a problem or an artifact's design exceeds that capacity, make its complexity explicit through decomposition. A rolling responsibility is a commitment to compound its understanding and realization over time. Even a trivial subsequent edit may be handled directly. There is no mandatory multi-agent research/plan/build/review ceremony for every leaf.

Four primitives. Four control artifact roles. Five action requests. Three agent roles. One deterministic reducer and one message policy. Engineering heuristics belong to Neon and its skills; they do not enlarge the kernel's action space.
1.1 Desired emergent behavior
The core must enable (not force) direct initialization, arbitrary finite recursive decomposition, fidelity refinement, evidence-driven iteration and replanning, nested local modules, retained design responsibilities, essential promotion, independent review and trust correction, useful review artifacts, reuse of solved subproblems, parallel supervised execution, and cascades of base-case returns reaching the root implementation. It must permit substantial exploration without bloating the essential architecture. Every rolling product phase advances a real, reviewable code changeset only after its own verification and integration. The companion verification spec supplies positive witnesses and negative counterexamples for these goals.
2. Three layers, one scientific graph
Layer	Vocabulary	Function
Scientific semantics	Problem, Idea, Artifact, Judgment	Motivation, hypothesis, realization, assessment
Explicit complexity management	Spec, DAG, Results Sheet, Trust Log	Compounding understanding, strategy, evidence, autonomy
Materialization	Content kind, workspace, path, snapshot	Concrete documents, code, diagrams, test suites, plans, prototypes
Workspace is not a fifth control artifact. All Artifacts, including ordinary outputs, have materializations in workspaces. A DAG is an Artifact whose authored materialization is the plan; it also references the Idea's intended output and build workspace. Those are distinct things. A child-produced design can represent a parent Spec; provenance and representation are not the same relation.
```mermaid
flowchart TD
 P[Problem] --> I[Idea]
 I -->|induces| CP[Child Problem]
 I -->|realizes| A[Artifact]
 A --> J[Judgment]
 J -. evidence / direction .-> I
 A --> S[Spec]
 A --> D[DAG]
 A --> R[Results Sheet]
 A --> T[Trust Log]
 A --> O[Ordinary output]
 S -->|governs| D
 D -->|build target| O
 D -->|slice contract| R
 O -->|observations| R
 T -->|authority| J
 A --> M[Materialization]
 M --> W[Workspace / path / snapshot]
 CP -. return to governing Spec or assigned step .-> S
```
Three projections share those records: essential tree (enduring product responsibilities explicitly admitted), local responsibility graph (all retained modules/designs, regardless of essential membership), and full search graph (including trials, attempted alternatives and evidence). The agent call tree is a separate runtime projection mapped to scope IDs. Neither a plan node nor a child agent is automatically an essential product component.
3. Data contract
The following TypeScript-shaped model specifies observable semantics, not a requirement for particular class names or database tables. Auxiliary records support the four primitives; they are not additional problem-solving abstractions. Use globally unique stable IDs. Revisions and evidence are immutable. Rel8;1:3uationships use logical IDs; evidence pins exact revisions. A current need tests the digest of the relevant anchor, not the revision number of its entire enclosing document.
type ID = string
type Ref = { id: ID; rev: number }
type Pin = { ref: Ref; anchor: ID; digest: string }
type Need = { anchor: ID; digest: string; level: 'trial' | 'accepted' }
type Criterion = { id: ID; text: string }
type Budget = { units: number; steps: number; deadline: number }

type Problem = {
  id: ID; rev: number; objective: string; criteria: Criterion[]
  currentIdea: ID; essential: boolean
  parent?: { idea: ID; anchor: ID; relation: 'part' | 'support' }
}
type Idea = {
  id: ID; rev: number; problem: ID; hypothesis: string; lifetime: 'trial' | 'rolling'
  controls?: { spec: ID; dag: ID; results: ID; trust: ID }
  output: ID; workspace: ID; needs: Need[]
  returnTo?: { target: ID; route: 'design' | 'work'; contract: Ref }
}
type Artifact = {
  id: ID; rev: number; owner: ID; producer: Ref
  role: 'spec' | 'dag' | 'results' | 'trust' | 'output'
  contentKind: string; represents: ID[]; design: ID
  materialization: { workspace: ID; path: string; snapshot: string }
  body: Spec | DAG | Results | Trust | Output; needs: Need[]
}
type Judgment = {
  id: ID; evaluation: ID; subject: Pin; contract: Pin; slot: ID
  assessor: ID; qualification: Ref; evidence: Ref[]
  verdict: 'accept' | 'reject' | 'uncertain'; findings: Finding[]
  confidence?: number
}
type Finding = {
  target: Pin; evidence: Ref[]; text: string
  claim: 'observation' | 'contradiction' | 'trust_failure'
}
owner controls the rolling artifact identity; producer is the actual producing Idea revision. represents lists the logical subjects made explicit. A design is an addressable governing Spec element, possibly an inline seed element. A finding is a claim; it cannot establish its own authority. Confidence is advisory.
type Spec = { elements: { id: ID; text: string; criteria: ID[] }[] }
type DAG = { output: ID; nodes: Node[]; slices: Slice[] }
type Node = { id: ID; element: ID; objective: string; after: ID[]
              needs: Need[]; contract: Ref; target: ID; child?: ID
              writes: string[] }
type Slice = { id: ID; nodes: ID[]; contract: Ref }
type Results = { sections: { target: ID; contract: Ref }[] }
type Trust = { qualifications: Ref[] }
type Output = { exports?: ID[] }
type Workspace = { id: ID; repo: string; path: string; owner: ID }
type Contract = { id: ID; rev: number; criteria: ID[]; checks: Check[] }
type Check = { id: ID; method: 'test' | 'review' | 'human'
               recipe: Ref; authority: Ref }
type Qualification = { id: ID; rev: number; capability: string
                       assessorVersion: string; scope: ID; evidence: Ref[]
                       active: boolean }
type Agent = { id: ID; role: 'neon' | 'claude' | 'codex'
               parent?: ID; idea: ID; assignment: ID; budget: Budget }
type Attempt = { id: ID; actor: ID; assignment: ID; contract: Pin
                 inputs: Pin[]; baseSnapshot: string; reservation: ID
                 outputs: Ref[] }
Check slots in Contract.checks are all required in the prototype; optional observations are evidence, not alternative required slots. evaluation groups judgments for one exact subject, contract and evaluation attempt. A structural revision batch is also an addressable, immutable candidate subject. Artifact.role must match its payload type; IDs referring to Spec elements, nodes, slices and exports resolve to the corresponding typed anchor in the current version. assignment is a plan step, bootstrap seed or explicit review target. target names the artifact/anchor to materialize; it need not equal the product output. Node and slice IDs are first-class anchors. The DAG manifest is machine-readable and versioned with the authored plan, not inferred at runtime from Markdown. Output.exports names interface anchors in its Spec; it is not a second interface language. Child membership is derived from Problem.parent; do not also maintain a competing mutable children list. Node.child links to the current delegated Idea for a planned work step. Multiple steps can consume the same independently owned module; only one active delegation may own a given assignment at once.
3.1 Small operational state
One state contains these records, immutable versions, authorized current topology/selection, accepted and trial heads, attempts, active reservations, actor lifecycles, inboxes, and an append-only event history. The root policy supplies exact capabilities, scope bindings and limits. A proposal to change records is an immutable, addressable candidate batch with expected previous pins, a contract and evidence; publishing it is a revise request. Candidate batches are data, not executable patches. Creating and reviewing them uses the same five actions. Use one writer; derive status and projections instead of independently editing them. JSON plus a serialized journal is sufficient for this research prototype.
- Topology: current authorized Problem/Idea selections, ownership, anchors, assignments and declared routes. Selecting an Idea authorizes pursuit, not the truth of its hypothesis.
- Trial head: candidate authorized for bounded exploration. Trial work can read other explicitly authorized trial inputs. It cannot satisfy an accepted need.
- Accepted head: independently verified version published under policy. A head may subsequently become stale; keep its historical acceptance record and withhold current validity. Never infer acceptance from file existence or actor completion.
A new revision does not update the old record. Historical Refs resolve forever during the prototype. Compute canonical digests for machine-readable elements, contracts, interface anchors, slice memberships and artifact content. Compare exact normalized content; no semantic-equivalence oracle. A current need is satisfied iff the named current anchor has the expected digest, the required authority level, and its own declared prerequisites and required acceptance authority are valid. The transitive active validity dependency graph must be acyclic. Provenance, messages and design feedback may refer back to ancestors; those are not validity edges. This is what allows iteration without introducing a circular readiness requirement.
3.2 Rolling artifacts and seed
One current selected Idea per Problem; one logical four-control bundle per rolling Idea; one intended output and owned workspace. Alternatives and old Ideas remain historical or trial candidates. Every rolling control has a persistent commit-backed materialization; revision changes its head, not its identity. A trial has minimal inline Spec/plan/contract and inherited trust, plus scratch materialization. A trial may spawn bounded trial subwork; it cannot authorize a new rolling boundary or essential member by itself. Design results route through its own inline governing anchor and ultimately to the enclosing rolling Spec. Such intermediate trial anchors do not become permanent product responsibilities. Its results/evidence remain recorded even if its scratch content is later disposable. No cleanup in this prototype.

Initialize root mechanically with one Problem, tentative Idea, output/workspace, four low-fidelity control materializations, an inline one-step seed and nonempty verification contract. Each new child receives the same minimal seed and finite allocated resources. This is the only trusted seed exception; it authorizes trial execution, not an accepted solution. Claude can initialize any control directly through the seed. Do not require the plan describing how to create the first plan, or a separate judge to certify every inline design constraint. Seeded structural authority permits bounded provisional exploration; acceptance has its own checks. A rolling control's governing design can begin as an inline element in its owner's Spec.
4. What compounds and what recurses
A rolling Idea may have children for its product/output or for the design of any control. The distinction is in the target/return binding and part vs support, not in the execution algorithm.
Target	Governing design asks	Example child output
Spec	What problem, requirements, assumptions and decomposition should hold?	Research finding, UI/API/module design, reference prototype
DAG	What build order, nested procedure or vertical cut realizes the Spec?	Research plan, alternative DAG design, milestone feasibility spike
Results Sheet	What evidence and communication will make this slice meaningfully judgeable?	User research, wireframes, test design, review deck
Trust Log	What automation can be trusted for this scope?	Known-answer diagnostics, reviewer comparison, calibrated scope
Product/output	What interface and behavior realizes the Idea?	Implementation, library, design artifact, reusable tests
Every design child returns to the governing Spec element of the object it investigates. A child assigned to implement a particular step returns to the exact assigned DAG node. These are the only two routes. A design return is evidence/proposal, not a write to the parent artifact. The recipient can review it and revise the governing Spec, then realize/revise the affected control through the ordinary mechanism. Execution findings may identify an affected higher-level assumption/contract; they are observations delivered to the owner, not arbitrary accepted graph edits.

A durable subproblem of a Spec can get its own rolling Idea and four controls, even if its output rarely changes. Its children can include further rolling subproblems and temporary experiments. Thus the tree of Specs can grow independently of the essential science tree. Retaining a design and declaring a product module are ordinary authorized revisions of local ownership/bindings. Marking a responsibility essential is a further explicit reviewed revision. Promotion must not duplicate its Problem, module workspace or control bundle. No rule that every trial output is permanent; no rule that every retained design becomes an essential product component.
4.1 Modules and build ownership
A rolling part child whose output is an importable component is a local module. The parent consumes an accepted interface/implementation need and delegates a planned node if useful. The module can own submodules before any essential promotion. In a shared repository, the deepest registered path owner is the exclusive writer. Parent work excludes child-owned paths; the parent can integrate approved child commits via an explicitly authorized integration step, not direct arbitrary edits. Normalize paths (reject traversal/aliases; the real adapter must enforce symlinks and sandboxing). Distinct owners may not claim the same path; nested boundaries must follow the declared ownership ancestry. An integration reservation authorizes only the reviewed patch, not a new general write capability.

When research discovers a worthwhile extraction, it returns reference code/spec and an interface proposal to the governing Spec. Review, revise to create/retain the local boundary, initialize its controls, build using reference snapshots, independently verify interface and integration. Activation of accepted ownership and parent bindings is atomic; before that, extraction is a trial and cannot steal the parent's writes. Essential promotion is optional and separate. A discarded architectural candidate can still provide an independently valid library, but compatibility/extraction must be established before consumption. Never delete evidence when abandoning an Idea.

For each canonical product DAG slice, successful work produces one reviewable module-tagged PR candidate/changeset for that slice version and verified base. Repeated attempts and replans preserve the logical slice/history where the same responsibility remains; only a valid integration advances the canonical codebase. Child changesets may integrate into parent slices and ultimately root; they do not bypass parent integration tests. Control documents compound via their own commits. Research-only slices produce evidence/design commits, not fake product PRs. Prototype uses simulated Git tokens/PRs; real atomicity and isolation are separate adapter experiments.
5. The complete agent-facing action space
Same interface for Neon, Claude and Codex: bounded assignment; scoped context; checkpoint/evidence events; cooperative messages; cancellation/return. Only Neon owns recursive solving scopes and delegates managed actors. Claude is a realizing leaf and Codex an independent reviewing leaf. Their own internal tools/loops are allowed. Parent remains active supervisor, retaining the bigger picture, and can respond to checkpoint/divergence while children work. No permanent agent for each control artifact.

Five mutation-request tools, plus read-only inspect and validated transport send (neither grants mutation authority):
Tool	Concrete request	Effect if legal
decompose	Parent Idea, target and governing anchor, child objective/criteria, relation, content kind, return route/contract, budget, trial or rolling proposal	Allocate child Problem/Idea + minimal seed; spawn scoped Neon; attach parent/return. Only recursive delegation action. Rolling admission needs authority; otherwise create provisional trial only.
realize	Authorized ready node or seed, target, contract, pinned inputs, allowed writes, budget	Reserve and dispatch Claude; candidate snapshots and evidence returned, never self-published. Neon may perform an equivalent bounded direct realization recorded as an attempt, without introducing a new role.
review	Exact candidate/checkpoint/contract/qualification target, contract and evidence, budget	Run tests and/or independent Codex/human checks; record immutable judgments/findings. No implementation writes.
revise	Typed candidate revision batch, expected old pins, authorization and exact review contract	Stage bounded candidate or publish a validated batch; new versions, head/topology changes, affected messages. Includes replan, refinement, retain module, promotion, reuse, trust changes; no separate engines.
return	Current assignment and declared binding, verified result/evidence or explicit unresolved outcome	Record once, settle resources, notify recipient; recipient may consume only through its own validation and revision. Close this run, not the enduring module.
send(steer) may reach only a direct live child in its existing assignment/contract; new scope or success criteria require revise. Checkpoints, completions, timeouts and cancellation acknowledgments are authenticated runtime events, not extra agent tools. Claude/Codex emit only their assigned candidate/evidence/judgment and leaf closure; cannot invoke coordinator mutations. In the harness, cancellation is a scheduler effect on stale/expired work or a scoped supervisor request; result acceptance always rechecks the assignment even if cancellation fails.
5.1 One guard, local exposure
allowed(state, actor, request) is the exact conjunction of applicable guards below. An exposed action template is a possible request kind at a target, not blanket permission for every argument. expose may show a template with missing requirements (e.g. review pending) only if explicitly disabled and annotated; the actionable frontier contains enabled templates. Always revalidate concrete requests at dispatch and publication. The reducer never asks a model whether a structural guard should apply.
Guard	Required fact
Identity/role	Known live actor, addressable target, matching assignment or owned scope; only authorized role can request mutation.
Ownership/route	Governing anchor exists; recipient and route match; no unauthorized cross-scope write; local and essential admission have policy authority.
Graph	References and type/cardinality valid; no cycles in active ownership, actor/delegation, DAG prerequisites or current validity edges.
Freshness	Required input pins, contract, assignment and base still valid for this tier; recheck at commit.
Budget/effects	Finite available allocation, deadline/steps, declared paths and capacity; no conflicting accepted write or unbounded effect.
Publication	Exact nonempty contract and independent required checks; applicable current authority; unchanged root criteria unless explicitly authorized; atomic approved batch.
No hidden semantic classifier is required. A candidate may be silly but structurally legal. Neon can generate any meaningful objective, content kind, contract proposal or decomposition consistent with these guards. Codex may report uncertainty. The kernel rejects unauthorized proposals, not bad architectural taste.
Local situation	Enabled families for authorized Neon (subject to guards)
Seed/missing artifact	realize seed, decompose, revise draft
Ready work	realize, decompose, revise; review existing evidence
In-flight	review checkpoint, steer transport, revise future work; no conflicting duplicate realization
Candidate	review, revise to stage/publish if authorized, decompose for more evidence
Blocked/stale	inspect, decompose bounded repair/research, revise, review usable evidence, return unresolved; no trusted realization on stale inputs
Accepted result	return; revise/decompose for newly authorized work, not duplicate closure
A return closes the particular live assignment/agent invocation, not the logical Problem, Idea, Artifact or rolling workspace. A module remains available for a later authorized run after its current attempt returns. Failed or uncertain work may return honestly as unresolved; an accepted work return requires applicable child evidence but never constitutes parent integration approval. Leaf workers do not gain the parent's permissions. All of refine, iterate, qualify, extract, promote and replan are compositions of the five actions, using typed revision data and review contracts. No extra workflow machine.
6. Evidence, revisions and authority
A Results Sheet has one logical section for each node, slice and aggregate DAG. Every section refers to its immutable experiment contract and recorded evidence/judgments. The sheet's authored materialization may improve its design or communication; its status/evidence projection cannot be edited to manufacture a pass. Create a planned section/queue entry when a slice is authorized, not only when done. Its contract is the one pinned by that slice. Communication improvements do not rewrite test outcomes.

A contract must contain nonempty criteria and required verifier slots. Required slots are conjunctive. Each slot must have an authorized, current, independent acceptance for the same subject and contract, with valid evidence. Any required deterministic rejection rejects; any other required rejection rejects; missing, uncertain, unqualified or conflicting required evidence withholds acceptance. A newer independently verified evaluation may supersede an earlier judgment only as explicitly authorized by the contract/reevaluation policy; do not select the most favorable historical judgment. In the prototype, a reevaluation uses a new attempt/evaluation ID, reruns required slots, and retains prior evidence. Optional evidence never replaces a required slot. Confidence cannot satisfy a slot. A successful experiment may produce a verified finding that falsifies its parent hypothesis. These are distinct subjects and propositions. The experiment's own prerequisites must still be valid; it cannot certify a now-invalid implementation.

A revise publication is atomic: (1) check concrete request, pins and scope; (2) check that all candidate records/anchors and edges are well formed and review applies to the exact batch; (3) evaluate required checks and authority; (4) validate the proposed post-state, including all same-batch changes and invalidation; (5) commit versions, head/binding changes and routed events. Reject on failure without protected-state mutation. A stale output can remain evidence; its old acceptance is not transferable. Evidence-only recording and resource settlement still occur on a rejected result.

For the prototype, structural authorization and exact scoped qualifications are seeded policy entries, not inferred semantic envelopes. Provisional research needs permission to experiment, not approval of the idea. Human/root-authorized intent changes produce new criterion versions and invalidate affected proofs. Automatic strengthening can only retain existing required immutable criteria/checks and append new required checks under seeded authority; changing/removing a required criterion, recipe, or authority is a consequential revision needing the explicit applicable higher authorization. A trust revision needs independent evidence; a reviewer may not qualify itself. Qualification revocation withholds every acceptance needing the revoked slot, even if another optional judge agreed. Keep outputs and reassess under authorized verification. No Jev/GEPA in this prototype.
7. Messaging policy = fixed causal edges, not a giant search procedure
On a recorded event, deliver deterministic, idempotent notifications only along declared edges. Store a message ID derived from event + rule + target. A notification wakes the responsible actor; it is not a license to mutate its state. The router does not autonomously invent new content or revise plans. Each owner decides what to do using the same action space. A digest mismatch blocks dependent trusted work independently of whether the recipient reads its inbox.
Rule	Source event	Authorized recipient / mechanical consequence
M1	Design return	Governing Spec element owner; candidate/evidence inbox; no direct parent/sibling write
M2	Work return	Assigned parent DAG node owner; pending integration/review, not accepted parent
M3	Published Spec anchor change	Owning DAG and declared consumers of changed anchors; mismatched needs stale
M4	Published plan node/order/priority change	Scheduler/readiness and affected node owners; changed prerequisites/needs re-evaluated
M5	Published slice membership or experiment contract change	Matching Results Sheet section owner, planned entry/refresh; previous evidence cannot certify changed slice; unchanged sibling sections remain
M6	Checkpoint/finding	Immediate supervisor and explicitly named affected owner within readable dependency/ancestor route; record exact evidence
M7	Published output/interface change	Parent integration target and declared consumers; exact changed needs stale, unchanged interface needs survive
M8	Published qualification change	Required-slot users and affected dependents; recompute acceptance authority
M9	Steering	Direct live child, current assignment only; acknowledge or report blocked at cooperative boundary
Messages cannot bypass ACL/ownership. M6 may point to a root assumption via authorized ancestor routing; if the origin lacks a direct route, deliver to supervisor, who can relay the evidence via the same policy. An accepted Spec is not made stale merely because a descendant has new research; the return is a proposal. Changes to load-bearing declared validity needs propagate transitively; history/provenance links do not participate. A priority-only change wakes scheduling without invalidating an unchanged slice/contract; unrelated content changes do not cause global invalidation. Changed slice refreshes its derived queue entry, not an automatic authored Results Sheet rewrite. Evidence for the next design cycle travels through the governing Spec. This permits cascades of simple realizations up through many levels, with independent checks at every publication boundary.
8. Runtime, resource accounting and functional core interface
function allowed(s: State, actor: ID, request: Request): Decision
function expose(s: State, actor: ID, target: ID): ActionTemplate[]
function reduce(s: State, event: Event): { state: State; effects: Effect[] }
function project(s: State): Views

while (runIsOpen(state)) {
  const event = await nextEventOrReadyActor(state)
  const next = reduce(state, event)
  persist(next.state, event) // serialized; journal before issuing external effects
  state = next.state
  dispatchEffectsWithinLimits(next.effects) // asynchronous returns are future events
}
Scheduler selects ready actors, not the best engineering problem. Each Neon receives scoped context, governing Spec/DAG, parent contract, applicable needs, inbox, permitted tool templates and budget. It proposes the next action. Ready actors use a simple fair queue with bounded live worker calls. A waiting parent releases its worker slot; it remains addressable and may wake on messages, supervise, review or dispatch another legal child. The runtime supports cooperative checkpoints/steering, not assumed in-flight model preemption. The root can supervise thousands of logical actors with few actual concurrent calls; scale of real calls is unproven.

Use integer resource units and step fuel as two additive resources, plus inherited wall-clock deadline. Allocate from a parent's free balance to a child's free balance; reserve an attempt by transferring free balance to outstanding reservation. Count disjoint free balances, reservations and settled spend once globally. For each additive resource, their sum equals root grant (plus any explicit authorized grant); all are nonnegative. On settlement, charge actual up to reserved envelope and refund unused amount exactly once; exceeded envelope is runtime failure, never a hidden debit. Close children only after settling/canceling descendants; return unused free balance once. Step charges include structural/model/review decisions, including rejected actionable requests. Duplicate events are idempotent; ingress, deadlines and bounded effect completions are environmental assumptions. Deadlines are ceilings, not subtracted across parallel siblings. Protect an explicit review reserve if configured. On no runnable work with pending effects, wait; otherwise halt complete, blocked, awaiting_human, or budget_exhausted. Complete requires root outcome contract, not all substeps passing. No unlimited free meta-loop.

The pure reducer uses recorded inputs, time, IDs, policy, candidate content, mock outcomes and evidence tokens. It never reads Git, calls a model, generates research questions or interprets arbitrary prose. Replaying identical events produces the same canonical state and message/effect tokens. The shell must enforce real side effects, cancellation, path isolation, journal/commit correspondence and worker limits; a mock verifies only the specified abstraction. Pending effect tokens and settlement IDs support replay; real crash durability is not claimed.
9. Eight invariant groups
These are the integrity contract. Check after each transition, including the protected-state behavior of rejected requests. Detailed subproperties and positive/negative witnesses are in the companion verification handoff.
ID	Rule
K1 Identity/provenance	All references resolve to typed subjects; one current Idea per Problem, one rolling bundle per rolling Idea, immutable artifact versions and materialization ownership; no missing return anchor.
K2 Scope/graph	Single live owner per path/responsibility/assignment; ownership, actor/delegation, prerequisites and active validity graph acyclic; local retention independent of essential promotion.
K3 Return and routing	Design returns only to governing Spec; work returns only to assigned node. One closure/settlement, message/return application idempotent, no unapproved sibling/ancestor publication.
K4 Freshness	Active accepted needs are current and transitively valid; dispatch/commit recheck; exact unchanged needs preserve applicability; stale attempts retain evidence but cannot publish.
K5 Acceptance/trust	Nonempty contract and every required independently authorized verifier accepts exact subject; no silent weakening, self-qualification or confidence override; experiment pass distinct from hypothesis truth.
K6 Isolation/publication	Trial work is not accepted state; paths and actor permissions enforced; atomic validated head/boundary changes and independently checked integrations only.
K7 Resource/lifecycle	Conservation, finite budgets/deadlines/fuel, bounded worker use, waiting parents release slots, no double spend, honest terminal reason.
K8 History/causality	Immutable history, pure replay, exact declared message routing, planned review projections and evidence fidelity; no spontaneous semantic rewrite or fabricated results.
These invariants are safety constraints, except bounded progress portions of K7 which require explicit environmental assumptions. They do not imply that Neon chooses useful work. A system that refuses everything could pass safety while violating the product thesis. Therefore the verification pack requires positive reachability witnesses, nonvacuity and adversarial tests as well as formal checks.
10. Intentional limitations and research decisions
The companion verification phase treats this entire contract as a hypothesis. Its primary output is reproducible findings about unsafe states, unreachable intended behavior, underspecified relationships and unnecessary complexity, followed by proposed specification revisions. A passing proof is evidence about its stated abstraction, not the purpose of the research. Preserve the v0.2 verification baseline and use the migration rationale in the companion document to guide comparisons.

This revision chooses exact anchor digests, explicit trust scopes, conjunctive checks, atomic publication batches, minimal seeds, a fair ready queue and local simulated PRs as conservative prototype defaults. These clarify ambiguous parts of v0.5 rather than invent new domain workflows. No cleanup/tree pruning, Jev/GEPA, real provider integration, arbitrary distributed scheduler, automated semantic compatibility or proven real sandboxing in the mocked core. Actual model capabilities, scope match quality, usefulness of research/plan/review heuristics, appropriate depth, cost of recursion and whether the harness beats an ordinary agent remain empirical. Root v0.5 and the earlier research DAG retain their dashboard/real-model research goals; adapt their implementation to this contract. If a scenario cannot be expressed without an extra operation, report a counterexample to the architecture before adding it.

The kernel defines what is legal and communicates what changed. Intelligence creates and judges the next meaningful realization. Complexity grows only where the problem demands it.
