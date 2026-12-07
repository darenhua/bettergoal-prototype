// The working copy a handler mutates, and the shared mutation steps: appending versions, standing,
// invalidation cascades, supersession, effects and messages. A handler runs every precondition before
// its first mutation, and `Draft` replaces records (never edits them in place), so the pre-state `s`
// is never touched and a rejected step discards the draft.

import type {
  Agent, AgentId, AnyArtifact, Author, Effect, EffectId, Event, EventId, GuardId, Idea, Invalidation, Message, MessageKind,
  Problem, Ref, SheetId, Standing, State, Subject, SubjectKey, Tier,
} from "../contract/index.js";
import { entries, invalidAt, keyIsCurrent, premises, structuralDeps, subjectKey, validityEdges } from "./model.js";
import { AGENT_ROLES } from "./tables.js";

export type Draft = { -readonly [K in keyof State]: State[K] };
export type GuardPred = (g: GuardId) => boolean;

export type Ctx<E extends Event = Event> = {
  readonly s: State;
  readonly e: E;
  readonly on: GuardPred;
  readonly d: Draft;
  readonly fx: Effect[];
  /** The sending agent's pre-state record, for agent actors. */
  readonly sender: Agent | undefined;
  msgs: number;
};

export const draftOf = (s: State): Draft => ({ ...s });
export const put = <K extends string, V>(m: Readonly<Record<K, V>>, k: K, v: V): Record<K, V> => ({ ...m, [k]: v });

// ---------------------------------------------------------------- effects and messages

export function emit(c: Ctx, f: (id: EffectId, cause: EventId) => Effect): void {
  c.fx.push(f(`fx:${c.e.id}/${c.fx.length}`, c.e.id));
}

export function addMessage(c: Ctx, to: AgentId, from: AgentId | "controller", kind: MessageKind, refs: readonly Ref[], id?: Message["id"]): void {
  const m: Message = { id: id ?? `m:${c.e.id}/${c.msgs++}`, to, from, kind, refs, event: c.e.id, delivered: false };
  c.d.mailboxes = put(c.d.mailboxes, to, [...(c.d.mailboxes[to] ?? []), m]);
}

export const setAgent = (c: Ctx, a: Agent): void => { c.d.agents = put(c.d.agents, a.id, a); };
export const patchAgent = (c: Ctx, id: AgentId, p: Partial<Agent>): void => {
  const a = c.d.agents[id];
  if (a) setAgent(c, { ...a, ...p });
};
export const releaseSlot = (c: Ctx, id: AgentId): void => {
  c.d.slots = { ...c.d.slots, holders: c.d.slots.holders.filter((h) => h !== id) };
};

/** Marks an active agent for cancellation once (flag and effect together). */
export function requestCancel(c: Ctx, id: AgentId): void {
  const a = c.d.agents[id];
  if (!a || a.cancelRequested) return;
  setAgent(c, { ...a, cancelRequested: true });
  emit(c, (fid, cause) => ({ id: fid, cause, kind: "cancelActor", agent: id }));
}

// ---------------------------------------------------------------- standing

export const setStanding = (d: Draft, st: Standing): void => { d.standing = put(d.standing, subjectKey(st.subject), st); };

/** The tier a proposal from this event's actor reaches without verification (policy rules, never "accepted"). */
export function tierFor(c: Ctx): Tier {
  if (!c.sender) return "proposed";
  const r = c.s.policy.rules.find((x) => x.role === c.sender!.role && x.command === c.e.kind);
  return r?.grants ?? "proposed";
}

export function appendProblem(d: Draft, p: Problem, tier: Tier): void {
  d.problems = put(d.problems, p.id, [...(d.problems[p.id] ?? []), p]);
  setStanding(d, { subject: { kind: "problem", ref: { id: p.id, v: p.v } }, tier });
}

export function appendIdea(d: Draft, i: Idea, tier: Tier): void {
  d.ideas = put(d.ideas, i.id, [...(d.ideas[i.id] ?? []), i]);
  setStanding(d, { subject: { kind: "idea", ref: { id: i.id, v: i.v } }, tier });
}

