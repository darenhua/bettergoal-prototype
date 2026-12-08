# v0.6 core prototype: design (coordinator, 2026-12-08)

Goal: build the v0.6 functional core as a real pure reducer. Drive it with a synthetic, use-case-driven input script, in which mock agents and a mock environment supply plausible requests and results. Export every step as `replay.json`. Show that replay in a three-pane web dashboard. Only after that does verification of the new core begin (see `docs/v06/plan.md`, written later).

Normative inputs: `docs/updated-improved-specs/functional_core_spec.md` (core v0.6), `root_problem_tweak_spec.md` (root v0.5), `verification_tweak_spec.md` (verification v0.6). The v1 prototype (`contract/ core/ sim/ tests/ formal/`, tag `v1-baseline`) is frozen. It is evidence and a source of lessons. Do not import it.

Everything new lives in `v06/`, with its own `tsconfig.json`, its own vitest config and its own `v06:*` npm scripts. The v1 commands must stay reproducible.

## 1. Lessons from v1 turned into construction rules

Each rule cites the v1 evidence that motivates it (`evidence/defects.md`, `evidence/gates/`).

| # | Rule for v0.6 | v1 evidence |
|---|---|---|
| L1 | A Judgment pins its exact subject (`Pin`: ref + anchor + digest) and its `evaluation` id. Acceptance looks judgments up by (subject pin, contract pin, slot, evaluation), never by logical node alone. | D084/D094: a verdict keyed by (node, contract, slot) approved a different, rebased attempt. |
| L2 | The seed authorizes trial work only. No seed record, seed head or untouched materialization counts as evidence for an accepted head. | D096: the seed workspace counted as independent evidence, and 7 of 8 impossible worlds could be closed by one human accept. |
| L3 | One generic sender check runs first: the actor is live, `running`, and holds this assignment. Kind-specific code runs after it. | D083/D095: queued and waiting actors could author work, so slots did not bound work. |
| L4 | `allowed(s, actor, req)` is the conjunction of a **registry** of named guards `{id, group K1..K8, applies(req), check(s, actor, req) → ok \| reason}`. `expose()` evaluates the same registry, so guard correspondence holds by construction. A disabled template carries the failing guard ids. | v1 guards were spread across handlers; 37→40 guards; D021/D059 dead (kind, reason) pairs; G0 r1–r4 kept finding unguarded paths. |
| L5 | Mutants are in-process: `makeKernel({ disabled: Set<GuardId> })`. No mutating files on disk, no "must run alone" check. | v1 `weaken` rewrote source in place, took ~15 min and blocked every other process. |
| L6 | The message policy M1–M9 is a data table `{rule, source, recipients(s, ev) → ActorId[]}`. A message id is `hash(event id, rule, target)`, so delivery is idempotent by key. | v1 effect projections diverged 60 times between oracle and core (D067/D068); effects were ad hoc per handler. |
| L7 | The resource ledger is its own pure module with three operations (allocate, reserve, settle). Its conservation law, `free + reserved + spent = grant` for each additive resource, is checked after every event. Deadlines are ceilings, never subtracted. | Lean budget proof in FV06 already proved this shape; D044/D085/D089/D090 were ledger bugs found late. |
| L8 | Status is derived, never stored: trial/accepted heads, staleness, readiness, sheet section status, actor slot use. Only records, heads, topology, attempts, reservations, actor lifecycle, inboxes and the event log are stored. | D029/D041/D046: two derivations of the same status drifted. |
| L9 | Every rejected request leaves protected state byte-equal, except evidence recording, fuel charge and settlement, which the spec says still happen. That difference is a named, tested exception. | D057/D068: confusion over what a rejected step may change. |
| L10 | Completion (D078/D088 decision): `halt complete` needs the root outcome contract accepted on the *current* root output head, **and** every accepted-level `Need` that head declares must be current and valid (K4). Node passes never imply completion (U28), and a missing declared integration blocks it (F29). The rule leaves undeclared semantic coupling alone; that limit is recorded as finding FND-001, not patched. | D078/D088: root acceptance ignored node standing; G1 r1 judged that the claim, not the code, was wrong. |
| L11 | A run's stopping rule is honest and derived: `complete`, `blocked`, `awaiting_human`, `budget_exhausted`. Wait while effects are pending. Fuel is charged for every actionable request, including rejected ones. | D082/D090/D091: dead tokens blocked quiet halts; budget halts cut escrowed work. |
| L12 | The oracle (later) is written from this document and the spec text by a different agent. It never reads `v06/core`. It also never reads the core author's predicate code; it gets the K-group prose only. | G1 r2: v3.4 oracle helpers were near copies of the core author's predicates. |
| L13 | Separate *valid when recorded* from *currently valid*. A judgment's or grant's authority is checked once, against the state at the moment it is recorded, and that check is stored on the record. Current acceptance is then derived from current refs (revocation and staleness withhold it). An invariant must never re-judge a historical record against today's revocations. | FV05 D104/D110: I07.2 and I05.4 judged past grants against the current revoked set, so a later legal revoke made legal history look unauthorized. |

