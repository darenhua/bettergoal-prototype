# v0.6 dashboard view-model

This document defines what the dashboard renders and how the server derives it from the replay. The code is `v06/web/server/view-model.ts`. It exports a pure `toViewModel(replay) → ViewModel` and `viewAt(vm, i)`. The test is `v06/web/server/view-model.test.ts`. Run it with `npx vitest run --root v06/web server/view-model.test.ts`. The test covers the viewer fixture (`v06/web/server/fixture.json`) and the core's own export (`v06/replay/fixture.json`, written by `v06/export/run.ts`).

The view-model is a projection, not a second source of truth (design L8). It holds no state. Every field comes from a replay field or from a rule in this document. When the replay carries a field listed in section 8, the server uses that field. Otherwise a fallback derives the same shape from the per-frame projections. The fallbacks scan every frame, so they suit fixtures. A large run must supply the section 8 additions.

Visual decisions belong to `docs/v06/design-system.md`. The view-model emits only semantic values, such as a status, a change kind or a weight. The client maps each value to a token from that file. The UI defaults to the light scheme, `:root[data-scheme="light"]`.

## 1. The shape

The replay stores full projections on every frame (design §3). That copy cannot scale to thousands of tree nodes across thousands of frames, and the panes need identity over time, not snapshots. The view-model therefore keeps each entity once, with a `born` frame and change lists.

A change list is a `Changes<T> = [frame, value][]`, sorted by frame. A value holds from its frame until the next entry. `at(changes, i)` reads it with a binary search. `viewAt(vm, i)` resolves all four panes for frame `i`. Frame `i = -1` is the blank start screen before the seed. A small per-frame record, `FrameVM`, holds what happens at that frame: the event, the focus node, the frontier, the judgments, the row change set and the choice.

```ts
type ViewModel = {
  start: { command: "/better-goal"; goal: string; scenario: string }
  chapters: { id; title; useCases; from; to }[]
  frames: FrameVM[]                 // one per replay frame
  beats: Beat[]                     // what the player steps through (section 6)
  timing: { rawMs; totalMs; targetMs }
  tree: TreeNode[]                  // frontier pane
  workbench: Workbench[]            // materializations pane, live rows per Idea
  lineages: Lineage[]               // materializations pane, prototype history
  prototypes: Record<id, Prototype>
  plans: Record<planId, PlanDoc>    // DAG documents, nested by id
  agents: AgentFile[]               // subagents pane, depth-first listing
}
```

**Serving.** Everything except `frames` is static for a run. The server should send the static part once, for example at `GET /api/vm`. It should page `frames` and `beats` the same way `/api/replay/frames` pages today. This document does not wire the endpoint. Another agent owns `server/app.ts`.

## 2. Start screen

**Message.** "Give the system a goal, and watch it work."

**Questions the viewer can answer.** What goal will run? How do I start it?

**View-model.** `start: { command: "/better-goal", goal, scenario }`. The goal is `meta.goal` when the replay has it. Otherwise it is the label of the root problem, then `meta.scenario`.

**Rendering contract.** The screen is the agent-view prompt box from design-system §7. It has a 1px `--line` border, a `>` prefix and block caret in `--accent`, and the text `/better-goal` pre-filled. The status line below it shows the scenario and the frame count.

The send button sits beside the box. It is solid `#2F6690` (the light-scheme `--accent`) with `#FFFFFF` text, about 6.3:1 contrast. This is the user's override of the "primary is paper" rule. True Columbia blue `#B9D9EB` stays a fill for tiles, selection and flash tints.

Pressing the button or Enter shows `viewAt(vm, 0)` and starts playback. Nothing is drawn before then, because `viewAt(vm, -1)` is empty.

## 3. Left pane: materializations

**Message.** "The goal advances through a lineage of throwaway prototypes, and each new version keeps what the judgments approved."

