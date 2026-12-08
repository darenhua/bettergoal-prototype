// Contract v3: executable invariants I01–I13.
//
// - `invariantViolations(s)` checks every "state" clause over one State.
// - `transitionViolations(prev, next)` checks every "transition" clause over one step; the step's
//   event is the last entry of `next.log`. FV05 calls both after every accepted or rejected event.
// - "deferred" clauses need a reducer or projection and are checked by the named later phase.
// - "assumption" clauses are documented, not executable, with the reason.
//
// These predicates are the specification. core/ never imports this file (it would make the
// reducer check itself). Ordinary tests import it at runtime; core/ and the oracle import types only.

import type {
  AgentId, DagId, JudgmentId, NodeId, QualificationId, Ref, SheetId, SlotId, SpecId, SubjectKey, VersionedId,
} from "./ids.js";
import type {
  AcceptanceBasis, Assessor, Attempt, Author, DagArtifact, Judgment, QualificationKey, ResultsArtifact, Standing, Subject, VerifierSlot,
} from "./records.js";
import type { HaltReason, State, ProtectedState } from "./state.js";
import { AGENT_ROLES, AUTHORS, type Event, type EventKind } from "./events.js";

export type InvariantId =
  | "I01" | "I02" | "I03" | "I04" | "I05" | "I06" | "I07" | "I08" | "I09" | "I10" | "I11" | "I12" | "I13";
export const INVARIANT_IDS: readonly InvariantId[] = [
  "I01", "I02", "I03", "I04", "I05", "I06", "I07", "I08", "I09", "I10", "I11", "I12", "I13",
];

export type ClauseKind = "state" | "transition" | "deferred" | "assumption";

type ClauseSpec = { readonly kind: ClauseKind; readonly text: string; readonly reason?: string };

/** The clause catalogue. Each I-ID is split into the clauses of its sub-spec §7 text. */
export const CLAUSES = {
  "I01.1": { kind: "state", text: "Every Ref and ID in state resolves to an existing record or version." },
  "I01.2": { kind: "state", text: "Exactly one seed Problem; every other Problem's cause resolves, and an induced Problem is listed by its inducing Idea." },
  "I01.3": { kind: "state", text: "Every Idea subproblem is a Problem induced by that Idea." },
  "I01.4": { kind: "state", text: "Every artifact version has provenance (realizes an Idea) and Spec/DAG versions represent at least one subject." },
  "I02.1": { kind: "state", text: "Each logical DAG has exactly one workspace and one aggregate sheet, shared with no other DAG and stable across revisions." },
  "I02.2": { kind: "state", text: "Each node sheet belongs to exactly one (DAG, node), is not an aggregate sheet, and the node contract pins that sheet." },
  "I02.3": { kind: "state", text: "Within each DAG revision node IDs are unique, prerequisites are local, and the prerequisite graph is acyclic." },
  "I02.4": { kind: "state", text: "The active delegation graph (current revisions, node.childDag) is acyclic and each child DAG has one active delegating node." },
  "I02.5": { kind: "state", text: "The actor parent graph is acyclic." },
  "I03.1": { kind: "state", text: "At most one root actor; every other actor's parent exists and is an orchestrator." },
  "I03.2": { kind: "state", text: "Agent.children equals the derived set of actors whose parent is that agent." },
  "I03.3": { kind: "state", text: "Reviewers are read-only: no reviewer attempt has a candidate snapshot and no artifact is authored by a reviewer." },
  "I03.4": { kind: "state", text: "A reviewer names its review target and is not a descendant of the reviewed actor." },
  "I03.5": { kind: "state", text: "One reservation per actor and at most one terminal attempt per reservation." },
  "I03.6": { kind: "state", text: "An actor is returned/closed iff its reservation has its single attempt; active actors have none." },
  "I03.7": { kind: "state", text: "Every Spec and DAG version is authored by seed, root or an orchestrator agent (executors and reviewers never plan)." },
  "I03.8": { kind: "state", text: "Every actor's assignment names a node of its assigned DAG revision, and assignment.contract is that node's contract (contract v3.5, G0 r5 F2): a spawn pins node.contract, so an attempt of a refined sheet cannot be made under a stale pin." },
  "I03.T1": { kind: "transition", text: "An accepted event's actor kind and agent role are permitted for its kind; spawn children and steering targets are the sender's children." },
  "I03.T2": { kind: "transition", text: "An accepted agent-authored event was sent by an actor that was running in the pre-state (contract §8.1 rule 7): a queued or waiting actor does no work until dispatch makes it running." },
  "I04.1": { kind: "state", text: "Every valid accepted subject has a basis whose contract has at least one required slot, and the basis names a judgment for every required slot." },
  "I04.2": { kind: "state", text: "Every basis judgment is an applicable accept: same subject, same contract version, same slot, exact qualification key, unrevoked qualification." },
  "I04.3": { kind: "state", text: "No valid accepted subject has an applicable reject or uncertain judgment on a required slot under its basis contract; confidence is never read." },
  "I05.1": { kind: "state", text: "A Results contract revision keeps every criterion and every required slot (same keys) unless root-authored." },
  "I05.2": { kind: "state", text: "A Problem revision keeps every criterion unchanged unless root-authored." },
  "I05.3": { kind: "state", text: "No subject is accepted on a judgment by its own author (artifact author or the attempt's agent)." },
  "I05.4": { kind: "state", text: "Qualifications are granted only by seed, root or controller, never by an agent; a non-seed qualification cites evidence or supporting judgments, none by the qualified key; each cited judgment is an accept under an existing, unrevoked qualification of its own key, and each cited ref has standing authorized or accepted and is not invalid." },
  "I05.5": { kind: "state", text: "A revocation cites support under the same rule as I05.4, none by the revoked key, so a veto is never cleared without authoritative evidence (A15)." },
  "I05.6": { kind: "state", text: "Every judgment's assessorKey is bound to its assessor: an agent assessor is a reviewer judging its own review target under the key fixed at its spawn; every key is listed in policy.assessorKeys for its assessor class (reviewer, verifier for test-runner and fixture, human)." },
  "I05.T1": { kind: "transition", text: "Every version or qualification an accepted event appends carries the author stamped from the event actor: seed for seed, root, controller, or the sending agent with its role." },
  "I05.T2": { kind: "transition", text: "Every judgment an accepted event appends carries the assessor and key stamped from the event actor: a verifier's id and key, root with a human key, or the sending reviewer with its spawn-fixed key." },
  "I06.1": { kind: "state", text: "Every dependency of a valid accepted subject holds: an acceptance dependency is valid and accepted, a premise (the Idea a node realizes, a DAG's target Spec, a Spec's selected Ideas and assumptions) is not invalid, transitively. While the subject is itself current, its dependencies are current too, except an Idea premise." },
  "I06.2": { kind: "state", text: "No valid accepted subject relies on a revoked qualification." },
  "I06.3": { kind: "state", text: "A valid accepted subject's basis contract is the current version of its own sheet (sheetOf, contract §6.1): a node's results sheet, a DAG's aggregate sheet, an other artifact's producing node's sheet. A subject with no sheet is never accepted." },
  "I06.4": { kind: "state", text: "A valid accepted subject's basis.deps equals its validity edges (an artifact's dependsOn, an Idea's problem, deps and reuses, a node's prerequisites in the same revision, and the premises: a node's Idea, a DAG's target Spec, a Spec's selected Ideas and assumptions), plus exactly one child-DAG aggregate key for a delegating node, and nothing else." },
  "I06.T1": { kind: "transition", text: "Every standing a step newly accepts is accepted by a commit or integrate whose ID is basis.event, and was fresh in the pre-state: not invalid, not already valid accepted, current, acceptance dependencies accepted and current, premises not invalid, contract current, qualifications unrevoked, epoch current, base = head, attempt not an observation. For an integrate the attempt is also a completed attempt of the payload's node on a work reservation (contract v3.5, G0 r5 F3)." },
  "I06.T2": { kind: "transition", text: "An accepted commit newly accepts only its payload subject, and an accepted integrate only its node (G0 r3 N4, contract v3.5): a commit of X never also accepts Y." },
  "I07.1": { kind: "state", text: "Every stale subject's cause is in its own basis (a dependency that is invalid or superseded, a qualification it used, or its superseded contract), or, with no basis, an invalid structural dependency; a node is never stale for the supersession of a node in its own DAG revision or of the Idea it realizes: no over-invalidation." },
  "I07.2": { kind: "state", text: "Every falsification names a different, accepted experiment, every authority judgment is an applicable accept on a required slot of that experiment, and the cause cites an invalidated_assumption finding on the exact subject inside one authority judgment." },
  "I07.3": { kind: "state", text: "A hypothesis tested by an experiment node is never accepted by the same event that accepted the experiment." },
  "I07.4": { kind: "state", text: "Every rejection cites an existing reject judgment on that subject." },
  "I07.5": { kind: "state", text: "Invalidation cascades: a subject with recorded standing whose structural dependency or premise is invalid, transitively, is itself invalid (no under-invalidation, Ideas included)." },
  "I08.1": { kind: "state", text: "Version arrays are contiguous (v = index + 1), keyed by their own ID, and `previous` points to v − 1." },
  "I08.2": { kind: "state", text: "Non-duplicate log entries have unique event IDs; every duplicate entry repeats an earlier ID." },
  "I08.3": { kind: "state", text: "Sheet ledgers list each attempt and judgment at most once." },
  "I08.T1": { kind: "transition", text: "History is append-only: versions, judgments, attempts, snapshots, integrations, qualifications, revocations, ledgers and log keep their prefix; an invalidation is never cleared." },
  "I08.T2": { kind: "transition", text: "A rejected or duplicate event leaves the protected state unchanged." },
  "I08.T3": { kind: "transition", text: "An event whose ID was already processed is recorded as a duplicate." },
  "I08.T4": { kind: "transition", text: "A review item moves only as contract §8.2 says (contract v3.5): checkpoint sets status collecting and replaces its evidence, tick makes a planned or collecting item due at due <= to ready, raiseQuestion appends one open question and sets blocked, submitFeedback answers open questions (open to answered only) and sets decided when none remain open. No other event changes an item; items are never removed; id, dag, checkpoint, createdBy and due never change; questions are never removed or reordered." },
  "I08.D1": { kind: "deferred", text: "Replaying the log from the seed yields the same canonical state.", reason: "Needs the reducer; checked by FV04 S10 and FV05 replay." },
  "I09.1": { kind: "state", text: "free, reserve, spent and every held/charged amount are non-negative integers." },
  "I09.2": { kind: "state", text: "free + reserve + Σ held(open) + Σ charged = initial." },
  "I09.3": { kind: "state", text: "spent = Σ charged." },
  "I09.4": { kind: "state", text: "A child reservation has an existing parent, deadline ≤ parent deadline and envelope ≤ parent envelope; source = parent iff it has a parent." },
  "I09.5": { kind: "state", text: "Only review reservations draw from the review reserve." },
  "I09.6": { kind: "state", text: "A settled reservation holds nothing; charged ≤ envelope; an open one has charged 0." },
  "I09.7": { kind: "state", text: "The review reserve is conserved: reserve + Σ held(open) + Σ charged over reserve-sourced reservations = the seeded reserve, and the seeded reserve ≥ policy.reviewReserveMin." },
  "I09.8": { kind: "state", text: "A settled reservation's actor is not active (settle needs the actor returned or cancelled)." },
  "I09.T1": { kind: "transition", text: "Settle charges exactly once: accepting a settle of an already settled reservation is a violation." },
  "I10.1": { kind: "state", text: "Workspace version k > 1 exists iff exactly one integration produced it, with base = head of version k − 1 and candidate = head of version k." },
  "I10.2": { kind: "state", text: "An integration's candidate snapshot has parent = its base." },
  "I10.3": { kind: "state", text: "An integration's candidate write-set is within its node's target.allowedWrites (R7)." },
  "I10.4": { kind: "state", text: "An integration's node carries an acceptance basis that names this integration." },
  "I10.5": { kind: "state", text: "A valid accepted node whose target has allowedWrites names an integration in its basis: it was accepted by integrate, never by commit." },
  "I10.6": { kind: "state", text: "A node accepted by an integration cites, for every required slot of its basis, a judgment that names that integration's attempt: a verdict about one candidate never supports the integration of another (contract §6, attempt binding)." },
  "I11.1": { kind: "state", text: "0 ≤ fuel.remaining ≤ fuel.initial and remaining = initial − Σ fuel charged in the log." },
  "I11.2": { kind: "state", text: "Work attempts plus open work reservations without an attempt, per (node, contract version), ≤ policy.maxRetries." },
  "I11.3": { kind: "state", text: "Every log entry charges ≥ 1 fuel unless the run had already halted or exhausted fuel." },
  "I11.4": { kind: "state", text: "Zero remaining fuel implies a halt reason." },
  "I11.5": { kind: "state", text: "Actor delegation depth ≤ policy.maxDepth." },
  "I11.6": { kind: "state", text: "halt is set exactly by the halting log entry: the first accepted halt event (its reason, never fuel_exhausted) or the entry that spends the last fuel (fuel_exhausted); every later entry is not accepted and charges 0 fuel." },
  "I11.7": { kind: "state", text: "The halt reason holds mechanically (haltReasonHolds): fuel_exhausted, budget_exhausted, deadline, root_accepted, no_legal_action, blocked_on_human or cancelled, each per contract §8.2." },
  "I11.8": { kind: "state", text: "A quiet halt (no_legal_action, blocked_on_human) leaves no integrable completed attempt of a workspace-writing node that no judgment names on every required deterministic slot (contract v3.5, G1 r1): stated from attempts and judgments, without the halt frontier, so it cross-checks the frontier's verify row." },
  "I11.T1": { kind: "transition", text: "While not halted, each step strictly decreases remaining fuel and appends exactly one log entry." },
  "I11.T2": { kind: "transition", text: "After halt, a step is never accepted (so I08.T2 keeps the protected state), charges 0 fuel and leaves halt unchanged." },
  "I11.T3": { kind: "transition", text: "An accepted halt's reason holds in the pre-state, before clock = at (cancelled: the actor is root), and the step changes nothing protected except clock = at and appending its one halted effect to pendingEffects." },
  "I11.A1": { kind: "assumption", text: "Runs stop with a reason under virtual timeout/completion and finite inputs.", reason: "Follows from I11.T1 (fuel is a strictly decreasing natural) only if the driver stops at halt and the environment delivers each pending tick; that is a driver fairness assumption checked by FV04/FV06, not a State property." },
  "I12.1": { kind: "state", text: "Worker-slot holders are exactly the running actors, without duplicates, within capacity; waiting actors hold no slot." },
  "I12.2": { kind: "state", text: "A valid accepted node with a child DAG depends on that child DAG's valid accepted aggregate (the parent verified integration; no auto-accept)." },
  "I12.3": { kind: "state", text: "An active actor whose assignment is obsolete (DAG revision not current, or node removed) is marked for cancellation." },
  "I12.4": { kind: "state", text: "A waiting actor has an active child or an undelivered message, so it cannot wait forever on nothing." },
  "I13.1": { kind: "state", text: "Every attempt in a sheet ledger pins a version of that sheet, and its reservation pins the same contract." },
  "I13.2": { kind: "state", text: "An attempt's candidate snapshot descends from its reservation's base snapshot and links back to the attempt." },
  "I13.3": { kind: "state", text: "Every checkpoint in a current DAG revision has a review-queue item (created at planning)." },
  "I13.4": { kind: "state", text: "At least one basis judgment of a valid accepted DAG d@v cites a produced workspace version: version k ≥ 2 of a Workspace whose producing integration is of a node of d@v or of any revision of a DAG that d@v delegates to, transitively (the seed head, other-artifact versions, the Spec, the DAG, sheets and primitives are not evidence). That it uses its aggregate sheet is I06.3." },
  "I13.5": { kind: "state", text: "Every judgment in a sheet ledger targets that sheet." },
  "I13.6": { kind: "state", text: "Every recorded judgment's contract.id is sheetOf(subject), whichever event recorded it (recordJudgment, a reviewer's submitReturn, a submitFeedback answer; contract v3.5, contract v3 §18)." },
  "I13.D1": { kind: "deferred", text: "Projected node statuses and Results views match the log.", reason: "Needs projectResults (FV02); compared against the oracle in FV03/FV05." },
} as const satisfies Readonly<Record<string, ClauseSpec>>;

