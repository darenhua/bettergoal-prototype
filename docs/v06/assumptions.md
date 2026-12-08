# v0.6 prototype: assumptions and chosen readings

Each entry names the spec text it reads, the reading the prototype chose, and where the reading lives in code. Entries marked FND point to a finding in `findings.md`. Nothing here is a decision about the real system; each is the smallest reading that let the reducer run the ten chapters.

## Data and digests

- A01 Content is an opaque string. `artifactDigest = hash({body, content})`. An anchor digest hashes only that anchor's element: a Spec element hashes `{id, text, criteria}`, a plan node hashes the whole node, a slice hashes `{id, sorted nodes, contract ref}`, and the artifact id itself is the whole-content anchor (`core/derive.ts`, `anchorsOf`). Spec core 3.1, design section 2.
- A02 The DAG body carries `aggregate: {id, contract}`. Core 3 omits it from `DAG`, but core 6 requires an aggregate section with a pinned contract. Needed for derived sections (P5).
- A03 Node priority is the position of the node in `DAG.nodes`. The position is not part of any digest, so a pure reorder changes no slice, contract or input digest (U26) and fires only M4. The spec has `priority` in M4 but no field for it.
- A04 Anchor ids are globally unique across current heads (K1). Spec 3 says IDs are "globally unique stable IDs" but does not say whether two artifacts may share an element id.
- A05 `Idea.needs` count as needs of the Idea's output artifact (`needsOfRev`). Spec 3 attaches `needs` to Idea, Artifact and Node without saying which records a validity check reads.
- A06 A trial Idea's inline Spec elements are valid governing anchors (`inlineOwner`, `isSpecElement`). Core 3.2 says design results route through the trial's "own inline governing anchor", which is not an artifact element.
- A07 Paths: every Idea owns its workspace root through `pathOwner` (a trial owns `/scratch/<name>`). The deepest owner of a path is its only writer; a nested owner must have the outer owner in its Idea ancestry (`K2-path-ownership`). Core 4.1.
- A08 Deadlines are absolute logical ceilings; a child's deadline may not exceed its parent's, and is never subtracted. Core 8.

## Objects, refs and batches

- A09 Objects are immutable revisions, appended once and numbered sequentially. `revise stage` writes the batch and also writes the batch's `putObject` payloads into the object store, unreferenced until a ref points at them. P2 says a stage "writes a batch object"; the immutable payloads are evidence-class writes that no ref reaches before a publish. A rejected stage writes nothing.
- A10 Realize results create a candidate batch with `putObject` + trial `setHead` + accepted `setHead`. The kernel applies only the trial-level ops at result time (the seed authorizes trial work); the accepted-level ops wait for a publish. This changes a ref outside a published batch, which P1 forbids by letter. FND-015.
- A11 `revise publish` of a batch with no accepted-level op needs no review (trial publication under seed authority). Any accepted-level op needs the exact batch accepted under its contract.
- A12 Expected pins (`expects`): an anchor the batch itself writes is compared with the accepted head only (`digest: "none"` means "no accepted head existed"); any other anchor is compared with its accepted digest, else its trial digest. This is the conservative same-base rule of U36 without making a candidate stale against its own trial head.
- A13 Stored tables beyond P1: `acceptances` (one record per published batch), `evaluations`, `returns` and `attempts`. They are append-only records of events, not derived status, so L8 is kept in spirit, but they are stored. They exist because current acceptance, section status and node readiness are derived from them.
- A14 Contracts are objects. A staged contract is usable only when something pins it (policy trial contracts, a plan node, slice or aggregate, an idea seed, a return binding). A batch cannot be reviewed under a contract it introduces (`K5-contract-authorized`). Review itself does not check pinning; publication does. Core 6 "silent weakening".
- A15 Contract revisions may only append required checks (same criteria and same check records kept). Changing or removing one needs `policy.authority.consequential`. Core 6, F20.

## Judgments, trust and acceptance

- A16 L13: `Judgment.counted` stores the authority check made once at recording time (current qualification ref, scope, assessor identity, independence). Current acceptance is derived: every judgment's qualification must still be the current, active revision (`qualificationCurrent`). K-predicates read `counted`, never today's revocation set. FND-017.
- A17 Independence (P8): the assessor must not be the batch's producer, author, producing attempt's actor or requester; the qualification must not have been created by the assessor nor rest on evidence the assessor judged (`qualifiedAt`).
- A18 `Qualification` carries `createdBy` (the actor that published it; `policy` for seeded ones). Core 3 has no author field; P8 needs one.
- A19 Assessor kind comes from `policy.assessors[qualification.assessorVersion]`: `runner` (no actor, no slot), `codex` (a leaf actor), `human` (awaits `humanDecision`). The kernel reads `Check.method` only for `human` (P10).
- A20 P9 is read literally: acceptance uses the latest evaluation whose required slots are all judged; a newer incomplete evaluation changes nothing until it completes. FND-016.
- A21 A verified return needs at least one cited candidate batch that is accepted under its own contract (evaluation complete, all slots accept, qualifications current). The candidate need not be published. An unresolved return needs nothing. Core 5.
- A22 A contradiction finding adopted by a batch must come from an accepted evaluation and from an experiment that does not declare the tested anchor in its input pins or node needs (`K5-contradiction-valid`). Core 6 "experiment pass distinct from hypothesis truth", verification R08. FND-013.