**Questions the viewer can answer.**
- What is each Idea's working state right now: its Spec anchors, plan DAG, Results Sheet sections, trust and output revisions?
- Which prototype version is current, and is it trial or accepted?
- Which event and which judgments moved each version, and when?
- What did each version keep from its parent, and what did it throw away?
- For a selected version, what were its plan DAG, Spec anchors, sections and trust when it was made?
- Which rows changed on this frame, and which propagation rule changed them?

**Mapping from core terms.** The pane has two layers.
- The workbench is the live state of one Idea's materializations. It exists from the seed frame, before any prototype.
- A prototype is one non-seed revision of an Idea's `output` artifact. It is pinned to the control revisions that were current when the revision appeared.

One lineage holds the prototypes of one Problem. Without a problem link it holds the prototypes of one Idea. A trial Idea's outputs are throwaway prototypes. A rolling Idea's outputs compound. Question 1 in section 9 asks the user to confirm this mapping.

**View-model.**

```ts
type Workbench = { idea; depth; born; artifacts: ArtifactRow[]; sections: SectionRow[]
                   anchors: AnchorRow[]; plan: Changes<planId | null> }
type ArtifactRow = { id; role; path; born; revisions: RevRow[] }
type RevRow = { id: "mat@rev"; rev; snapshot; producer; born
                head: Changes<("trial"|"accepted")[]>; stale: Changes<boolean>; judgments: Changes<string[]> }
type SectionRow = { id: "sec:<target>"; target; born; status: Changes<string>; contract: Changes<string> }
type AnchorRow = { id: "<artifact>#<anchor>"; artifact; text: string | null; born; last: Changes<ChangeKind> }

type Lineage = { id; idea; depth; prototypes: string[] }            // v1, v2, ...
type Prototype = {
  id; lineage; version; idea; problem; parent; output: { id; rev; snapshot; producer }; born
  status: Changes<"trial"|"accepted"|"stale"|"superseded"|"discarded">
  movedBy: { frame; to; event; actor; judgments: string[] }[]
  fate: "open"|"kept"|"discarded"; kept: string[]; discarded: string[]
  concepts: { controls: { spec?; dag?; results?; trust? }; plan; spec: Anchor[]; sections: Section[]
              trust: { rev; qualifications } }                      // pinned at birth
}
type PlanDoc = { id: "<dag>@<rev>"; idea; dag; nodes: PlanNode[]
                 delegations: { node; idea; plan }[]; source: "replay" | "derived" }
type PlanNode = { id; objective; after: string[]; section: "sec:<id>" | null
                  delegate: { idea; plan: planId | null } | null }
type Change = { id; kind: "added"|"revised"|"stale"|"invalidated"|"accepted"|"rejected"; rule?; cause? }
```