export type ClauseId = keyof typeof CLAUSES;

export type Violation = { readonly invariant: InvariantId; readonly clause: ClauseId; readonly at: string };

// ---------------------------------------------------------------- helpers

/** Canonical JSON (sorted keys): the equality and hashing basis for replay and protection checks. */
export function canonical(x: unknown): string {
  if (x === null || typeof x !== "object") return JSON.stringify(x);
  if (Array.isArray(x)) return `[${x.map(canonical).join(",")}]`;
  const o = x as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}

export function subjectKey(s: Subject): SubjectKey {
  switch (s.kind) {
    case "problem": case "idea": case "artifact": return `${s.kind}:${s.ref.id}@${s.ref.v}`;
    case "node": return `node:${s.dag.id}@${s.dag.v}/${s.node}`;
    case "judgment": return `judgment:${s.id}`;
  }
}

export function protectedState(s: State): ProtectedState {
  const { log: _log, fuel: _fuel, halt: _halt, ...rest } = s;
  return rest;
}

const entries = <K extends string, V>(r: Readonly<Record<K, V>>): [K, V][] => Object.entries(r) as [K, V][];
const has = (r: object, k: string): boolean => Object.prototype.hasOwnProperty.call(r, k);
const sameRef = (a: Ref, b: Ref): boolean => a.id === b.id && a.v === b.v;
const sameKey = (a: { assessor: string; version: number; scopeTag: string }, b: typeof a): boolean =>
  a.assessor === b.assessor && a.version === b.version && a.scopeTag === b.scopeTag;

function versionsOf(s: State, id: string): readonly { v: number }[] | undefined {
  const pick = (r: object): readonly { v: number }[] | undefined =>
    has(r, id) ? (r as Record<string, readonly { v: number }[]>)[id] : undefined;
  if (id.startsWith("p:")) return pick(s.problems);
  if (id.startsWith("i:")) return pick(s.ideas);
  if (id.startsWith("spec:")) return pick(s.artifacts.spec);
  if (id.startsWith("dag:")) return pick(s.artifacts.dag);
  if (id.startsWith("ws:")) return pick(s.artifacts.workspace);
  if (id.startsWith("sheet:")) return pick(s.artifacts.results);
  if (id.startsWith("trust:")) return pick(s.artifacts.trust);
  if (id.startsWith("art:")) return pick(s.artifacts.other);
  return undefined;
}

const refExists = (s: State, r: Ref): boolean => {
  const vs = versionsOf(s, r.id);
  return vs !== undefined && Number.isInteger(r.v) && r.v >= 1 && r.v <= vs.length;
};
const latestV = (s: State, id: VersionedId): number => versionsOf(s, id)?.length ?? 0;
const isLatest = (s: State, r: Ref): boolean => refExists(s, r) && r.v === latestV(s, r.id);

function dagAt(s: State, r: Ref<DagId>): DagArtifact | undefined {
  return s.artifacts.dag[r.id]?.[r.v - 1];
}
function sheetAt(s: State, r: Ref<SheetId>): ResultsArtifact | undefined {
  return s.artifacts.results[r.id]?.[r.v - 1];
}
const currentDags = (s: State): DagArtifact[] =>
  entries(s.artifacts.dag).flatMap(([, vs]) => (vs.length ? [vs[vs.length - 1]!] : []));

function subjectExists(s: State, subj: Subject): boolean {
  switch (subj.kind) {
    case "problem": case "idea": case "artifact": return refExists(s, subj.ref);
    case "node": return dagAt(s, subj.dag)?.content.nodes.some((n) => n.id === subj.node) ?? false;
    case "judgment": return has(s.judgments, subj.id);
  }
}

/** False when a versioned subject key names an older version than the latest (judgment keys are always current). */
function keyIsCurrent(s: State, key: SubjectKey): boolean {
  const m = /^(problem|idea|artifact|node):([^@]+)@(\d+)/.exec(key);
  if (!m) return true;
  return Number(m[3]) === latestV(s, m[2] as VersionedId);
}

function refKey(r: Ref): SubjectKey {
  if (r.id.startsWith("p:")) return `problem:${r.id}@${r.v}`;
  if (r.id.startsWith("i:")) return `idea:${r.id}@${r.v}`;
  return `artifact:${r.id}@${r.v}`;
}

/** Validity dependencies derived from structure (contract §5). The child-DAG dependency is I12.2. */
export function structuralDeps(s: State, subj: Subject): SubjectKey[] {
  switch (subj.kind) {
    case "artifact": {
      const a = (versionsOf(s, subj.ref.id) as readonly { dependsOn: readonly Ref[] }[] | undefined)?.[subj.ref.v - 1];
      return (a?.dependsOn ?? []).map(refKey);
    }
    case "idea": {
      const i = s.ideas[subj.ref.id]?.[subj.ref.v - 1];
      return i ? [i.problem, ...i.deps, ...i.reuses].map(refKey) : [];
    }
    case "node": {
      const n = dagAt(s, subj.dag)?.content.nodes.find((x) => x.id === subj.node);
      return (n?.prerequisites ?? []).map((p) => `node:${subj.dag.id}@${subj.dag.v}/${p}`);
    }
    default: return [];
  }
}

const isValidAccepted = (st: Standing | undefined): boolean => st !== undefined && st.tier === "accepted" && st.invalid === undefined;

/** Parses a subject key back into its subject. */
function subjectOfKey(key: SubjectKey): Subject | undefined {
  const n = /^node:(dag:[^@]+)@(\d+)\/(.+)$/.exec(key);
  if (n) return { kind: "node", dag: { id: n[1] as DagId, v: Number(n[2]) }, node: n[3] as NodeId };
  const v = /^(problem|idea|artifact):(.+)@(\d+)$/.exec(key);
  if (v) return { kind: v[1], ref: { id: v[2], v: Number(v[3]) } } as Subject;
  const j = /^judgment:(.+)$/.exec(key);
  return j ? { kind: "judgment", id: j[1] as JudgmentId } : undefined;
}

/**
 * Premises (contract §5): subjects a dependent relies on without needing them accepted. A node
 * relies on the Idea it realizes (validity only: an Idea revision does not supersede it); a DAG
 * relies on its target Spec (validity and currency: a Spec revision supersedes it); a Spec relies
 * on the Ideas it selects and the assumptions it lists (validity only; contract v2, D018).
 */
export function premises(s: State, subj: Subject): { readonly key: SubjectKey; readonly current: boolean }[] {
  if (subj.kind === "node") {
    const n = dagAt(s, subj.dag)?.content.nodes.find((x) => x.id === subj.node);
    return n ? [{ key: refKey(n.idea), current: false }] : [];
  }
  if (subj.kind === "artifact" && subj.ref.id.startsWith("dag:")) {
    const d = dagAt(s, subj.ref as Ref<DagId>);
    return d ? [{ key: refKey(d.content.targetSpec), current: true }] : [];
  }
  if (subj.kind === "artifact" && subj.ref.id.startsWith("spec:")) {
    const sp = s.artifacts.spec[subj.ref.id as SpecId]?.[subj.ref.v - 1];
    return sp ? [...Object.values(sp.content.selected), ...sp.content.assumptions].map((r) => ({ key: refKey(r), current: false })) : [];
  }
  return [];
}

/** Structural dependencies plus premises: the edges invalidation cascades along (I06.4, I07.5). */
const validityEdges = (s: State, subj: Subject): SubjectKey[] => [...structuralDeps(s, subj), ...premises(s, subj).map((p) => p.key)];

/** The child DAG a node delegates to, if any. */
function childDagOf(s: State, subj: Subject): DagId | undefined {
  return subj.kind === "node" ? dagAt(s, subj.dag)?.content.nodes.find((n) => n.id === subj.node)?.childDag : undefined;
}

/**
 * The Results Sheet that judges a subject (contract v3 §6.1, D029, D038). A node: its own `results`
 * sheet. A DAG version: its aggregate sheet. An `other` artifact version: the sheet of its
 * producing node, the node of the attempt of the agent that authored that version, when that
 * attempt is a completed work attempt (work reservation, disposition work) whose outputRefs list
 * some version of the artifact. The author is stamped and immutable and one actor has one attempt
 * (I03.5), so a later relisting by another agent changes nothing. Problems, Ideas, judgments and
 * Spec, workspace, Results and Trust Log versions have no sheet, so they are never committed.
 */