/** Appends an artifact version to its kind's map; `tier` undefined records no standing (minted workspace and trust versions). */
export function appendArtifact(d: Draft, a: AnyArtifact, tier: Tier | undefined): void {
  const arts = d.artifacts;
  switch (a.kind) {
    case "spec": d.artifacts = { ...arts, spec: put(arts.spec, a.id, [...(arts.spec[a.id] ?? []), a]) }; break;
    case "dag": d.artifacts = { ...arts, dag: put(arts.dag, a.id, [...(arts.dag[a.id] ?? []), a]) }; break;
    case "workspace": d.artifacts = { ...arts, workspace: put(arts.workspace, a.id, [...(arts.workspace[a.id] ?? []), a]) }; break;
    case "results": d.artifacts = { ...arts, results: put(arts.results, a.id, [...(arts.results[a.id] ?? []), a]) }; break;
    case "trust": d.artifacts = { ...arts, trust: put(arts.trust, a.id, [...(arts.trust[a.id] ?? []), a]) }; break;
    case "other": d.artifacts = { ...arts, other: put(arts.other, a.id, [...(arts.other[a.id] ?? []), a]) }; break;
  }
  if (tier !== undefined) setStanding(d, { subject: { kind: "artifact", ref: { id: a.id, v: a.v } }, tier });
}

export function setInvalid(d: Draft, subject: Subject, invalid: Invalidation, tierIfNew: Tier = "proposed"): void {
  const key = subjectKey(subject);
  const st = d.standing[key];
  d.standing = put(d.standing, key, { ...(st ?? { subject, tier: tierIfNew }), invalid });
}

// ---------------------------------------------------------------- invalidation propagation

/**
 * Staleness cascades along validity edges to a fixpoint (§5): an accepted subject goes stale through
 * its `basis.deps`, a subject without a basis through its structural edges and premises. No-op when
 * the `invalidation` guard is disabled (SUBSTITUTIONS: "leaves dependents untouched").
 */
export function cascade(c: Ctx): void {
  if (!c.on("invalidation")) return;
  const d = c.d;
  for (let changed = true; changed;) {
    changed = false;
    for (const [key, st] of entries(d.standing)) {
      if (st.invalid !== undefined) continue;
      const edges = st.basis ? st.basis.deps : validityEdges(d, st.subject);
      const cause = edges.find((x) => d.standing[x]?.invalid !== undefined) ?? edges.find((x) => invalidAt(d, x));
      if (cause === undefined) continue;
      d.standing = put(d.standing, key, { ...st, invalid: { kind: "stale", cause: { kind: "dependency", subject: cause }, event: c.e.id } });
      changed = true;
    }
  }
}

/** Whether `oldKey` is an edge a new version supersedes: an acceptance dependency, a child aggregate or a current premise. */
function supersedable(d: Draft, subject: Subject, oldKey: SubjectKey, deps: readonly SubjectKey[]): boolean {
  if (!deps.includes(oldKey)) return false;
  if (structuralDeps(d, subject).includes(oldKey)) return true;
  const p = premises(d, subject).find((x) => x.key === oldKey);
  return p === undefined ? !validityEdges(d, subject).includes(oldKey) : p.current;
}

/** A new version of X marks stale the valid accepted current subjects that depended on the old one, then cascades. */
export function supersede(c: Ctx, oldKey: SubjectKey): void {
  if (!c.on("invalidation")) return;
  const d = c.d;
  for (const [key, st] of entries(d.standing)) {
    if (st.tier !== "accepted" || st.invalid !== undefined || !st.basis || !keyIsCurrent(d, key)) continue;
    if (!supersedable(d, st.subject, oldKey, st.basis.deps)) continue;
    d.standing = put(d.standing, key, { ...st, invalid: { kind: "stale", cause: { kind: "superseded", subject: oldKey }, event: c.e.id } });
  }
  cascade(c);
}

/** A new version of a Results sheet marks stale every valid accepted subject whose basis pinned the old one. */
export function supersedeContract(c: Ctx, old: Ref<SheetId>): void {
  if (!c.on("invalidation")) return;
  const d = c.d;
  for (const [key, st] of entries(d.standing)) {
    if (st.tier !== "accepted" || st.invalid !== undefined || !st.basis || st.basis.contract.id !== old.id || st.basis.contract.v !== old.v) continue;
    d.standing = put(d.standing, key, { ...st, invalid: { kind: "stale", cause: { kind: "contract_superseded", contract: old }, event: c.e.id } });
  }
  cascade(c);
}

/** Records the new standing of an accepted subject; the caller built the basis. */
export function accept(d: Draft, subject: Subject, basis: NonNullable<Standing["basis"]>): void {
  setStanding(d, { subject, tier: "accepted", basis });
}

export const authorStamp = (c: Ctx): Author | undefined =>
  c.e.kind === "seed" ? { kind: "seed" }
  : c.e.actor.kind === "root" ? { kind: "root" }
  : c.e.actor.kind === "controller" ? { kind: "controller" }
  : c.e.actor.kind === "agent" && c.sender ? { kind: "agent", agent: c.e.actor.agent, role: c.sender.role }
  : undefined;

export const roleAllowed = (kind: Event["kind"], role: Agent["role"]): boolean =>
  ((AGENT_ROLES as Partial<Record<Event["kind"], readonly string[]>>)[kind] ?? []).includes(role);