**Derivation rules.**
1. The server builds workbench rows from each frame's `materializations`. A revision row tracks its head markers, its stale flag and the judgments the core pins to it (`RevisionView.judgments`). A section row tracks status and contract. An anchor row exists for each `<artifact>#<anchor>` id that the core's change set names, when that id is not a plan node. Anchor text needs the anchor documents in section 8.
2. The workbench `plan` is the owner's current DAG revision. The current revision is the trial head, then the accepted head, then the highest revision. When the frame has `dags` (the core's `DagDoc[]`), each DAG revision becomes a `PlanDoc` with `source: "replay"`. A node with `delegatesTo` gets `delegate.plan`, the plan of its `childDag`'s current revision on that frame. The links are rebuilt on every frame. When a node gains a delegation, or the child DAG revises, the parent gets a new plan variant (rule 3), so the nested DAG shown at frame `i` is always the one current at frame `i`.
3. Plans are DAG in DAG. The UI expands a delegating node's child plan inline under the node, recursively, by id. Under design P1, delegation is a ref, so a delegation can change without a new DAG revision. A plan whose body changes under the same revision therefore gets the id `<dag>@<rev>.f<frame>`. An identical body reuses its stored id. Without `dags`, the server derives plans from the graph. Plan nodes are graph nodes of type `node` that have a `realizes` or `part` edge from the Idea. `after` comes from `prerequisite` or `needs` edges between two nodes of the same plan.
4. Plan node status lives on the tree node with the same id. Section status lives on the workbench row named by `section`. A `PlanDoc` is structure only.
5. When `replay.prototypes` exists, the server uses it. Otherwise each output revision whose producer is not `seed` becomes a prototype. The seed authorizes trial work only (L2), so a seed revision is not a prototype.
6. Prototype status on each frame comes from head markers. A stale revision is `stale`. An accepted head is `accepted`. A revision behind a newer accepted revision is `superseded`, even if the trial head still points at it. A trial head is `trial`. A revision with no head behind a newer revision is `superseded`.
7. `movedBy` records each status change after birth. It lists the event kind and actor of that frame, and the judgments that caused the change. The judgments are the ones newly pinned to the revision since the previous change. When the replay pins no judgments, the fallback uses the judgments born in the window inside the Idea's own subtree.
8. `fate` is `kept` when the final status is `accepted`, `discarded` when it is `superseded` or `discarded`, and `open` otherwise. Nothing is "thrown away" by deletion. Evidence is never deleted.
9. `kept` and `discarded` (anchor and row ids) come only from the replay. No sound fallback exists. `concepts.spec` also comes only from the replay, so it is empty on today's core data, although the workbench already shows anchor rows by id.
10. `FrameVM.changes` is the row-flash set. The core already emits it (`export/changes.ts`), and the server passes it through. Its row ids are `mat@rev`, `sec:<target>`, anchor ids (Spec anchors, plan nodes, slices) and actor ids. An actor change flashes the row in the subagents pane. Without `changes`, the server compares consecutive frames with the same ids. It attaches a rule only when the rule for that row family was delivered on the frame: M4 for plan nodes and DAG, M3 for Spec, M5 for sections, M7 for output and M8 for trust. It also adds `{ id: focus, kind: "rejected" }` for a rejected request.

**Motion.** A changed row flashes once over at most 400 ms (design-system §9).

| Change kind | Flash token |
|---|---|
| `stale`, `invalidated` | `--warn-bg` |
| `rejected` | `--err-bg` |
| `added`, `revised`, `accepted` | `--accent-bg` |

An accepted row then keeps its `--ok` status word, so the flash needs no fourth color.

With reduced motion, a 1px marker replaces the flash.

## 4. Top right: the frontier

**Message.** "This is the whole search, and this is where it is working right now."

**Questions the viewer can answer.**
- How large is the search, and where is it deep or wide?
- Which node is being processed now, and where did the search come from?
- Which nodes are on the frontier, which means ready to act on?
- Where did judgments land on this frame, and did they accept or reject?
- When paused, what could the actor do at the focus node, what did it do, and why were the other options disabled?

**View-model.**

```ts
type TreeNode = { id; parent: string | null
                  kind: "problem"|"idea"|"artifact"|"node"|"slice"|"judgment"|"attempt"
                  role?; lifetime?: "trial"|"rolling"; weight: 1|2|3; born
                  status: Changes<"open"|"seed"|"trial"|"accepted"|"stale"|"rejected"|"blocked"|"discarded">
                  essential: Changes<boolean> }
// per frame, in FrameVM
focus: string | null; focusSource: "replay"|"request"|"actor"|"born"|"carry"|"none"
frontier: string[]; judged: { id; status }[]; touched: string[]
choice: { actor; at; options: { kind; target; anchor?; enabled; guards }[]; taken: number | null
          rationale: string[]; source: "replay"|"chosen"|"prev-frame"|"same-frame" } | null
```

A `TreeNode` has no label field. The tree carries no text, by requirement. The encoding follows.