export function sheetOf(s: State, subj: Subject): SheetId | undefined {
  if (subj.kind === "node") return dagAt(s, subj.dag)?.content.nodes.find((n) => n.id === subj.node)?.results;
  if (subj.kind !== "artifact") return undefined;
  if (subj.ref.id.startsWith("dag:")) return dagAt(s, subj.ref as Ref<DagId>)?.content.results;
  if (!subj.ref.id.startsWith("art:")) return undefined;
  const author = s.artifacts.other[subj.ref.id as keyof State["artifacts"]["other"]]?.[subj.ref.v - 1]?.authoredBy;
  if (author?.kind !== "agent") return undefined;
  const t = Object.values(s.attempts).find((x) => x.agent === author.agent);
  if (!t || t.outcome !== "completed" || t.disposition !== "work" || s.reservations[t.reservation]?.purpose !== "work") return undefined;
  if (!t.outputRefs.some((r) => r.id === subj.ref.id)) return undefined;
  return dagAt(s, t.node.dag)?.content.nodes.find((n) => n.id === t.node.node)?.results;
}

/**
 * The DAGs a plan delegates to: every DAG reachable from the nodes of `dag` through `childDag`, following every
 * revision of each (a revision list only grows, so this set only grows).
 */
function delegatedDags(s: State, dag: DagArtifact): Set<DagId> {
  const seen = new Set<DagId>([dag.id]);
  const out = new Set<DagId>();
  const todo: DagId[] = dag.content.nodes.flatMap((n) => (n.childDag ? [n.childDag] : []));
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.add(id);
    for (const rev of s.artifacts.dag[id] ?? []) for (const n of rev.content.nodes) if (n.childDag) todo.push(n.childDag);
  }
  return out;
}

/**
 * Some judgment cites a produced workspace version of the plan of `dag` (I13.4, contract §6, D096): version k ≥ 2 of a
 * Workspace whose producing integration is of a node of `dag` itself or of any revision of a DAG it delegates to.
 */
function citesIndependentEvidence(s: State, dag: DagArtifact, jids: readonly JudgmentId[]): boolean {
  const below = delegatedDags(s, dag);
  const produced = new Set(Object.values(s.integrations)
    .filter((g) => (g.node.dag.id === dag.id && g.node.dag.v === dag.v) || below.has(g.node.dag.id))
    .map((g) => `${g.workspace}@${g.resultVersion}`));
  return jids.some((jid) => (s.judgments[jid]?.evidence ?? []).some((r) => r.id.startsWith("ws:") && produced.has(`${r.id}@${r.v}`)));
}

/** A key a basis may list: a validity edge, or the delegating node's child-DAG aggregate (I06.4, I07.1). */
function basisEdge(s: State, subj: Subject, d: SubjectKey): boolean {
  const child = childDagOf(s, subj);
  return validityEdges(s, subj).includes(d) || (child !== undefined && d.startsWith(`artifact:${child}@`));
}

/** Invalid when its own standing is, or when a structural dependency or premise is, transitively. */
function invalidAt(s: State, key: SubjectKey, seen: Set<string> = new Set()): boolean {
  if (s.standing[key]?.invalid !== undefined) return true;
  if (seen.has(key)) return false;
  seen.add(key);
  const subj = s.standing[key]?.subject ?? subjectOfKey(key);
  return subj !== undefined && validityEdges(s, subj).some((d) => invalidAt(s, d, seen));
}

/** One basis dependency (I06.1, I06.T1): a premise needs validity only; anything else needs acceptance. */
function depHolds(s: State, subj: Subject, d: SubjectKey, checkCurrent: boolean): boolean {
  const premise = structuralDeps(s, subj).includes(d) ? undefined : premises(s, subj).find((p) => p.key === d);
  if (premise) return !invalidAt(s, d) && (!checkCurrent || !premise.current || keyIsCurrent(s, d));
  return isValidAccepted(s.standing[d]) && (!checkCurrent || keyIsCurrent(s, d));
}

const ACTIVE = new Set(["queued", "running", "waiting"]);

/** The root DAG is the one the seed event installed. */
function rootDagId(s: State): DagId | undefined {
  const e = s.log.find((x) => x.event.kind === "seed" && x.disposition.kind === "accepted")?.event;
  return e?.kind === "seed" ? e.payload.dag.id : undefined;
}

/** The latest root DAG version is valid and accepted (halt reason root_accepted, G01). */
export function rootDagAccepted(s: State): boolean {
  const id = rootDagId(s);
  return id !== undefined && latestDagAccepted(s, id);
}

/** The first accepted halt event: it decided the halt (I11.6). */
function haltEvent(s: State): Extract<Event, { kind: "halt" }> | undefined {
  for (const e of s.log) if (e.disposition.kind === "accepted" && e.event.kind === "halt") return e.event;
  return undefined;
}

/**
 * Aggregate verdict of a subject under one contract version (contract §6): any applicable reject
 * gives reject, then uncertain, then accept on every required slot; an empty contract never
 * accepts. Judgments by the subject's own author never count (for a node: any agent with a work
 * attempt on it under this contract; a reviewer's review attempt is not work).
 */
function aggregate(s: State, subj: Subject, contract: Ref<SheetId>): "accept" | "reject" | "unresolved" {
  const sheet = sheetAt(s, contract);
  const required = sheet?.content.slots.filter((x) => x.required) ?? [];
  if (required.length === 0) return "unresolved";
  const k = subjectKey(subj);
  const authors = new Set<string>(subj.kind === "node"
    ? Object.values(s.attempts).filter((t) => subjectKey({ kind: "node", dag: t.node.dag, node: t.node.node }) === k && sameRef(t.contract, contract) && s.reservations[t.reservation]?.purpose === "work").map((t) => t.agent)
    : (() => { const a = authorAgentOf(s, subj, { contract, judgments: {}, deps: [], qualifications: [], event: "ev:aggregate" }); return a ? [a] : []; })());
  const revoked = revokedSet(s);
  const verdicts = required.map((slot) => {
    const js = Object.values(s.judgments).filter((j) => subjectKey(j.subject) === k && sameRef(j.contract, contract) && j.slot === slot.id &&
      applicable(s, j, slot, revoked) && !(j.assessor.kind === "agent" && authors.has(j.assessor.agent)));
    return js.some((j) => j.verdict === "reject") ? "reject" : js.some((j) => j.verdict === "uncertain") ? "uncertain" : js.some((j) => j.verdict === "accept") ? "accept" : "missing";
  });
  if (verdicts.includes("reject")) return "reject";
  return verdicts.every((v) => v === "accept") ? "accept" : "unresolved";
}

/**
 * Every required slot of `contract` has an applicable accept of `subj` that names attempt `attemptId` (contract §6 attempt
 * binding, D094). Judgments by the work's own author never count, as in `aggregate`.
 */
function acceptsAttempt(s: State, subj: Subject, contract: Ref<SheetId>, attemptId: string): boolean {
  const required = sheetAt(s, contract)?.content.slots.filter((x) => x.required) ?? [];
  if (required.length === 0) return false;
  const k = subjectKey(subj);
  const authors = new Set<string>(Object.values(s.attempts)
    .filter((t) => subjectKey({ kind: "node", dag: t.node.dag, node: t.node.node }) === k && sameRef(t.contract, contract) && s.reservations[t.reservation]?.purpose === "work").map((t) => t.agent));
  const revoked = revokedSet(s);
  return required.every((slot) => Object.values(s.judgments).some((j) => subjectKey(j.subject) === k && sameRef(j.contract, contract) && j.slot === slot.id &&
    j.verdict === "accept" && j.attempt === attemptId && applicable(s, j, slot, revoked) && !(j.assessor.kind === "agent" && authors.has(j.assessor.agent))));
}

/**
 * The halt frontier (contract v2 §8.4, D013): the candidates whose event some sender can send now
 * with a payload built from state. Both halt reasons that read the frontier require no active
 * actor, so no agent can send: every agent-sent row (investigate, decompose, plan, execute,
 * review, replan, extract) is out. Root-sent rows (refine, qualify, ask_human) need a payload
 * only the human can choose, so they never count here; an open question (ask_human) is what
 * separates blocked_on_human from no_legal_action. What remains are the verifier and controller
 * rows:
 * - verify: (node of a current DAG revision, required deterministic slot of its sheet's current
 *   contract) with a completed work attempt on that node under that contract that the slot's
 *   judgments do not cover. A node that writes a workspace is judged per attempt (contract §8.4,
 *   D094): only an integrable attempt counts, and a judgment covers it only by naming it. Any other
 *   node is covered by any judgment on (node, contract, slot). recordJudgment needs no active
 *   actor and nothing else from state.
 * - integrate: a node of a current revision or the latest version of a DAG, not invalid and not
 *   valid accepted, whose aggregate under its sheet's current contract is accept, whose validity
 *   edges hold with currency (as commit checks), whose child DAG (if it delegates) is valid
 *   accepted at its latest version, and, for a node that writes a workspace, which has a completed
 *   work attempt under that contract at its agent's current epoch, based on the current head,
 *   writing only allowed keys (as integrate checks), with an applicable accept naming it on every
 *   required slot (D094).
 */
export function haltFrontier(s: State): string[] {
  const out: string[] = [];
  const latestSheet = (id: SheetId): Ref<SheetId> => ({ id, v: latestV(s, id) });
  const workAttempts = (k: SubjectKey, c: Ref<SheetId>) => Object.values(s.attempts).filter((t) =>
    subjectKey({ kind: "node", dag: t.node.dag, node: t.node.node }) === k && sameRef(t.contract, c) &&
    t.outcome === "completed" && t.disposition === "work" && s.reservations[t.reservation]?.purpose === "work");
  const ready = (subj: Subject, c: Ref<SheetId>): boolean => {
    const st = s.standing[subjectKey(subj)];
    if (st?.invalid !== undefined || isValidAccepted(st) || aggregate(s, subj, c) !== "accept") return false;
    return validityEdges(s, subj).every((d) => depHolds(s, subj, d, true));
  };
  for (const [id, vs] of entries(s.artifacts.other)) {
    const subj: Subject = { kind: "artifact", ref: { id, v: vs.length } };
    const sheet = sheetOf(s, subj);
    if (vs.length > 0 && sheet !== undefined && ready(subj, latestSheet(sheet))) out.push(`cand:integrate:${subjectKey(subj)}`);
  }
  for (const d of currentDags(s)) {
    const dagSubj: Subject = { kind: "artifact", ref: { id: d.id, v: d.v } };
    const agg = latestSheet(d.content.results);
    const aggSlots = sheetAt(s, agg)?.content.slots ?? [];
    const revoked = revokedSet(s);
    const accepts = Object.values(s.judgments).filter((j) => subjectKey(j.subject) === subjectKey(dagSubj) && sameRef(j.contract, agg) &&
      aggSlots.some((slot) => slot.required && slot.id === j.slot && applicable(s, j, slot, revoked))).map((j) => j.id);
    if (ready(dagSubj, agg) && citesIndependentEvidence(s, d, accepts)) out.push(`cand:integrate:${subjectKey(dagSubj)}`);
    for (const n of d.content.nodes) {
      const subj: Subject = { kind: "node", dag: { id: d.id, v: d.v }, node: n.id };
      const k = subjectKey(subj);
      const c = latestSheet(n.results);
      const done = workAttempts(k, c);
      const writes = n.target.allowedWrites.length > 0;
      const wsv = s.artifacts.workspace[d.content.workspace];
      const head = wsv?.[wsv.length - 1]?.content.head;
      const integrable = done.filter((t) => {
        const cand = t.candidateSnapshot ? s.snapshots[t.candidateSnapshot] : undefined;
        return cand !== undefined && cand.parent === head && s.agents[t.agent]?.epoch === t.epoch && cand.writeSet.every((w) => n.target.allowedWrites.includes(w));
      });
      for (const slot of sheetAt(s, c)?.content.slots ?? []) {
        if (!slot.required || slot.kind !== "deterministic" || done.length === 0) continue;
        const covers = (t: Attempt): boolean => Object.values(s.judgments).some((j) => subjectKey(j.subject) === k && sameRef(j.contract, c) && j.slot === slot.id && (!writes || j.attempt === t.id));
        if ((writes ? integrable : done).some((t) => !covers(t))) out.push(`cand:verify:${k}/${slot.id}`);
      }
      if (!ready(subj, c)) continue;
      if (n.childDag !== undefined && !latestDagAccepted(s, n.childDag)) continue;
      if (writes && !integrable.some((t) => acceptsAttempt(s, subj, c, t.id))) continue;
      out.push(`cand:integrate:${k}`);
    }
  }
  return out;
}

/** The latest version of DAG `id` is valid and accepted. */
function latestDagAccepted(s: State, id: DagId): boolean {
  const n = s.artifacts.dag[id]?.length ?? 0;
  return n > 0 && isValidAccepted(s.standing[`artifact:${id}@${n}`]);
}