## 1b. Primitive model decisions (coordinator, binding; these deviate from spec §3 on purpose)

Principle: the state is a Git-like store. Immutable, versioned **objects** (content) sit beside a small table of mutable **refs** (pointers). Every authoritative change is a batch of a few ref and object operations, validated against the whole post-state. Every resource movement is a transfer between accounts. Each decision below is logged as a `redundant_structure` or `missing_representation` finding in `docs/v06/findings.md`, with the v1 evidence.

| # | Decision | Removes |
|---|---|---|
| P1 | **Objects vs refs.** Objects are immutable revisions: Problem, Idea, Artifact, Judgment, Finding, Contract, Qualification, Workspace, Attempt. Refs are mutable pointers, changed only by a validated batch: `selected[problem] → idea`, `head[artifact] → {trial?, accepted?}`, `essential: Set<problem>`, `delegation[nodeAnchor] → idea`, `pathOwner[normPath] → idea`. | `Problem.currentIdea` and `Problem.essential` move to refs (spec duplicates them with topology). `Node.child` moves to refs, so delegating a step needs no new DAG revision (the D09 churn). Promotion becomes a one-ref change (U19, F08). |
| P2 | **One revise algebra.** `Batch = { id, expects: Pin[], ops: Op[], contract: Ref, evidence: Ref[] }`, with `Op = putObject \| setHead \| select \| setEssential \| delegate \| setPathOwner`. A `stage` writes a batch object. A `publish` applies the ops to a copy, runs every guard and K1–K8 on the post-state, then commits atomically or rejects. Replan, retain, promote, module activation, trust revocation and criterion change are all just batches. | No per-workflow handlers. Verification models one transition and six ops (X8 granularity answered by construction). |
| P3 | **Discriminated unions instead of tag-plus-payload.** `Artifact.body` is a tagged union, and `role` is derived from the tag. `Idea` is `{lifetime:'trial', inline: SeedControls} \| {lifetime:'rolling', controls: {spec,dag,results,trust}}`. | F02 (rolling Idea without a bundle) and F04 (role/payload mismatch) can no longer be written down. |
| P4 | **One relation index.** All graph relations are derived into one typed edge list `{kind, from, to}`: part, support, governs, needs, delegates, returns, owns, prerequisite. One `acyclic(edges, kinds)` function serves K2. Projections (essential, local, full) are filters over this list. | Four hand-written cycle checks; the source of drift between projections. |
| P5 | **Results Sheet sections are derived, not stored.** A section exists for each current DAG node, slice and aggregate, with the contract that node or slice pins. Its status is computed from attempts and judgments. The Results artifact's body holds only the authored presentation. | Spec `Results.sections` duplicates DAG data. F24 and F25 become structurally impossible: the authored text cannot change a status, and a planned slice always has a section. |
| P6 | **Ledger = accounts + transfer.** Accounts are `free:<actor>`, `res:<attempt>`, `reserve:review`, `spent`, `grant`. The only operation is `transfer(from, to, {units, steps})`, with no account allowed to go negative. Allocate, reserve, settle, refund and close are named transfers. Conservation is one lemma: transfer preserves the sum. Only a `review` request may draw from `reserve:review`, and a reserve-funded actor cannot fund children. | D044, D085, D089, D090 and FV06's reserve-carving finding. The FV06 Lean proof carries over directly. |
| P7 | **Actor lifecycle is a four-state table:** `queued → running ⇄ waiting → closed`. Only `running` authors agent events (L3). Being `waiting` releases the worker slot. `closed` is final, after descendants settle. | D083/D095; the spec leaves lifecycle undefined. |
| P8 | **Independence is a defined predicate.** A judgment is independent iff the assessor ≠ the attempt's actor, the assessor did not produce the subject, its qualification's scope covers the subject, and the qualification was not created or judged by the same assessor. | D075 and spec "independent" undefined. |
| P9 | **Reevaluation rule.** Acceptance of (subject pin, contract pin) uses exactly one evaluation: the latest one whose required slots are all complete. Earlier evaluations stay as history. A newer evaluation with a reject or uncertain withholds acceptance even if an older one accepted. There is no "most favorable" selection. | Spec "as authorized by reevaluation policy" (unspecified); the v1 basis-selection drift (D097). |
| P10 | **Redundant fields dropped.** `DAG.output` is dropped (it is always the owning Idea's output). `Workspace.owner` is dropped (it is `pathOwner` of its root path). `Judgment.confidence` and `Check.method`, other than `human`, are opaque payload the kernel never reads. | Fields two writers could disagree on. |

## 2. Data shape (from core v0.6 §3, reduced to what the reducer needs)

The `v06/core/types.ts` file is the single type source. The records follow spec §3 exactly: `Problem, Idea, Artifact, Judgment, Finding, Spec, DAG, Node, Slice, Results, Trust, Output, Workspace, Contract, Check, Qualification, Agent, Attempt`, with `ID`, `Ref`, `Pin`, `Need` and `Budget`. The prototype makes these choices, each recorded as an assumption in `docs/v06/assumptions.md`:

- Content is an opaque string, and its `digest` is a deterministic hash of the normalized content. An anchor digest hashes only that anchor's element (spec §3.1).
- `materialization.snapshot` is a token `snap:<workspace>:<n>`. A simulated Git workspace is a list of snapshots plus a path-owner map.
- State:

```ts
type State = {
  records: Map<ID, VersionedRecord[]>        // immutable revisions, append-only
  heads: Map<ID, { trial?: number; accepted?: number }>  // per artifact identity
  topology: { selected: Map<ProblemId, IdeaId>; owners: Map<NormPath, IdeaId>; essential: Set<ProblemId> }
  candidates: Map<ID, CandidateBatch>        // immutable staged revision batches
  attempts: Map<ID, Attempt & { status: 'reserved'|'running'|'returned'|'settled'|'cancelled' }>
  ledger: Ledger                             // L7
  actors: Map<ID, Agent & { life: 'queued'|'running'|'waiting'|'closed'; slot: boolean; inbox: MsgId[] }>
  messages: Map<MsgId, Message>              // L6
  policy: Policy                             // seeded: capabilities, qualifications, authority, worker slots
  clock: number; fuelCharged: number
  log: LoggedEvent[]
  halted?: HaltReason
}
```

Inputs to `reduce(s, ev)` come in two families:
- **Requests**, the five agent tools (`decompose`, `realize`, `review`, `revise` with mode `stage | publish`, `return`), plus `send(steer)`. `inspect` is read-only and is not an event.
- **Runtime events**: `seed`, `dispatch` (scheduler gives an actor a slot), `checkpoint`, `effectResult` (realize output or review verdict from the mock world), `timeout`, `cancelAck`, `deliver`, `humanDecision`, `tick`.

The kernel API is spec §8 verbatim: `allowed`, `expose`, `reduce` and `project`.

## 3. The replay (what the dashboard needs, so the schema follows the panes)

The user's layout:
- **Left pane, compounding materializations.** Every artifact identity (the four controls of each rolling Idea, plus outputs) with its revision history. Each revision shows its trial/accepted head marker, its materialization path and snapshot, and its producer. Results Sheet sections show their derived status (planned, collecting, ready, stale, blocked, awaiting_human, accepted).
- **Top right, search space and action space.** The scientific graph (Problem → Idea → Artifact → Judgment, with part/support edges and the essential, local and exploration projections), and for the selected or acting actor, `expose()` templates. Enabled templates are green. Disabled ones show their failing guard ids. The last request is shown as accepted, or as rejected with its reason.
- **Bottom right, subagents.** The actor call tree: Neon, Claude and Codex, with lifecycle, the worker slot held, assignment, budget (free, reserved, spent) and inbox count.

The file has the form `v06/replay/replay.json` and also `replay.js` (`window.REPLAY = …`, so the viewer works from `file://`).

```ts
type Replay = {
  meta: { specVersion: '0.6'; generatedBy: string; commit: string; scenario: string; frames: number }
  chapters: { id: string; title: string; useCases: string[]; from: number; to: number }[]
  frames: Frame[]
}
type Frame = {
  i: number; t: number
  event: { id: string; kind: string; actor?: string; summary: string; request?: unknown }
  verdict: { ok: true } | { ok: false; reason: string; guards: string[] }
  materializations: { id: string; role: string; owner: string; workspace: string; path: string;
                      revisions: { rev: number; snapshot: string; producer: string; head: ('trial'|'accepted')[]; stale: boolean }[];
                      sections?: { target: string; status: string; contract: string }[] }[]
  graph: { nodes: { id: string; type: 'problem'|'idea'|'artifact'|'judgment'|'node'|'slice'; label: string;
                    essential?: boolean; lifetime?: 'trial'|'rolling'; status?: string }[];
           edges: { from: string; to: string; kind: 'selects'|'part'|'support'|'realizes'|'judges'|'returns'|'needs'|'governs'|'delegates' }[] }
  actionSpace: { actor: string; templates: { kind: string; target: string; enabled: boolean; guards: string[] }[] }
  actors: { id: string; role: 'neon'|'claude'|'codex'; parent?: string; life: string; slot: boolean;
            assignment: string; budget: { free: number; reserved: number; spent: number }; inbox: number }[]
  messages: { id: string; rule: string; to: string }[]          // delivered by this event
  ledger: { grant: number; free: number; reserved: number; spent: number; fuel: number; workers: { used: number; max: number } }
  invariants: { group: string; ok: boolean; detail?: string }[] // K1..K8 checked on this frame
  finding?: { id: string; text: string }                         // a step the five actions could not express
}
```

Full projections are stored on every frame. That is simple and the scenarios are small. If the file exceeds 15 MB, switch to deltas.

## 4. The synthetic world

The world is `v06/world/`. Mock Neon, Claude and Codex and the environment are scripted per chapter, but every request goes through `reduce`. The script chooses requests, and only the kernel decides legality. Each chapter adds at least one near-neighbor illegal request (wrong route, stale pin, missing slot, self-qualification, path overlap and so on), which must be rejected for the expected guard. Chapters:

1. Bootstrap and direct task: U01, U02, U07.
2. Cheap research fan-out and returns: U03, U05.
3. §4.6 molecule steps 1–2: discover auth module (U15), retain it, nested session module (U16), essential count stays 1.
4. §4.6 step 3, recursive Results Sheet design: U08 and U14.
5. §4.6 step 4, child work, checkpoint, Codex review, steer, new attempt (U34). A waiting parent releases its slot.
6. §4.6 step 5, positive experiment with a negative hypothesis (U27). Falsification makes exactly the declared consumers stale.
7. §4.6 step 6, replan chain (U24), slice contract change (U25), priority-only change (U26), and a late stale child (U35).
8. §4.6 step 7, upward integration (U18), local pass with whole-DAG failure (U28), then a root slice published.
9. Trust: an abstaining judge (U31), revocation (U32), and a weak test found (U29).
10. Limits: a parallel same-base collision (U36), an impossible task ending honestly (U38), and replay with duplicate delivery (U42).

A step that cannot be expressed with the five actions is emitted as a `finding` frame and logged in `docs/v06/findings.md` in the spec §9.1 format. It is never patched into the JSON by hand.

## 5. Acceptance for this prototype (before verification starts)

- `npm run v06:typecheck`, `npm run v06:test` (unit tests per guard: one accept and one near-neighbor reject) and `npm run v06:replay`, which regenerates `replay.json` and fails if any frame has a K-group violation or an unexpected verdict.
- The dashboard (user decision, 2026-12-08): a Vite app in `v06/web/` with a Hono backend via `@hono/vite-dev-server`. The server imports the core (`runReplay` from `v06/export/run.ts`) and the synthetic input `v06/world/replay.json`, folds `reduce` over it, and serves the SSR shell at `/` and the frames at `/api/replay/*` and `/api/frame/:i`. The client renders the D3 panes from those endpoints. It has three panes as above, a scrubber with chapters, play and pause, and a detail drawer on click. It opens with zero console errors. Screenshots go in `evidence/v06/`.
- A test that every frame's `event` matches the reducer log, and that each frame's projections equal `project(state_i)`.