| Channel | Encodes | Token |
|---|---|---|
| Fill | status | `accepted` uses `--ok`. `rejected` and `blocked` use `--err`. `stale` uses `--warn`. `trial` uses `--ink-2`. `open` and `seed` use `--ink-4`. `discarded` uses `--line`. |
| Shape | kind | problem diamond, Idea circle, artifact square, plan node triangle, slice cross, judgment star, attempt dot |
| Size | `weight` | 3 is a problem or a rolling Idea. 2 is a trial Idea or an artifact. 1 is everything else. |
| Ring | essential | 1px `--ink` |
| Outline | trial lifetime | dashed |
| Focus | the current node | `--accent` outline, the focus-outline use the design system allows |
| Frontier | ready targets | 1px `--ink` outline, pending question 3 |
| Judged | judgments on this frame | one flash in `--accent-bg`, or `--err-bg` for a reject |

The design system says status color must be paired with a glyph or word. A text-free tree cannot do that. Question 3 in section 9 raises the conflict. The layout is computed once over the final tree, so nodes do not jump while the replay plays. Question 4 asks which layout to use.

**Derivation rules.**
1. When `replay.tree` exists, the server passes it through. Otherwise the server builds the tree from the graph. A node is born at the first frame it appears. Its parent is the first already-placed candidate, chosen in this order:
   - An Idea's parent is the problem that `selects` it, then a `delegates` source.
   - A problem's parent is the Idea that has a `part` or `support` edge to it.
   - A judgment's parent is its `judges` subject.
   - A slice's parent is the parent of the first node it `governs`.
   - Any other node's parent is a `realizes` or `part` source, then a `support` or `governs` source.

   A candidate must already be placed, so no cycle can form. An orphan is retried on every later frame. A problem with no `part` or `support` parent is a root. A node that is still an orphan at the end becomes a root.
2. Status maps from the graph node's `status` string. The values `accepted` and `pass` map to `accepted`, `reject` maps to `rejected`, and an unknown value maps to `open`.
3. The focus is `frame.focus`, which `run.ts` already emits. Without it, the server tries each of these in order and takes the first id that is a live tree node: an id in the event's request (with `@rev` removed), the acting actor's `target`, a token in its `assignment`, the first node born on this frame, and the previous focus.
4. The frontier is `frame.frontier` when it is present. Otherwise it is the targets of the enabled templates plus the targets of running actors. Today's frame exposes one actor's templates, so this fallback undercounts.
5. `judged` lists the judgment nodes born on this frame. `touched` lists the nodes whose status or essential flag changed on this frame.
6. A choice comes from `frame.choices` when it is present. Runtime events get no choice. On a request frame, `run.ts` puts the actor's pre-decision exposure in `actionSpace` and names the template it took in `actionSpace.chosen`. The server sets `taken` to that template's index, with `source: "chosen"`. For an older replay without `chosen`, the server uses the previous frame's exposure when it shows the same actor, and this frame's exposure otherwise. `taken` is then the template that matches the request's kind and target, or `null`. The server never guesses a match.
7. Selecting the focus node while paused opens the choice prompt (design-system §7). It numbers the options. It marks the option taken with `❯`. It shows each disabled option with its failing guard ids, and the rationale tokens underneath.

Rationale tokens are reason codes that the mock Neon policy declares, such as `cheapest-ready` or `unblock-stale`. They are not model reasoning. Root C5 forbids showing hidden chain of thought.

## 5. Bottom right: subagents

**Message.** "This is who is working, under whom, with what budget, and what is waiting for them."

**Questions the viewer can answer.**
- Which agents exist, and who spawned each one?
- Which agents hold a worker slot now?
- Which agents are queued, running, waiting or closed?
- How much of each agent's budget is free, reserved or spent?
- Which inboxes have messages waiting?
- What is each agent working on?

**View-model.**

```ts
type AgentFile = { id; role: "neon"|"claude"|"codex"; parent: string | null; depth; born
                   life: Changes<string>; slot: Changes<boolean>; budget: Changes<{ free; reserved; spent }>
                   inbox: Changes<number>; assignment: Changes<string>; target: Changes<string | null> }
// per frame: FrameVM.messages: { to; rule }[]
```