/**
 * Whether a halt reason holds mechanically in `s` (contract §8.2, I11.7). After halt nothing
 * protected changes (I11.T2, I11.T3), so the current state is the state the halt was decided in.
 * no_legal_action and blocked_on_human both need no active actor, no pending effect other than
 * halted, and an empty halt frontier (haltFrontier); blocked_on_human also needs an open
 * question, and no_legal_action needs none (contract v2 §8.4, D013).
 */
export function haltReasonHolds(s: State, reason: HaltReason | undefined = s.halt): boolean {
  const active = Object.values(s.agents).filter((a) => ACTIVE.has(a.status));
  const quiet = (): boolean => s.pendingEffects.every((x) => x.kind === "halted") && haltFrontier(s).length === 0;
  const asked = (): boolean => Object.values(s.reviewQueue).some((q) => q.questions.some((x) => x.status === "open"));
  switch (reason) {
    case undefined: return false;
    case "fuel_exhausted": return s.fuel.remaining === 0;
    case "budget_exhausted": return s.budget.reserve === 0 && active.every((a) => a.role !== "orchestrator" || (s.reservations[a.reservation]?.held ?? 0) === 0);
    case "deadline": {
      const id = rootDagId(s);
      const d = id ? s.artifacts.dag[id]?.at(-1) : undefined;
      return d !== undefined && s.clock >= d.content.budget.deadline;
    }
    case "root_accepted": return rootDagAccepted(s);
    case "no_legal_action": return active.length === 0 && quiet() && !asked();
    case "blocked_on_human": return active.length === 0 && quiet() && asked();
    case "cancelled": return haltEvent(s)?.actor.kind === "root";
  }
}

function revokedSet(s: State): Set<QualificationId> {
  return new Set(Object.values(s.revocations).map((r) => r.qualification));
}

/** Applicable = exact key listed by the slot, qualification exists with that key and is unrevoked. */
function applicable(s: State, j: Judgment, slot: VerifierSlot, revoked: Set<QualificationId>): boolean {
  if (!slot.accepts.some((k) => sameKey(k, j.assessorKey))) return false;
  if (j.qualification === undefined) return false;
  const q = s.qualifications[j.qualification];
  return q !== undefined && sameKey(q.key, j.assessorKey) && !revoked.has(j.qualification);
}

function slotOf(sheet: ResultsArtifact | undefined, id: SlotId): VerifierSlot | undefined {
  return sheet?.content.slots.find((x) => x.id === id);
}

function authorAgentOf(s: State, subj: Subject, basis: AcceptanceBasis): AgentId | undefined {
  const fromAuthor = (a: Author): AgentId | undefined => (a.kind === "agent" ? a.agent : undefined);
  switch (subj.kind) {
    case "problem": return fromAuthor(s.problems[subj.ref.id]?.[subj.ref.v - 1]?.authoredBy ?? { kind: "seed" });
    case "idea": return fromAuthor(s.ideas[subj.ref.id]?.[subj.ref.v - 1]?.authoredBy ?? { kind: "seed" });
    case "artifact": {
      const a = (versionsOf(s, subj.ref.id) as readonly { authoredBy: Author }[] | undefined)?.[subj.ref.v - 1];
      return a ? fromAuthor(a.authoredBy) : undefined;
    }
    case "node": {
      const ig = basis.integration ? s.integrations[basis.integration] : undefined;
      return ig ? s.attempts[ig.attempt]?.agent : undefined;
    }
    case "judgment": {
      const j = s.judgments[subj.id];
      return j?.assessor.kind === "agent" ? j.assessor.agent : undefined;
    }
  }
}

function hasCycle(nodes: readonly string[], edges: (n: string) => readonly string[]): string | undefined {
  const color = new Map<string, 1 | 2>();
  const visit = (n: string): string | undefined => {
    if (color.get(n) === 2) return undefined;
    if (color.get(n) === 1) return n;
    color.set(n, 1);
    for (const m of edges(n)) {
      const c = visit(m);
      if (c !== undefined) return c;
    }
    color.set(n, 2);
    return undefined;
  };
  for (const n of nodes) {
    const c = visit(n);
    if (c !== undefined) return c;
  }
  return undefined;
}

// ---------------------------------------------------------------- state clauses