## Actors, resources, scheduling

- A23 Fuel: every actionable request (decompose, realize, review, revise, return) costs one step from the sender's free balance; `send` costs nothing. A rejected request is charged iff the sender passed the L3 sender check (known, running, Neon, holds its assignment). Unknown, closed, queued, waiting or leaf senders are not charged, because nobody can pay. A review may draw its fuel and reservations from `reserve:review`. FND-014.
- A24 A return costs one step, so a scope that spent its last step cannot close itself. FND-014.
- A25 Every `running` actor holds one worker slot, Neon turns included. Deterministic runners hold none. `dispatch` gives a slot, `yield` releases it (P7). `yield` is a runtime event, not a tool. Core 8.
- A26 A retained rolling module can be run again: `decompose` with `reuse` creates a new Neon invocation on an existing child Idea and allocates no records. The return binding belongs to the actor (this run), not the Idea. Core 5 "a module remains available for a later authorized run".
- A27 Rolling-admission authority covers an Idea and its descendants (checked along the ancestry); essential and trust authority are exact-scope. A trial scope can never admit rolling scope. Core 3.2, 5.1.
- A28 The halt rule runs only on `tick`: `complete` (root contract accepted on the current root head, all needs valid), `awaiting_human` (only human slots pending), otherwise wait while any actor is queued or running or any effect is pending, else `budget_exhausted` (no live Neon has a step) or `blocked`. Core 8, L10, L11.
- A29 A late result for a settled or cancelled attempt is rejected (`K7-attempt-open`) but kept as an evidence batch (`origin: late`, no heads, no settlement). A result that is stale at commit is recorded the same way but is not a rejection. A usage above the envelope settles at the full envelope and records nothing else. These are the named exceptions to L9.

## Routing and messages

- A30 Messages are delivered synchronously inside `reduce`. `deliver` models network redelivery only and is always an idempotent no-op rejection. The inbox is cumulative.
- A31 A recipient is the live Neon of the owning Idea, else the nearest live ancestor Neon (the supervisor route). Message id is `hash(event id, rule, target, fact index)`.
- A32 The first publish of a new anchor fires M3/M7 to declared consumers (a new anchor is a change from "absent"). The publisher can be its own recipient (M3 to the DAG owner, M5 to the sheet owner), because the spec names the owner, not "someone else".

## Sections, plans and views

- A33 Sections are derived per node, slice and aggregate (P5). A node section is `accepted` only when its evaluated batch was published under the section's contract. A slice or aggregate section is `accepted` when its contract is accepted on the evaluated candidate. A reject maps to `blocked` with a `detail`; the seven viewer statuses are not extended.
- A34 K5-slice-contract-required: a batch that would complete a slice (all other slice nodes done) needs the slice contract accepted on the same candidate. This is how U28 is made structural.
- A35 Node readiness: prerequisites done, needs satisfied, no live owner; a node is `done` when a valid acceptance records its current digest. A done node cannot be realized again.
- A36 `project(state)` is the only source of views. Replay change sets are diffs of two projections.

## Misc

- A37 Hash: two 32-bit mixers rendered as 12 hex characters (no Node crypto, so the core bundles). Collisions are possible and acceptable for a prototype.
- A38 Every event is appended to the log, accepted or rejected (history of what was offered). A re-sent event id is a duplicate (`K8-event-fresh`) and changes nothing else.
- A39 Mojibake in the specs (core 3 "Rel8;1:3uationships", verification D07 "propo8;1:3useTransition", root C5 diagram) is read as "Relationships", "proposeTransition" and a blank line.

## Added while writing chapters 7-11

- A40 Staging holds back later revisions of objects that have no ref (Idea, Problem, Qualification): they are written to the store only at publish, so "latest revision" never means "staged". FND-023.
- A41 A stale realize result is recorded as an evidence batch (`origin: late`) that carries only `putObject` ops, never a ref op, so no K predicate can mistake it for a head change.
- A42 The aggregate Results Sheet section reads `accepted` when its contract is accepted on the evaluated candidate; completion needs a published acceptance under the root contract. They can disagree. FND-021.
- A43 A verified return accepts any accepted candidate as evidence, including one from another scope. FND-020.
- A44 `world/scale.ts` is a separate input with its own seed: 8 worker slots, 60 per-adapter outputs (AD01..AD60) so disjoint accepted work stays possible, and a larger budget. The hand chapters keep 3 slots because chapter 5 needs a fourth live call to be refused. It is deterministic (seeded PRNG, no clock) and serialized as data like every other world.
- A45 The mock policy at scale picks by weighted choice among enabled work (fan-out, direct node work, prototype iteration, probes) and records a reason code on each request; the chance of an illegal probe is a seeded fraction (about 5 percent). The guard each probe must hit is fixed at generation time, and the generator fails if the kernel disagrees.
- A46 Runner assessors cost units but no fuel steps at scale (the deterministic probes are not model calls); Codex slots cost one step.
- A47 A Neon scope at scale that is reused for a nested research child sizes the child's budget from its depth (units 40+30(8-d), steps 30+24(8-d)); a parent only spawns a child it can afford with a margin, so no scope strands itself (FND-014, FND-024).