**Derivation rules.**
- `replay.agents` is used when present. Otherwise each actor is born at the first frame it appears.
- The listing is depth-first by `parent`, so the client draws it with the `├─ └─` glyphs of the docs tree (design-system §6).
- Each row is a "file". It shows a role tag chip (`neon`, `claude` or `codex`) and the actor id. The row ends with compact badges: life, a slot pip, a free, reserved and spent bar, and the inbox count.
- Hovering over a row highlights its `target` in the frontier.
- A message delivered on this frame pulses the recipient's inbox badge once. A change with an actor id flashes the row.
- Budgets pass through unchanged. Some viewer-fixture budgets are negative, which is a fixture bug.

## 6. Animation and timing

A long run must be watchable, and the frontier must visibly move from place to place. The player steps through beats, not frames.

1. Each frame has a salience:
   - The first frame of a chapter is `chapter`.
   - A rejected request is `reject`.
   - A frame with a judgment, or a `humanDecision`, is `judgment`.
   - A `dispatch`, `deliver`, `tick`, `yield`, `timeout` or `cancelAck` frame is `runtime`.
   - Any other frame is `decision`.
2. Consecutive runtime frames in one chapter merge into one beat, with at most 8 frames per beat. Every other frame is its own beat.
3. Base durations are 1800 ms for a chapter title card, 1500 ms for a reject, 1200 ms for a judgment, 700 ms for a decision and 250 ms for runtime.
4. When the sum exceeds `targetMs`, five minutes at 1x, the server scales every beat down to fit, with a floor of 80 ms. The speed control multiplies on top of that.
5. `Beat.route` is the tree path from the previous beat's focus to this beat's focus, through their lowest common ancestor. The client moves the focus highlight along the route during the first 30% of the beat. That movement is the visible "bounce".
6. Within a beat, the client applies `viewAt` for the beat's last frame. Row flashes from every frame in the beat play together.

## 7. Interaction

- Start: press Enter in the prompt box, or click the send button.
- Play and pause: press Space or `[P]`. Playback pauses at the end and at every `finding` frame.
- Step: press Left or Right to move one beat. Hold Shift with an arrow key to move one frame. Press `[` or `]` for the previous or next chapter. Press Home or End for the first or last frame.
- Select: clicking a node in the frontier selects it. Selecting the focus node while paused opens its choice prompt. Any other node shows its id and status in a one-line caption. Clicking a prototype opens its pinned concepts. Clicking an agent row highlights its target.
- Drill into nested DAGs: press Enter or click a delegating plan node to expand its child plan inline. Press Backspace to collapse one level. Press Esc to close the concepts panel.
- Follow: `[F]` turns follow-focus on or off. When follow-focus is on, the frontier pans to keep the focus node in view.

Shortcuts appear as bracketed hints, as design-system §6 specifies.

## 8. Additions that replay.json and runReplay must provide

Every field below is optional in `view-model.ts`. When a field is present, it replaces the fallback.

**Already emitted by `run.ts`.** The server uses these today: `frame.focus`, `frame.changes` (with `rule` and `cause`), `frame.dags` (nested through `delegatesTo` and `childDag`), `actionSpace.chosen`, `actors[].target`, `messages[].from` and `RevisionView.judgments`.

**Still needed.**

| Addition | Where | Shape | Why |
|---|---|---|---|
| Chosen template kept | `actionSpace.templates` | always include the template `chosen` names | `run.ts` drops templates whose target is a batch or anchor id, such as `B:draftS0` or `S0#risk`. On those frames `taken` is `null`. |
| Per-actor choices | `frame.choices` | `{ actor, at, options, taken, rationale: string[] }[]` | Adds rationale tokens and every Neon that decided. |
| Frontier set | `frame.frontier` | every enabled template target across all live Neons | The fallback sees one actor. |
| Frontier tree | `replay.tree` | `TreeNode[]` with stable ids, `parent`, `born`, and `status` and `essential` change lists | Replaces the parent-precedence guess. Removes the per-frame graph copy. |
| Workbench | `replay.workbench` | `Workbench[]` | Removes the per-frame materializations copy. |
| Agents | `replay.agents` | `AgentFile[]` | Removes the per-frame actors copy. |
| Spec anchor documents | `replay.workbench[].anchors[].text`, or a per-revision `SpecDoc` like `DagDoc` | anchor id, text, criteria, digest | Anchor rows have no text today. |
| Prototype lineage | `replay.prototypes` | `{ id, problem, idea, output, parent, born, status, movedBy, controls, plan, fate, kept, discarded, spec, trust }[]` | Adds problem-level lineages with alternative trial Ideas, the kept and discarded lists, and trust qualifications. |
| Goal text | `meta.goal` | the root objective | The start screen. |