export function invariantViolations(s: State): Violation[] {
  const out: Violation[] = [];
  const flag = (clause: ClauseId, at: string): void => {
    out.push({ invariant: clause.slice(0, 3) as InvariantId, clause, at });
  };
  const revoked = revokedSet(s);

  // ---- I01 references and provenance
  {
    const ref = (at: string, r: Ref): void => { if (!refExists(s, r)) flag("I01.1", `${at} -> ${r.id}@${r.v}`); };
    const id = (at: string, ok: boolean, target: string): void => { if (!ok) flag("I01.1", `${at} -> ${target}`); };
    const subj = (at: string, x: Subject): void => { if (!subjectExists(s, x)) flag("I01.1", `${at} -> ${subjectKey(x)}`); };

    for (const [pid, vs] of entries(s.problems)) for (const p of vs) p.context.forEach((r) => ref(`${pid}@${p.v}.context`, r));
    for (const [iid, vs] of entries(s.ideas)) for (const i of vs) {
      const at = `${iid}@${i.v}`;
      ref(`${at}.problem`, i.problem);
      i.deps.forEach((r) => ref(`${at}.deps`, r));
      i.reuses.forEach((r) => ref(`${at}.reuses`, r));
      i.subproblems.forEach((p) => id(`${at}.subproblems`, has(s.problems, p), p));
    }
    const allArtifacts = [
      ...Object.values(s.artifacts.spec), ...Object.values(s.artifacts.dag), ...Object.values(s.artifacts.workspace),
      ...Object.values(s.artifacts.results), ...Object.values(s.artifacts.trust), ...Object.values(s.artifacts.other),
    ].flat();
    for (const a of allArtifacts) {
      const at = `${a.id}@${a.v}`;
      ref(`${at}.realizes`, a.realizes);
      a.dependsOn.forEach((r) => ref(`${at}.dependsOn`, r));
      a.represents.forEach((x) => subj(`${at}.represents`, x));
      if (a.previous) ref(`${at}.previous`, a.previous);
      switch (a.kind) {
        case "spec":
          ref(`${at}.root`, a.content.root);
          Object.values(a.content.selected).forEach((r) => ref(`${at}.selected`, r));
          a.content.assumptions.forEach((r) => ref(`${at}.assumptions`, r));
          break;
        case "dag":
          ref(`${at}.targetSpec`, a.content.targetSpec);
          id(`${at}.workspace`, has(s.artifacts.workspace, a.content.workspace), a.content.workspace);
          id(`${at}.results`, has(s.artifacts.results, a.content.results), a.content.results);
          for (const n of a.content.nodes) {
            ref(`${at}/${n.id}.idea`, n.idea);
            ref(`${at}/${n.id}.contract`, n.contract);
            id(`${at}/${n.id}.results`, has(s.artifacts.results, n.results), n.results);
            if (n.childDag) id(`${at}/${n.id}.childDag`, has(s.artifacts.dag, n.childDag), n.childDag);
            if (n.target.tests) subj(`${at}/${n.id}.target.tests`, n.target.tests);
          }
          break;
        case "workspace":
          id(`${at}.head`, has(s.snapshots, a.content.head), a.content.head);
          break;
        case "results":
          id(`${at}.scope`, has(s.artifacts.dag, a.content.scope.dag), a.content.scope.dag);
          a.content.criteria.forEach((c) => ref(`${at}.criteria`, c.problem));
          break;
        case "trust":
          a.content.qualifications.forEach((q) => id(`${at}.qualifications`, has(s.qualifications, q), q));
          a.content.revocations.forEach((r) => id(`${at}.revocations`, has(s.revocations, r), r));
          break;
        case "other": break;
      }
    }
    for (const [jid, j] of entries(s.judgments)) {
      subj(`${jid}.subject`, j.subject);
      ref(`${jid}.contract`, j.contract);
      j.evidence.forEach((r) => ref(`${jid}.evidence`, r));
      if (j.qualification) id(`${jid}.qualification`, has(s.qualifications, j.qualification), j.qualification);
      for (const f of j.findings) { subj(`${jid}/${f.id}.target`, f.target); f.evidence.forEach((r) => ref(`${jid}/${f.id}.evidence`, r)); }
    }
    for (const [aid, a] of entries(s.agents)) {
      ref(`${aid}.dag`, a.assignment.dag); ref(`${aid}.problem`, a.assignment.problem);
      ref(`${aid}.idea`, a.assignment.idea); ref(`${aid}.contract`, a.assignment.contract);
      id(`${aid}.reservation`, has(s.reservations, a.reservation), a.reservation);
      if (a.parent) id(`${aid}.parent`, has(s.agents, a.parent), a.parent);
      if (a.reviews) { subj(`${aid}.reviews`, a.reviews.target); if (a.reviews.agent) id(`${aid}.reviews.agent`, has(s.agents, a.reviews.agent), a.reviews.agent); }
    }
    for (const [rid, r] of entries(s.reservations)) {
      id(`${rid}.actor`, has(s.agents, r.actor), r.actor);
      if (r.parent) id(`${rid}.parent`, has(s.reservations, r.parent), r.parent);
      r.inputRefs.forEach((x) => ref(`${rid}.inputRefs`, x));
      ref(`${rid}.contract`, r.contract);
      id(`${rid}.baseSnapshot`, has(s.snapshots, r.baseSnapshot), r.baseSnapshot);
    }
    for (const [tid, t] of entries(s.attempts)) {
      id(`${tid}.reservation`, has(s.reservations, t.reservation), t.reservation);
      id(`${tid}.agent`, has(s.agents, t.agent), t.agent);
      subj(`${tid}.node`, { kind: "node", dag: t.node.dag, node: t.node.node });
      ref(`${tid}.contract`, t.contract);
      t.outputRefs.forEach((x) => ref(`${tid}.outputRefs`, x));
      t.observations.forEach((x) => ref(`${tid}.observations`, x));
      if (t.candidateSnapshot) id(`${tid}.candidateSnapshot`, has(s.snapshots, t.candidateSnapshot), t.candidateSnapshot);
    }
    for (const [sid, sn] of entries(s.snapshots)) {
      id(`${sid}.workspace`, has(s.artifacts.workspace, sn.workspace), sn.workspace);
      if (sn.parent !== null) id(`${sid}.parent`, has(s.snapshots, sn.parent), sn.parent);
      if (sn.attempt) id(`${sid}.attempt`, has(s.attempts, sn.attempt), sn.attempt);
    }
    for (const [gid, g] of entries(s.integrations)) {
      id(`${gid}.workspace`, has(s.artifacts.workspace, g.workspace), g.workspace);
      id(`${gid}.attempt`, has(s.attempts, g.attempt), g.attempt);
      id(`${gid}.base`, has(s.snapshots, g.base), g.base);
      id(`${gid}.candidate`, has(s.snapshots, g.candidate), g.candidate);
      subj(`${gid}.node`, { kind: "node", dag: g.node.dag, node: g.node.node });
    }
    for (const [k, st] of entries(s.standing)) {
      if (subjectKey(st.subject) !== k) flag("I01.1", `standing ${k} keyed under wrong subject`);
      subj(`standing ${k}`, st.subject);
      if (st.basis) {
        ref(`standing ${k}.basis.contract`, st.basis.contract);
        Object.values(st.basis.judgments).forEach((j) => id(`standing ${k}.basis.judgments`, has(s.judgments, j), j));
        st.basis.deps.forEach((d) => id(`standing ${k}.basis.deps`, has(s.standing, d), d));
        st.basis.qualifications.forEach((q) => id(`standing ${k}.basis.qualifications`, has(s.qualifications, q), q));
        if (st.basis.integration) id(`standing ${k}.basis.integration`, has(s.integrations, st.basis.integration), st.basis.integration);
      }
    }
    for (const [sh, l] of entries(s.sheets)) {
      id(`ledger ${sh}`, has(s.artifacts.results, sh), sh);
      l.attempts.forEach((t) => id(`ledger ${sh}.attempts`, has(s.attempts, t), t));
      l.judgments.forEach((j) => id(`ledger ${sh}.judgments`, has(s.judgments, j), j));
    }
    for (const [qid, item] of entries(s.reviewQueue)) ref(`${qid}.dag`, item.dag);

    // I01.2 / I01.3 problem causes and idea subproblems
    let seeds = 0;
    for (const [pid, vs] of entries(s.problems)) {
      const cause = vs[0]?.cause;
      if (!cause) continue;
      if (cause.kind === "seed") { seeds++; continue; }
      if (cause.kind === "motivated") { if (!subjectExists(s, cause.by)) flag("I01.2", `${pid} motivated by missing subject`); continue; }
      const inducer = s.ideas[cause.by.id];
      if (!refExists(s, cause.by) || !inducer?.some((i) => i.subproblems.includes(pid))) flag("I01.2", `${pid} induced cause not retained`);
    }
    if (s.seeded && seeds !== 1) flag("I01.2", `seed problems = ${seeds}`);
    for (const [iid, vs] of entries(s.ideas)) for (const i of vs) for (const p of i.subproblems) {
      const c = s.problems[p]?.[0]?.cause;
      if (!c || c.kind !== "induced" || c.by.id !== iid) flag("I01.3", `${iid}@${i.v} subproblem ${p}`);
    }
    for (const a of allArtifacts) {
      if (!a.realizes.id.startsWith("i:")) flag("I01.4", `${a.id}@${a.v} realizes non-idea`);
      if ((a.kind === "spec" || a.kind === "dag") && a.represents.length === 0) flag("I01.4", `${a.id}@${a.v} represents nothing`);
    }
  }

  // ---- I02 logical identity and acyclicity
  {
    const wsOwner = new Map<string, Set<string>>();
    const aggOwner = new Map<string, Set<string>>();
    const nodeSheetOwner = new Map<string, Set<string>>();
    const add = (m: Map<string, Set<string>>, k: string, v: string): void => { m.set(k, (m.get(k) ?? new Set()).add(v)); };
    for (const [did, vs] of entries(s.artifacts.dag)) {
      for (const d of vs) {
        add(wsOwner, d.content.workspace, did);
        add(aggOwner, d.content.results, did);
        if (d.content.workspace !== vs[0]!.content.workspace || d.content.results !== vs[0]!.content.results) flag("I02.1", `${did}@${d.v} changes workspace/aggregate`);
        const ids = d.content.nodes.map((n) => n.id);
        if (new Set(ids).size !== ids.length) flag("I02.3", `${did}@${d.v} duplicate node ids`);
        for (const n of d.content.nodes) {
          add(nodeSheetOwner, n.results, `${did}/${n.id}`);
          if (n.contract.id !== n.results) flag("I02.2", `${did}@${d.v}/${n.id} contract pins another sheet`);
          for (const p of n.prerequisites) if (!ids.includes(p)) flag("I02.3", `${did}@${d.v}/${n.id} prerequisite ${p} not local`);
        }
        const byId = new Map(d.content.nodes.map((n) => [n.id as string, n.prerequisites as readonly string[]]));
        const c = hasCycle(ids, (n) => byId.get(n) ?? []);
        if (c !== undefined) flag("I02.3", `${did}@${d.v} prerequisite cycle at ${c}`);
      }
    }
    for (const [k, owners] of wsOwner) if (owners.size > 1) flag("I02.1", `workspace ${k} shared by ${[...owners].join(",")}`);
    for (const [k, owners] of aggOwner) if (owners.size > 1) flag("I02.1", `aggregate ${k} shared by ${[...owners].join(",")}`);
    for (const [k, owners] of nodeSheetOwner) {
      if (owners.size > 1) flag("I02.2", `node sheet ${k} shared by ${[...owners].join(",")}`);
      if (aggOwner.has(k)) flag("I02.2", `node sheet ${k} is also an aggregate sheet`);
    }
    const cur = currentDags(s);
    const childEdges = new Map<string, string[]>();
    const delegators = new Map<string, number>();
    for (const d of cur) {
      const kids = d.content.nodes.flatMap((n) => (n.childDag ? [n.childDag as string] : []));
      childEdges.set(d.id, kids);
      for (const k of kids) delegators.set(k, (delegators.get(k) ?? 0) + 1);
    }
    const dc = hasCycle(cur.map((d) => d.id), (n) => childEdges.get(n) ?? []);
    if (dc !== undefined) flag("I02.4", `delegation cycle at ${dc}`);
    for (const [k, n] of delegators) if (n > 1) flag("I02.4", `${k} delegated by ${n} active nodes`);
    const ac = hasCycle(Object.keys(s.agents), (a) => { const p = s.agents[a as AgentId]?.parent; return p ? [p] : []; });
    if (ac !== undefined) flag("I02.5", `actor parent cycle at ${ac}`);
  }

  // ---- I03 actor roles, scope, closure
  {
    const agents = entries(s.agents);
    if (agents.filter(([, a]) => a.parent === undefined).length > 1) flag("I03.1", "more than one root actor");
    const reservationOwners = new Map<string, number>();
    const attemptsByReservation = new Map<string, number>();
    for (const t of Object.values(s.attempts)) attemptsByReservation.set(t.reservation, (attemptsByReservation.get(t.reservation) ?? 0) + 1);
    for (const [aid, a] of agents) {
      if (a.parent !== undefined && s.agents[a.parent]?.role !== "orchestrator") flag("I03.1", `${aid} parent is not an orchestrator`);
      const derived = agents.filter(([, c]) => c.parent === aid).map(([cid]) => cid).sort();
      const listed = [...a.children].sort();
      if (canonical(derived) !== canonical(listed)) flag("I03.2", `${aid} children mismatch`);
      if (a.role === "reviewer") {
        if (!a.reviews) flag("I03.4", `${aid} reviewer without review target`);
        else if (a.reviews.agent !== undefined) {
          let p: AgentId | undefined = a.parent;
          const seen = new Set<string>();
          while (p !== undefined && !seen.has(p)) { if (p === a.reviews.agent) { flag("I03.4", `${aid} descends from reviewed ${p}`); break; } seen.add(p); p = s.agents[p]?.parent; }
        }
      }
      reservationOwners.set(a.reservation, (reservationOwners.get(a.reservation) ?? 0) + 1);
      if (s.reservations[a.reservation] && s.reservations[a.reservation]!.actor !== aid) flag("I03.5", `${aid} reservation owned by another actor`);
      const n = attemptsByReservation.get(a.reservation) ?? 0;
      if ((a.status === "returned" || a.status === "closed") && n !== 1) flag("I03.6", `${aid} ${a.status} without its return`);
      if (ACTIVE.has(a.status) && n !== 0) flag("I03.6", `${aid} ${a.status} but already returned`);
    }
    for (const [r, n] of reservationOwners) if (n > 1) flag("I03.5", `${r} shared by ${n} actors`);
    for (const [r, n] of attemptsByReservation) if (n > 1) flag("I03.5", `${r} has ${n} attempts`);
    for (const [tid, t] of entries(s.attempts)) if (s.agents[t.agent]?.role === "reviewer" && t.candidateSnapshot !== undefined) flag("I03.3", `${tid} reviewer wrote a snapshot`);
    const allArtifacts = [
      ...Object.values(s.artifacts.spec), ...Object.values(s.artifacts.dag), ...Object.values(s.artifacts.workspace),
      ...Object.values(s.artifacts.results), ...Object.values(s.artifacts.trust), ...Object.values(s.artifacts.other),
    ].flat();
    for (const a of allArtifacts) if (a.authoredBy.kind === "agent" && a.authoredBy.role === "reviewer") flag("I03.3", `${a.id}@${a.v} authored by reviewer`);
    for (const a of allArtifacts) {
      if ((a.kind === "spec" || a.kind === "dag") && (a.authoredBy.kind === "controller" || (a.authoredBy.kind === "agent" && a.authoredBy.role !== "orchestrator"))) flag("I03.7", `${a.id}@${a.v} planned by ${a.authoredBy.kind === "agent" ? a.authoredBy.role : a.authoredBy.kind}`);
    }
  }

  // ---- I04 / I05.3 / I06 / I07.3 / I12.2 / I13.4: valid accepted subjects
  for (const [k, st] of entries(s.standing)) {
    if (st.tier !== "accepted" || st.invalid !== undefined) continue;
    const b = st.basis;
    if (!b) { flag("I04.1", `${k} accepted without basis`); continue; }
    const sheet = sheetAt(s, b.contract);
    const required = sheet?.content.slots.filter((x) => x.required) ?? [];
    if (required.length === 0) flag("I04.1", `${k} accepted under empty contract`);
    for (const slot of required) if (b.judgments[slot.id] === undefined) flag("I04.1", `${k} missing required slot ${slot.id}`);
    const author = authorAgentOf(s, st.subject, b);
    for (const [slotId, jid] of entries(b.judgments)) {
      const j = s.judgments[jid];
      const slot = slotOf(sheet, slotId);
      if (!j || !slot || j.verdict !== "accept" || subjectKey(j.subject) !== k || !sameRef(j.contract, b.contract) || j.slot !== slotId || !applicable(s, j, slot, revoked)) {
        flag("I04.2", `${k} slot ${slotId} judgment ${jid} not an applicable accept`);
      }
      if (j && author !== undefined && j.assessor.kind === "agent" && j.assessor.agent === author) flag("I05.3", `${k} judged by its own author ${author}`);
    }
    for (const j of Object.values(s.judgments)) {
      if (subjectKey(j.subject) !== k || !sameRef(j.contract, b.contract) || j.verdict === "accept") continue;
      const slot = slotOf(sheet, j.slot);
      if (slot?.required && applicable(s, j, slot, revoked)) flag("I04.3", `${k} vetoed by ${j.id} (${j.verdict})`);
    }
    const current = keyIsCurrent(s, k);
    for (const d of b.deps) if (!depHolds(s, st.subject, d, current)) flag("I06.1", `${k} depends on invalid, unaccepted or non-current ${d}`);
    for (const q of b.qualifications) if (revoked.has(q)) flag("I06.2", `${k} relies on revoked ${q}`);
    for (const jid of Object.values(b.judgments)) { const q = s.judgments[jid]?.qualification; if (q && revoked.has(q)) flag("I06.2", `${k} relies on revoked ${q} via ${jid}`); }
    for (const d of validityEdges(s, st.subject)) if (!b.deps.includes(d)) flag("I06.4", `${k} basis omits dependency ${d}`);
    {
      const edges = validityEdges(s, st.subject);
      const extra = b.deps.filter((d) => !edges.includes(d));
      const child = extra.filter((d) => basisEdge(s, st.subject, d));
      if (extra.length !== child.length || child.length > 1) flag("I06.4", `${k} basis lists ${extra.filter((d) => !child.includes(d)).join(",") || "several child aggregates"} beyond its validity edges`);
    }
    if (refExists(s, b.contract) && !isLatest(s, b.contract)) flag("I06.3", `${k} basis contract ${b.contract.id}@${b.contract.v} superseded`);
    if (b.contract.id !== sheetOf(s, st.subject)) flag("I06.3", `${k} accepted under ${b.contract.id}, which is not its sheet (${sheetOf(s, st.subject) ?? "none"})`);

    if (st.subject.kind === "node") {
      const node = dagAt(s, st.subject.dag)?.content.nodes.find((n) => n.id === (st.subject as { node: NodeId }).node);
      const tests = node?.target.tests;
      if (tests) {
        const h = s.standing[subjectKey(tests)];
        if (isValidAccepted(h) && h!.basis?.event === b.event) flag("I07.3", `${subjectKey(tests)} accepted with experiment ${k}`);
      }
      if (node && node.target.allowedWrites.length > 0 && b.integration === undefined) flag("I10.5", `${k} writes a workspace but was accepted without an integration`);
      if (node?.childDag) {
        const childKeys = b.deps.filter((d) => d.startsWith(`artifact:${node.childDag}@`));
        if (childKeys.length === 0 || !childKeys.some((d) => isValidAccepted(s.standing[d]))) flag("I12.2", `${k} accepted without verified child ${node.childDag}`);
      }
    }
    if (st.subject.kind === "artifact" && st.subject.ref.id.startsWith("dag:")) {
      const dag = dagAt(s, st.subject.ref as Ref<DagId>);
      if (dag) {
        if (!citesIndependentEvidence(s, dag, Object.values(b.judgments))) flag("I13.4", `${k} aggregate has no independent evidence`);
      }
    }
  }

  // ---- I05.1 / I05.2 no weakening; I05.4 qualification grantors
  for (const [sid, vs] of entries(s.artifacts.results)) for (let i = 1; i < vs.length; i++) {
    const prev = vs[i - 1]!, next = vs[i]!;
    if (next.authoredBy.kind === "root") continue;
    const keepsCriteria = prev.content.criteria.every((c) => next.content.criteria.some((d) => d.criterion === c.criterion && sameRef(d.problem, c.problem)));
    const keepsSlots = prev.content.slots.filter((x) => x.required).every((x) => {
      const y = next.content.slots.find((z) => z.id === x.id);
      return y !== undefined && y.required && y.kind === x.kind && x.accepts.every((k) => y.accepts.some((m) => sameKey(k, m))) && y.accepts.every((k) => x.accepts.some((m) => sameKey(k, m)));
    });
    if (!keepsCriteria || !keepsSlots) flag("I05.1", `${sid}@${next.v} weakens ${sid}@${prev.v}`);
  }
  for (const [pid, vs] of entries(s.problems)) for (let i = 1; i < vs.length; i++) {
    const prev = vs[i - 1]!, next = vs[i]!;
    if (next.authoredBy.kind === "root") continue;
    if (!prev.criteria.every((c) => next.criteria.some((d) => d.id === c.id && d.statement === c.statement && d.authority === c.authority))) flag("I05.2", `${pid}@${next.v} weakens criteria`);
  }
  {
    // Independent support: some evidence or judgment, none by the key itself. (v2 deleted v1's "every cited
    // judgment exists" conjunct: authoritativeJudgment below implies it.)
    // Contract v2 (D019): a cited judgment is an accept under an existing, unrevoked qualification of its
    // own key; a cited ref has standing authorized or accepted and is not invalid.
    const authoritativeJudgment = (j: Judgment | undefined): boolean => {
      const q = j?.qualification !== undefined ? s.qualifications[j.qualification] : undefined;
      return j !== undefined && j.verdict === "accept" && q !== undefined && sameKey(q.key, j.assessorKey) && !revoked.has(j.qualification!);
    };
    const authoritativeRef = (r: Ref): boolean => {
      const st = s.standing[refKey(r)];
      return st !== undefined && (st.tier === "authorized" || st.tier === "accepted") && !invalidAt(s, refKey(r));
    };
    const supported = (evidence: readonly Ref[], judgments: readonly JudgmentId[], key: QualificationKey | undefined): boolean =>
      evidence.length + judgments.length > 0 &&
      judgments.every((jid) => key === undefined || !s.judgments[jid] || !sameKey(s.judgments[jid]!.assessorKey, key)) &&
      judgments.every((jid) => authoritativeJudgment(s.judgments[jid])) &&
      evidence.every((r) => authoritativeRef(r));
    for (const [qid, q] of entries(s.qualifications)) {
      if (q.grantedBy.kind === "agent") flag("I05.4", `${qid} granted by agent ${q.grantedBy.agent}`);
      if (q.grantedBy.kind !== "seed" && !supported(q.evidence, q.judgments, q.key)) flag("I05.4", `${qid} granted without independent support`);
    }
    for (const [rid, r] of entries(s.revocations)) if (!supported(r.evidence, r.judgments, s.qualifications[r.qualification]?.key)) flag("I05.5", `${rid} revokes without independent support`);
  }
  {
    // I05.6 assessor binding (contract v2, D014): a key is carried only by the assessor class the
    // policy lists it under, and an agent assessor is a reviewer using its spawn-fixed key on its target.
    const table = s.policy.assessorKeys;
    const listed = (ks: readonly QualificationKey[], key: QualificationKey): boolean => ks.some((x) => sameKey(x, key));
    for (const [aid, a] of entries(s.agents)) if (a.role === "reviewer" && a.reviews && !listed(table.reviewer, a.reviews.key)) flag("I05.6", `${aid} reviews under unlisted key ${a.reviews.key.assessor}`);
    for (const [jid, j] of entries(s.judgments)) {
      const a = j.assessor;
      const agent = a.kind === "agent" ? s.agents[a.agent] : undefined;
      const bound = a.kind === "agent"
        ? agent !== undefined && agent.role === "reviewer" && agent.reviews !== undefined && sameKey(agent.reviews.key, j.assessorKey) &&
          subjectKey(agent.reviews.target) === subjectKey(j.subject)
        : a.source === "human" ? listed(table.human, j.assessorKey) : listed(table.verifier, j.assessorKey);
      if (!bound) flag("I05.6", `${jid} key ${j.assessorKey.assessor} not bound to its assessor`);
    }
  }

  // ---- I07 invalidation exactness
  for (const [k, st] of entries(s.standing)) {
    const inv = st.invalid;
    if (!inv) continue;
    const c = inv.cause;
    if (inv.kind === "stale") {
      const b = st.basis;
      const ok =
        (c.kind === "dependency" && b !== undefined && b.deps.includes(c.subject) && s.standing[c.subject]?.invalid !== undefined) ||
        (c.kind === "revocation" && b !== undefined && s.revocations[c.revocation] !== undefined &&
          (b.qualifications.includes(s.revocations[c.revocation]!.qualification) ||
            Object.values(b.judgments).some((jid) => s.judgments[jid]?.qualification === s.revocations[c.revocation]!.qualification))) ||
        (c.kind === "superseded" && b !== undefined && b.deps.includes(c.subject) && !keyIsCurrent(s, c.subject)) ||
        (c.kind === "contract_superseded" && b !== undefined && sameRef(c.contract, b.contract) && !isLatest(s, c.contract));
      const unbased = c.kind === "dependency" && b === undefined && validityEdges(s, st.subject).includes(c.subject) && invalidAt(s, c.subject);
      if (!ok && !unbased) flag("I07.1", `${k} stale without a cause in its basis`);
      if ((c.kind === "dependency" || c.kind === "superseded") && !basisEdge(s, st.subject, c.subject)) flag("I07.1", `${k} stale through ${c.subject}, which is not one of its validity edges (padded basis)`);
      if (c.kind === "superseded" && st.subject.kind === "node" && c.subject.startsWith(`node:${st.subject.dag.id}@${st.subject.dag.v}/`)) flag("I07.1", `${k} stale because its own revision was replanned`);
      if (c.kind === "superseded" && premises(s, st.subject).some((x) => x.key === c.subject && !x.current)) flag("I07.1", `${k} stale because the Idea it realizes was revised`);
    }
    if (inv.kind === "falsified") {
      const exp = c.kind === "falsification" ? s.standing[c.experiment] : undefined;
      const authority = c.kind === "falsification" ? c.authority.map((jid) => s.judgments[jid]) : [];
      // Contract v2 (D015): the cause cites one invalidated_assumption finding on this exact subject inside an authority
      // judgment, which also makes the authority non-empty (v1's separate `authority.length > 0` conjunct is implied).
      const ref = c.kind === "falsification" ? c.finding : undefined;
      const cited = ref !== undefined && c.kind === "falsification" && c.authority.includes(ref.judgment)
        ? s.judgments[ref.judgment]?.findings.find((f) => f.id === ref.finding) : undefined;
      const aboutSubject = cited !== undefined && subjectKey(cited.target) === k && cited.class === "invalidated_assumption";
      const ok = c.kind === "falsification" && c.experiment !== k && exp !== undefined && exp.tier === "accepted" &&
        authority.every((j) => {
          const slot = j ? slotOf(sheetAt(s, j.contract), j.slot) : undefined;
          return j !== undefined && slot !== undefined && slot.required && j.verdict === "accept" && subjectKey(j.subject) === c.experiment && applicable(s, j, slot, revoked);
        });
      if (!ok || !aboutSubject) flag("I07.2", `${k} falsified without an authorized experiment on it`);
    }
    if (inv.kind === "rejected") {
      const j = c.kind === "required_reject" ? s.judgments[c.judgment] : undefined;
      if (!j || j.verdict !== "reject" || subjectKey(j.subject) !== k) flag("I07.4", `${k} rejected without a reject judgment`);
    }
  }

  // ---- I07.5 invalidation cascades along structural dependencies and premises
  for (const [k, st] of entries(s.standing)) {
    if (st.invalid !== undefined) continue;
    const bad = validityEdges(s, st.subject).find((d) => invalidAt(s, d));
    if (bad !== undefined) flag("I07.5", `${k} still valid although ${bad} is invalid`);
  }

  // ---- I08 history shape
  {
    const checkVersions = (label: string, r: Readonly<Record<string, readonly { id: string; v: number; previous?: Ref }[]>>): void => {
      for (const [id, vs] of Object.entries(r)) vs.forEach((x, i) => {
        if (x.v !== i + 1 || x.id !== id) flag("I08.1", `${label} ${id}[${i}] has ${x.id}@${x.v}`);
        if (x.previous && (x.previous.id !== id || x.previous.v !== x.v - 1)) flag("I08.1", `${label} ${id}@${x.v} previous mismatch`);
      });
    };
    checkVersions("problem", s.problems); checkVersions("idea", s.ideas);
    for (const [kind, r] of Object.entries(s.artifacts)) checkVersions(kind, r);
    const seen = new Set<string>();
    for (const e of s.log) {
      if (e.disposition.kind === "duplicate") { if (!seen.has(e.event.id)) flag("I08.2", `duplicate ${e.event.id} with no original`); continue; }
      if (seen.has(e.event.id)) flag("I08.2", `event ${e.event.id} processed twice`);
      seen.add(e.event.id);
    }
    for (const [sh, l] of entries(s.sheets)) {
      if (new Set(l.attempts).size !== l.attempts.length || new Set(l.judgments).size !== l.judgments.length) flag("I08.3", `ledger ${sh} repeats an entry`);
    }
  }

  // ---- I09 budget
  {
    const b = s.budget;
    const rs = Object.values(s.reservations);
    const nonNeg = (n: number): boolean => Number.isInteger(n) && n >= 0;
    if (![b.initial, b.free, b.reserve, b.spent].every(nonNeg)) flag("I09.1", "budget bucket negative or fractional");
    for (const r of rs) if (![r.envelope, r.held, r.charged].every(nonNeg)) flag("I09.1", `${r.id} negative amount`);
    const held = rs.filter((r) => r.state === "open").reduce((a, r) => a + r.held, 0);
    const charged = rs.reduce((a, r) => a + r.charged, 0);
    if (b.free + b.reserve + held + charged !== b.initial) flag("I09.2", `free ${b.free} + reserve ${b.reserve} + held ${held} + charged ${charged} ≠ ${b.initial}`);
    if (b.spent !== charged) flag("I09.3", `spent ${b.spent} ≠ charged ${charged}`);
    for (const r of rs) {
      const p = r.parent ? s.reservations[r.parent] : undefined;
      if ((r.parent !== undefined) !== (r.source === "parent")) flag("I09.4", `${r.id} source/parent mismatch`);
      if (r.parent !== undefined && (!p || r.deadline > p.deadline || r.envelope > p.envelope)) flag("I09.4", `${r.id} exceeds parent limits`);
      if (r.source === "reserve" && r.purpose !== "review") flag("I09.5", `${r.id} non-review draws reserve`);
      if (r.state === "settled" && r.held !== 0) flag("I09.6", `${r.id} settled but holds ${r.held}`);
      if (r.state === "open" && r.charged !== 0) flag("I09.6", `${r.id} open but charged`);
      if (r.charged > r.envelope) flag("I09.6", `${r.id} charged beyond envelope`);
      if (r.state === "settled" && ACTIVE.has(s.agents[r.actor]?.status ?? "closed")) flag("I09.8", `${r.id} settled while ${r.actor} is active`);
    }
    const seed = s.log.find((x) => x.event.kind === "seed" && x.disposition.kind === "accepted")?.event;
    if (seed?.kind === "seed") {
      const fromReserve = rs.filter((r) => r.source === "reserve").reduce((a, r) => a + (r.state === "open" ? r.held : 0) + r.charged, 0);
      if (b.reserve + fromReserve !== seed.payload.budget.reserve) flag("I09.7", `reserve ${b.reserve} + reserve-sourced ${fromReserve} ≠ seeded ${seed.payload.budget.reserve}`);
      if (seed.payload.budget.reserve < s.policy.reviewReserveMin) flag("I09.7", `seeded reserve ${seed.payload.budget.reserve} < reviewReserveMin ${s.policy.reviewReserveMin}`);
    }
  }

  // ---- I10 integration
  {
    const igs = Object.values(s.integrations);
    for (const [wid, vs] of entries(s.artifacts.workspace)) {
      for (let k = 2; k <= vs.length; k++) {
        const made = igs.filter((g) => g.workspace === wid && g.resultVersion === k);
        const g = made[0];
        if (made.length !== 1 || !g || g.base !== vs[k - 2]!.content.head || g.candidate !== vs[k - 1]!.content.head) flag("I10.1", `${wid}@${k} not produced by exactly one matching integration`);
      }
      for (const g of igs.filter((x) => x.workspace === wid && (x.resultVersion < 2 || x.resultVersion > vs.length))) flag("I10.1", `${g.id} produced no workspace version`);
    }
    for (const g of igs) {
      const cand = s.snapshots[g.candidate];
      if (!cand || cand.parent !== g.base) flag("I10.2", `${g.id} candidate not based on ${g.base}`);
      const node = dagAt(s, g.node.dag)?.content.nodes.find((n) => n.id === g.node.node);
      if (!node || !cand || !cand.writeSet.every((w) => node.target.allowedWrites.includes(w))) flag("I10.3", `${g.id} writes outside target`);
      const st = s.standing[subjectKey({ kind: "node", dag: g.node.dag, node: g.node.node })];
      if (!st || st.tier !== "accepted" || st.basis?.integration !== g.id) flag("I10.4", `${g.id} node not accepted with this integration`);
      if (st?.basis?.integration === g.id) for (const [slotId, jid] of entries(st.basis.judgments)) if (s.judgments[jid]?.attempt !== g.attempt) flag("I10.6", `${g.id} slot ${slotId} judgment ${jid} does not name attempt ${g.attempt}`);
    }
  }

  // ---- I11 fuel and bounds
  {
    const f = s.fuel;
    const used = s.log.reduce((a, e) => a + e.fuel, 0);
    if (f.remaining < 0 || f.remaining > f.initial || f.remaining !== f.initial - used) flag("I11.1", `fuel ${f.remaining} ≠ ${f.initial} − ${used}`);
    const counts = new Map<string, number>();
    for (const t of Object.values(s.attempts)) {
      if (s.reservations[t.reservation]?.purpose !== "work") continue;
      const key = `${t.node.dag.id}/${t.node.node}@${t.contract.id}@${t.contract.v}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const attempted = new Set(Object.values(s.attempts).map((t) => t.reservation as string));
    for (const r of Object.values(s.reservations)) {
      const a = s.agents[r.actor];
      if (r.purpose !== "work" || r.state !== "open" || attempted.has(r.id) || !a) continue;
      const key = `${a.assignment.dag.id}/${a.assignment.node}@${r.contract.id}@${r.contract.v}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const [k, n] of counts) if (n > s.policy.maxRetries) flag("I11.2", `${k} has ${n} attempts and open work reservations > ${s.policy.maxRetries}`);
    let cum = 0;
    let stopped = false;
    for (const e of s.log) {
      if (e.fuel < 1 && !stopped) flag("I11.3", `${e.event.id} charged no fuel`);
      cum += e.fuel;
      if (cum >= f.initial || (e.event.kind === "halt" && e.disposition.kind === "accepted") || e.effects.some((x) => x.kind === "halted")) stopped = true;
    }
    if (s.seeded && f.remaining === 0 && s.halt === undefined) flag("I11.4", "fuel exhausted without halt");
    let spent = 0;
    let source: HaltReason | undefined;
    for (const e of s.log) {
      if (source !== undefined) {
        if (e.disposition.kind === "accepted") flag("I11.6", `${e.event.id} accepted after halt`);
        if (e.fuel !== 0) flag("I11.6", `${e.event.id} charged fuel after halt`);
        continue;
      }
      spent += e.fuel;
      if (e.disposition.kind === "accepted" && e.event.kind === "halt") source = e.event.payload.reason;
      else if (s.seeded && spent >= f.initial) source = "fuel_exhausted";
    }
    if (haltEvent(s)?.payload.reason === "fuel_exhausted") flag("I11.6", "a halt event claims fuel_exhausted");
    if (s.halt !== source) flag("I11.6", `halt ${s.halt ?? "unset"} but the log decides ${source ?? "none"}`);
    if (s.halt !== undefined && !haltReasonHolds(s)) flag("I11.7", `halt reason ${s.halt} does not hold`);
    for (const aid of Object.keys(s.agents) as AgentId[]) {
      let depth = 0;
      let p = s.agents[aid]?.parent;
      const seen = new Set<string>();
      while (p !== undefined && !seen.has(p)) { seen.add(p); depth++; p = s.agents[p]?.parent; }
      if (depth > s.policy.maxDepth) flag("I11.5", `${aid} depth ${depth} > ${s.policy.maxDepth}`);
    }
  }

  // ---- I12 supervision
  {
    const running = Object.values(s.agents).filter((a) => a.status === "running").map((a) => a.id as string).sort();
    const holders = [...s.slots.holders].sort();
    if (canonical(running) !== canonical(holders) || holders.length > s.slots.capacity) flag("I12.1", `holders [${holders}] vs running [${running}] cap ${s.slots.capacity}`);
    for (const a of Object.values(s.agents)) {
      if (!ACTIVE.has(a.status)) continue;
      const dag = s.artifacts.dag[a.assignment.dag.id];
      const latest = dag?.[dag.length - 1];
      const obsolete = !latest || latest.v !== a.assignment.dag.v || !latest.content.nodes.some((n) => n.id === a.assignment.node);
      if (obsolete && !a.cancelRequested) flag("I12.3", `${a.id} obsolete assignment not marked for cancellation`);
      if (a.status === "waiting") {
        const activeChild = a.children.some((c) => ACTIVE.has(s.agents[c]?.status ?? "closed"));
        const pending = (s.mailboxes[a.id] ?? []).some((m) => !m.delivered);
        if (!activeChild && !pending) flag("I12.4", `${a.id} waits on nothing`);
      }
    }
  }

  // ---- I03.8 an actor's assignment pins its node's contract (contract v3.5, G0 r5 F2)
  for (const [aid, a] of entries(s.agents)) {
    const d = s.artifacts.dag[a.assignment.dag.id]?.[a.assignment.dag.v - 1];
    const n = d?.content.nodes.find((x) => x.id === a.assignment.node);
    if (!d || !n || !sameRef(n.contract, a.assignment.contract)) flag("I03.8", `${aid} assigned ${a.assignment.dag.id}@${a.assignment.dag.v}/${a.assignment.node} under ${a.assignment.contract.id}@${a.assignment.contract.v}, not that node's contract`);
  }

  // ---- I11.8 a quiet halt leaves no unjudged integrable attempt (contract v3.5, G1 r1; independent of haltFrontier)
  if (s.halt === "no_legal_action" || s.halt === "blocked_on_human") {
    for (const d of currentDags(s)) {
      const ws = s.artifacts.workspace[d.content.workspace];
      const head = ws?.[ws.length - 1]?.content.head;
      for (const n of d.content.nodes) {
        if (n.target.allowedWrites.length === 0) continue;
        const nk = `node:${d.id}@${d.v}/${n.id}`;
        if (isValidAccepted(s.standing[nk]) || s.standing[nk]?.invalid !== undefined) continue;
        const sheets = s.artifacts.results[n.results];
        const cur = sheets?.[sheets.length - 1];
        if (!cur) continue;
        const required = cur.content.slots.filter((x) => x.required && x.kind === "deterministic");
        if (required.length === 0) continue;
        for (const t of Object.values(s.attempts)) {
          if (t.node.node !== n.id || t.node.dag.id !== d.id || t.node.dag.v !== d.v || t.outcome !== "completed" || t.disposition !== "work" || s.reservations[t.reservation]?.purpose !== "work") continue;
          const cand = t.candidateSnapshot ? s.snapshots[t.candidateSnapshot] : undefined;
          const agent = s.agents[t.agent];
          if (!cand || cand.parent !== head || !agent || agent.epoch !== t.epoch || !sameRef(t.contract, { id: cur.id, v: cur.v }) || !cand.writeSet.every((w) => n.target.allowedWrites.includes(w))) continue; // not integrable
          const judged = required.every((slot) => Object.values(s.judgments).some((j) => j.slot === slot.id && j.attempt === t.id && subjectKey(j.subject) === nk && j.contract.id === cur.id && j.contract.v === cur.v));
          if (!judged) flag("I11.8", `${s.halt} leaves ${t.id} of ${nk} integrable and unjudged on a required deterministic slot`);
        }
      }
    }
  }

  // ---- I13 evidence and projection fidelity
  {
    for (const [sh, l] of entries(s.sheets)) {
      for (const tid of l.attempts) {
        const t = s.attempts[tid];
        const r = t ? s.reservations[t.reservation] : undefined;
        if (!t || t.contract.id !== sh || !refExists(s, t.contract) || !r || !sameRef(r.contract, t.contract)) flag("I13.1", `ledger ${sh} attempt ${tid} pins another contract`);
      }
      for (const jid of l.judgments) if (s.judgments[jid]?.contract.id !== sh) flag("I13.5", `ledger ${sh} judgment ${jid} targets another sheet`);
    }
    for (const [jid, j] of entries(s.judgments)) if (sheetOf(s, j.subject) !== j.contract.id) flag("I13.6", `${jid} judges ${subjectKey(j.subject)} under ${j.contract.id}, but its sheet is ${sheetOf(s, j.subject) ?? "none"}`);
    for (const [tid, t] of entries(s.attempts)) {
      if (!t.candidateSnapshot) continue;
      const sn = s.snapshots[t.candidateSnapshot];
      const r = s.reservations[t.reservation];
      if (!sn || !r || sn.parent !== r.baseSnapshot || sn.attempt !== tid) flag("I13.2", `${tid} candidate ${t.candidateSnapshot} not linked to base ${r?.baseSnapshot}`);
    }
    const items = Object.values(s.reviewQueue);
    for (const d of currentDags(s)) for (const cp of d.content.checkpoints) {
      if (!items.some((q) => q.dag.id === d.id && q.dag.v === d.v && q.checkpoint === cp.id)) flag("I13.3", `${d.id}@${d.v} checkpoint ${cp.id} has no review item`);
    }
  }

  return out;
}