**Scale.** At the "massive" target, design §3's full projections per frame pass the 15 MB limit. With 300 actors over 10,000 frames, the actors array alone holds 3 million records. A large run must therefore emit `tree`, `workbench`, `agents`, `plans` and `prototypes` once, with change lists. It may then omit `graph`, `materializations` and `actors` from frames. A test proves that `toViewModel` gives the same panes from the once-emitted form as from the per-frame form.

The target run has these sizes:
- 2,000 to 5,000 frontier tree nodes, with at least 1,500 problems and Ideas together
- 200 to 400 actors across Neon, Claude and Codex, under 8 worker slots
- 3,000 to 10,000 frames
- tree depth 6 to 8, with a fan-out of 3 to 6
- at least 50 concurrently enabled frontier targets for long stretches

**Long generated chapter.** The world needs a chapter 11, "Generated campaign". A seeded PRNG drives it, so it is reproducible. Mock Neon picks each next request from the real `expose()` output, using a small declared policy, and records a rationale token for the pick. The kernel still decides legality, and about 5% of requests should be near-neighbor illegal requests. The chapter should include these events:
- several root prototype versions, with at least 3 discarded trial Ideas per accepted one
- a replan cascade that makes declared consumers stale (M3, M4 and M7)
- a trust revocation (M8) that withholds acceptances across a subtree
- a sustained period of parallel work at the worker-slot limit

## 9. Open questions for the user

1. **Prototype unit.** Is a prototype one revision of an Idea's output, pinned to its controls, as defined here? The alternative is one Idea, either trial or rolling, so that alternatives become siblings in the lineage. `replay.prototypes` supports both shapes, but the fallback uses the first.
2. **Nested lineages.** Should the left pane show only the root problem's lineage, with nested modules reached through the plan DAG? Or should it list every lineage, indented by depth?
3. **Status color and accent in the tree.** The design system requires status color to be paired with a glyph or word, and the frontier tree has no text. Is shape plus color acceptable there, with the word shown on hover and in the paused caption? The frontier set would also read better as a faint `--accent-bg` halo than as an ink outline, but the design system does not list that use of Columbia blue. May the frontier use it?
4. **Frontier layout.** Should the tree be radial, a tidy top-down tree, or an icicle? A radial layout fits thousands of nodes best in a square pane. A tidy tree makes the "bounce" easiest to read.
5. **Watch time.** Is five minutes at 1x the right length for a full run?
6. **Closed agents.** Should closed agents collapse in the subagent tree, as a filesystem collapses directories, or stay visible?

## Coordinator decisions on the open questions (2026-12-08; the user may override any of these)
1. A prototype is one output revision. Alternative Ideas for the same Problem are drawn as sibling branches of the lineage, so both readings are visible.
2. The left pane leads with the root lineage. Child lineages are listed beneath it, indented by depth and collapsed by default, and expand on click.
3. The frontier tree uses shape plus color with no text. The status word appears on hover or in the paused selection panel. A faint Columbia-blue halo marks the frontier and focus; that counts as an active marker, which the design system allows.
4. The tree is radial (a tidy radial tree, fixed layout per node id), because it must hold thousands of nodes in one pane.
5. A full run is about five minutes at 1x, with 0.5x, 2x, 4x and 16x speeds and chapter jumps.
6. Closed agents are dimmed and collapse after they settle. A toggle shows them again.