// ---------------------------------------------------------------- transition clauses

/**
 * Checks one step. `next.log` must extend `prev.log` by exactly one entry, whose event is the step's
 * input. Returns violations of the "transition" clauses only; call invariantViolations(next) too.
 */
export function transitionViolations(prev: State, next: State): Violation[] {
  const out: Violation[] = [];
  const flag = (clause: ClauseId, at: string): void => { out.push({ invariant: clause.slice(0, 3) as InvariantId, clause, at }); };
  const entry = next.log[next.log.length - 1];

  // I11.T1 fuel strictly decreases while running; exactly one entry appended
  if (next.log.length !== prev.log.length + 1 || !entry) { flag("I11.T1", `log grew by ${next.log.length - prev.log.length}`); return out; }
  if (prev.halt === undefined && !(next.fuel.remaining < prev.fuel.remaining)) flag("I11.T1", `${entry.event.id} did not consume fuel`);

  const e = entry.event;
  const accepted = entry.disposition.kind === "accepted";

  // I11.T2 halt is terminal
  if (prev.halt !== undefined) {
    if (accepted) flag("I11.T2", `${e.id} accepted after halt`);
    if (entry.fuel !== 0) flag("I11.T2", `${e.id} charged fuel after halt`);
    if (next.halt !== prev.halt) flag("I11.T2", `${e.id} changed halt after halt`);
  }

  // I08.T3 duplicates
  const seenBefore = prev.log.some((x) => x.event.id === e.id && x.disposition.kind !== "duplicate");
  if (seenBefore && entry.disposition.kind !== "duplicate") flag("I08.T3", `${e.id} reprocessed`);

  // I08.T2 protection
  if (!accepted && canonical(protectedState(prev)) !== canonical(protectedState(next))) flag("I08.T2", `${e.id} ${entry.disposition.kind} changed protected state`);

  // I08.T1 append-only
  {
    const prefix = (label: string, a: readonly unknown[], b: readonly unknown[] | undefined): void => {
      if (!b || b.length < a.length || a.some((x, i) => canonical(x) !== canonical(b[i]))) flag("I08.T1", `${label} rewritten`);
    };
    const versionMaps: [string, Readonly<Record<string, readonly unknown[]>>, Readonly<Record<string, readonly unknown[]>>][] = [
      ["problems", prev.problems, next.problems], ["ideas", prev.ideas, next.ideas],
      ...(Object.keys(prev.artifacts) as (keyof State["artifacts"])[]).map((k) => [`artifacts.${k}`, prev.artifacts[k], next.artifacts[k]] as [string, Readonly<Record<string, readonly unknown[]>>, Readonly<Record<string, readonly unknown[]>>]),
    ];
    for (const [label, a, b] of versionMaps) for (const [id, vs] of Object.entries(a)) prefix(`${label}.${id}`, vs, b[id]);
    const recordMaps: [string, Readonly<Record<string, unknown>>, Readonly<Record<string, unknown>>][] = [
      ["judgments", prev.judgments, next.judgments], ["attempts", prev.attempts, next.attempts],
      ["snapshots", prev.snapshots, next.snapshots], ["integrations", prev.integrations, next.integrations],
      ["qualifications", prev.qualifications, next.qualifications], ["revocations", prev.revocations, next.revocations],
    ];
    for (const [label, a, b] of recordMaps) for (const [id, x] of Object.entries(a)) if (!has(b, id) || canonical(x) !== canonical(b[id])) flag("I08.T1", `${label}.${id} rewritten`);
    for (const [sh, l] of entries(prev.sheets)) { prefix(`sheets.${sh}.attempts`, l.attempts, next.sheets[sh]?.attempts); prefix(`sheets.${sh}.judgments`, l.judgments, next.sheets[sh]?.judgments); }
    prefix("log", prev.log, next.log);
    for (const [k, st] of entries(prev.standing)) if (st.invalid && canonical(st.invalid) !== canonical(next.standing[k]?.invalid)) flag("I08.T1", `standing ${k} invalidation cleared`);
  }

  if (!accepted) return out;

  // I03.T1 role gating
  {
    const kinds = AUTHORS[e.kind] as readonly string[];
    if (!kinds.includes(e.actor.kind)) flag("I03.T1", `${e.id} ${e.kind} by ${e.actor.kind}`);
    if (e.actor.kind === "agent") {
      const sender = prev.agents[e.actor.agent];
      const roles = (AGENT_ROLES as Partial<Record<EventKind, readonly string[]>>)[e.kind];
      if (!sender || !roles || !roles.includes(sender.role)) flag("I03.T1", `${e.id} ${e.kind} by role ${sender?.role ?? "unknown"}`);
      if (e.kind === "requestSpawn" && next.agents[e.payload.child]?.parent !== e.actor.agent) flag("I03.T1", `${e.id} spawned child not parented by sender`);
      if (e.kind === "proposeSteering" && prev.agents[e.payload.target]?.parent !== e.actor.agent) flag("I03.T1", `${e.id} steers a non-child`);
    }
  }

  // I03.T2 only a running actor authors an agent event (contract §8.1 rule 7, D095)
  if (e.actor.kind === "agent" && prev.agents[e.actor.agent]?.status !== "running") flag("I03.T2", `${e.id} ${e.kind} by ${e.actor.agent}, ${prev.agents[e.actor.agent]?.status ?? "unknown"} in the pre-state`);

  // I05.T1 authorship is stamped from the actor, never taken from the payload
  {
    const sender = e.actor.kind === "agent" ? prev.agents[e.actor.agent] : undefined;
    const stamp: Author | undefined =
      e.kind === "seed" ? { kind: "seed" }
      : e.actor.kind === "root" ? { kind: "root" }
      : e.actor.kind === "controller" ? { kind: "controller" }
      : e.actor.kind === "agent" && sender ? { kind: "agent", agent: e.actor.agent, role: sender.role }
      : undefined;
    const stamped = (a: Author): boolean => stamp !== undefined && canonical(a) === canonical(stamp);
    const versionMaps: [string, Readonly<Record<string, readonly { authoredBy: Author }[]>>, Readonly<Record<string, readonly { authoredBy: Author }[]>>][] = [
      ["problems", prev.problems, next.problems], ["ideas", prev.ideas, next.ideas],
      ...(Object.keys(next.artifacts) as (keyof State["artifacts"])[]).map((k) => [`artifacts.${k}`, prev.artifacts[k], next.artifacts[k]] as [string, Readonly<Record<string, readonly { authoredBy: Author }[]>>, Readonly<Record<string, readonly { authoredBy: Author }[]>>]),
    ];
    for (const [label, a, b] of versionMaps) for (const [id, vs] of Object.entries(b)) {
      for (let i = a[id]?.length ?? 0; i < vs.length; i++) if (!stamped(vs[i]!.authoredBy)) flag("I05.T1", `${e.id} appended ${label}.${id}@${i + 1} with a forged author`);
    }
    for (const [qid, q] of entries(next.qualifications)) if (!has(prev.qualifications, qid) && !stamped(q.grantedBy)) flag("I05.T1", `${e.id} recorded ${qid} with a forged grantor`);
  }

  // I05.T2 a judgment's assessor and key are stamped from the actor (contract v2, D014)
  {
    const a = e.actor;
    const sender = a.kind === "agent" ? prev.agents[a.agent] : undefined;
    const expected: Assessor | undefined =
      a.kind === "verifier" ? { kind: "external", source: "test-runner", id: a.id }
      : a.kind === "root" ? { kind: "external", source: "human", id: "root" }
      : a.kind === "agent" ? { kind: "agent", agent: a.agent }
      : undefined;
    const keyOk = (k: QualificationKey): boolean =>
      a.kind === "verifier" ? sameKey(a.key, k)
      : a.kind === "root" ? prev.policy.assessorKeys.human.some((x) => sameKey(x, k))
      : a.kind === "agent" ? sender?.reviews !== undefined && sameKey(sender.reviews.key, k)
      : false;
    for (const [jid, j] of entries(next.judgments)) {
      if (has(prev.judgments, jid)) continue;
      if (expected === undefined || canonical(j.assessor) !== canonical(expected) || !keyOk(j.assessorKey)) flag("I05.T2", `${e.id} recorded ${jid} with an assessor or key not stamped from ${a.kind}`);
    }
  }

  // I06.T1 freshness at commit; every newly accepted standing comes from a commit or integrate (contract v2, D016)
  {
    const revoked = revokedSet(prev);
    for (const [k, st] of entries(next.standing)) {
      const b = st.basis;
      if (st.tier !== "accepted" || !b) continue;
      const was = prev.standing[k];
      if (was !== undefined && was.tier === "accepted" && canonical(was.basis) === canonical(b)) continue;
      if ((e.kind !== "commit" && e.kind !== "integrate") || b.event !== e.id) { flag("I06.T1", `${e.id} (${e.kind}) accepted ${k} outside a commit or integrate named by its basis`); continue; }
      if (was?.invalid !== undefined) flag("I06.T1", `${e.id} accepted ${k}, which was invalid in the pre-state`);
      if (isValidAccepted(was)) flag("I06.T1", `${e.id} re-accepted ${k}, which was already valid accepted`);
      if (!keyIsCurrent(prev, k)) flag("I06.T1", `${e.id} accepted ${k}, which was not current in the pre-state`);
      const stale =
        b.deps.some((d) => !depHolds(prev, st.subject, d, true)) ||
        !isLatest(prev, b.contract) ||
        b.qualifications.some((q) => revoked.has(q)) ||
        Object.values(b.judgments).some((jid) => { const q = next.judgments[jid]?.qualification; return q !== undefined && revoked.has(q); });
      let integrationStale = false;
      if (e.kind === "integrate") {
        const t = prev.attempts[e.payload.attempt];
        const agent = t ? prev.agents[t.agent] : undefined;
        const ws = prev.artifacts.workspace[e.payload.workspace];
        const head = ws?.[ws.length - 1]?.content.head;
        const cand = t?.candidateSnapshot ? (next.snapshots[t.candidateSnapshot] ?? prev.snapshots[t.candidateSnapshot]) : undefined;
        integrationStale = !t || t.disposition !== "work" || !agent || agent.epoch !== t.epoch || !cand || cand.parent !== head || (b.base !== undefined && b.base !== head);
        // The attempt is under the judged contract, which `stale` already requires to be current (contract v3.1, D039)
        if (t && !sameRef(t.contract, b.contract)) integrationStale = true;
      }
      if (stale || integrationStale) flag("I06.T1", `${e.id} accepted ${k} from a stale pre-state`);
      // contract v3.5 (G0 r5 F3): the integrated attempt is a completed attempt of the payload's node on a work reservation
      if (e.kind === "integrate") {
        const t = prev.attempts[e.payload.attempt];
        const n = e.payload.node;
        if (t && t.outcome !== "completed") flag("I06.T1", `${e.id} integrated ${t.id}, whose outcome is ${t.outcome}`);
        if (t && (t.node.dag.id !== n.dag.id || t.node.dag.v !== n.dag.v || t.node.node !== n.node)) flag("I06.T1", `${e.id} integrated ${t.id}, an attempt of ${t.node.node}, not of ${n.node}`);
        if (t && prev.reservations[t.reservation]?.purpose !== "work") flag("I06.T1", `${e.id} integrated ${t.id}, whose reservation does not have purpose work`);
      }
    }
  }

  // I06.T2 a commit newly accepts only its own subject, an integrate only its node (G0 r3 N4, contract v3.5)
  if (e.kind === "commit" || e.kind === "integrate") {
    const own = e.kind === "commit" ? subjectKey(e.payload.subject) : subjectKey({ kind: "node", dag: e.payload.node.dag, node: e.payload.node.node });
    for (const [k, st] of entries(next.standing)) {
      if (k === own || !isValidAccepted(st)) continue;
      const was = prev.standing[k];
      if (!(isValidAccepted(was) && canonical(was!.basis) === canonical(st.basis))) flag("I06.T2", `${e.id} newly accepted ${k} besides its own subject ${own}`);
    }
  }

  // I08.T4 review items move only as §8.2 says (contract v3.5)
  for (const [id, it] of entries(prev.reviewQueue)) {
    const n = next.reviewQueue[id];
    if (n === undefined) { flag("I08.T4", `${e.id} removed review item ${id}`); continue; }
    if (canonical([it.id, it.dag, it.checkpoint, it.createdBy, it.due]) !== canonical([n.id, n.dag, n.checkpoint, n.createdBy, n.due])) flag("I08.T4", `${e.id} changed the identity or due time of ${id}`);
    const keptQuestions = n.questions.length >= it.questions.length && it.questions.every((q, i) => {
      const m = n.questions[i];
      return m !== undefined && canonical({ ...q, status: 0 }) === canonical({ ...m, status: 0 }) && (q.status === m.status || (q.status === "open" && m.status === "answered"));
    });
    if (!keptQuestions) flag("I08.T4", `${e.id} removed, reordered or reopened a question of ${id}`);
    if (canonical(it) === canonical(n)) continue;
    const evidenceSame = canonical(it.evidence) === canonical(n.evidence);
    const added = n.questions.length - it.questions.length;
    const ok =
      e.kind === "checkpoint" ? id === `rq:${e.payload.dag.id}@${e.payload.dag.v}/${e.payload.checkpoint}` && n.status === "collecting" && added === 0 && canonical(it.questions) === canonical(n.questions)
      : e.kind === "tick" ? (it.status === "planned" || it.status === "collecting") && it.due <= e.payload.to && n.status === "ready" && evidenceSame && added === 0 && canonical(it.questions) === canonical(n.questions)
      : e.kind === "raiseQuestion" ? id === e.payload.review && n.status === "blocked" && evidenceSame && added === 1 && n.questions[n.questions.length - 1]!.id === e.payload.question.id && n.questions[n.questions.length - 1]!.status === "open"
      : e.kind === "submitFeedback" ? id === e.payload.review && evidenceSame && added === 0 && n.questions.every((q, i) => q.status === it.questions[i]!.status || e.payload.answers.some((a) => a.question === q.id))
        && n.status === (n.questions.some((q) => q.status === "open") ? it.status : "decided")
      : false;
    if (!ok) flag("I08.T4", `${e.id} (${e.kind}) changed review item ${id} (${it.status} to ${n.status}) in a way §8.2 does not give that event`);
  }

  // I11.T3 the halting step: its reason held before it, and it changes only the clock and pendingEffects (contract v2, D017)
  if (e.kind === "halt") {
    const reason = e.payload.reason;
    const held = reason === "cancelled" ? e.actor.kind === "root" : reason !== "fuel_exhausted" && haltReasonHolds(prev, reason);
    if (!held) flag("I11.T3", `${e.id} halts ${reason}, which does not hold in the pre-state`);
    const framed = { ...protectedState(prev), clock: e.at, pendingEffects: [...prev.pendingEffects, ...entry.effects] };
    const oneHalted = entry.effects.length === 1 && entry.effects[0]!.kind === "halted";
    if (!oneHalted || canonical(protectedState(next)) !== canonical(framed)) flag("I11.T3", `${e.id} halt step changed more than the clock and its halted effect`);
  }

  // I09.T1 settle once
  if (e.kind === "settle" && prev.reservations[e.payload.reservation]?.state === "settled") flag("I09.T1", `${e.id} settled ${e.payload.reservation} twice`);

  return out;
}

export type { JudgmentId };
