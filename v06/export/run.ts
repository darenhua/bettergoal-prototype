// runReplay(input) -> Replay. Pure (no fs, no clock): a deterministic fold of the reducer over the serialized world.
// One source, two encodings: runReplayCompact builds the once-emitted tables as it folds (it scales to thousands of frames),
// and runReplay = expandReplay(lossless compact), the per-frame Replay for small inputs.
import { derive, type Derived } from "../core/derive.js";
import { exposeWith, frontier, targetOf } from "../core/expose.js";
import { checkInvariants, type InvariantResult } from "../core/invariants.js";
import { emptyState, makeKernel } from "../core/kernel.js";
import { ProjectCache, projectRaw } from "../core/project.js";
import type { ActionTemplate, Actor, Event, GuardId, Message, Request, State } from "../core/types.js";
import type { InputItem, WorldInput } from "../world/types.js";
import { CompactBuilder, expandReplay, partsOf } from "./compact.js";
import type { Change, ChoiceOption, ChoiceOut, CompactFrame, CompactReplay, Frame, Replay } from "./schema.js";

export type RunOptions = {
  disabled?: ReadonlySet<GuardId>; generatedBy?: string; commit?: string;
  /** Check K1-K8 every n frames (default 1 = every frame). A skipped frame carries the previous result; chapter ends and the last frame are always checked. */
  checkEvery?: number;
  keepStates?: boolean; lossless?: boolean; frontierCap?: number; choiceActors?: number; choiceOptions?: number;
};
export type RunReport = { replay: Replay; problems: string[]; states: State[] };
export type CompactReport = { compact: CompactReplay; problems: string[]; states?: State[]; checked: number };

function actorOfEvent(s: State, ev: Event): string | undefined {
  if (ev.type === "request") return ev.actor;
  const rt = ev.rt;
  if (rt.kind === "dispatch" || rt.kind === "yield") return rt.actor;
  if (rt.kind === "effectResult") return s.attempts["realize" in rt ? rt.realize.attempt : rt.review.attempt]?.actor;
  if (rt.kind === "humanDecision") return s.attempts[rt.review.attempt]?.actor;
  if (rt.kind === "checkpoint" || rt.kind === "timeout" || rt.kind === "cancelAck") return s.attempts[rt.attempt]?.actor;
  return undefined;
}
const eventKind = (ev: Event): string => (ev.type === "request" ? ev.request.kind : ev.rt.kind);

/** Default reason code of the mock policy for a request (an input item can override it with `reason`). */
export function reasonOf(item: InputItem): string {
  if (item.reason) return item.reason;
  const ev = item.event;
  if (ev.type !== "request") return "runtime";
  if (!item.expect.ok) return "probe-illegal";
  const r: Request = ev.request;
  switch (r.kind) {
    case "decompose": return r.reuse ? "run-retained-module" : r.lifetime === "rolling" ? "retain-scope" : r.returnTo.route === "work" ? "delegate-node" : "research-fanout";
    case "realize": return r.node ? "direct-task" : "seed-draft";
    case "review": return "review-evidence";
    case "revise": return r.mode === "publish" ? "publish-reviewed" : "stage-candidate";
    case "return": return r.outcome === "verified" ? "return-evidence" : "return-unresolved";
    case "send": return "steer";
  }
}

/** Map a template target (batch, actor, anchor) onto a graph node or materialization id, keeping the original as the anchor. */
function viewTarget(s: State, d: Derived, target: string): { target: string; anchor?: string } {
  const b = s.batches[target];
  if (b) {
    const first = b.ops.find((o) => o.op === "putObject" && o.object.kind === "artifact");
    return { target: first && first.op === "putObject" && first.object.kind === "artifact" ? first.object.id : b.scope, anchor: target };
  }
  const a = s.actors[target];
  if (a) return { target: a.target, anchor: target };
  if (s.objects.artifacts[target] || s.objects.ideas[target] || s.objects.problems[target] || d.findNode(target)) return { target };
  const holder = d.resolveAnchor(target, "trial")?.artifact ?? d.resolveAnchor(target, "accepted")?.artifact ?? d.inlineOwner(target);
  return { target: holder ?? target, anchor: target };
}
const mapTpl = (s: State, d: Derived, t: ActionTemplate): ChoiceOption => {
  const v = viewTarget(s, d, t.target);
  const anchor = t.anchor ?? v.anchor;
  return { kind: t.kind, target: v.target, ...(anchor ? { anchor } : {}), enabled: t.enabled, guards: t.guards };
};
const sameOpt = (a: ChoiceOption, b: ChoiceOption): boolean => a.kind === b.kind && a.target === b.target && (a.anchor ?? null) === (b.anchor ?? null);

type Expose = ReturnType<typeof exposeWith>;
function optionsFor(s: State, d: Derived, expose: Expose, actorId: string, cap: number): ChoiceOption[] {
  const out: ChoiceOption[] = [];
  for (const t of frontier(s, actorId, d)) for (const tpl of expose(s, actorId, t, d)) { out.push(mapTpl(s, d, tpl)); if (out.length >= cap) return out; }
  return out;
}

/** The frame's focus node: the graph node the event is about. */
function focusOf(s0: State, s1: State, ev: Event, has: (id: string) => boolean): string {
  const pick = (...ids: (string | undefined)[]): string => ids.find((x): x is string => !!x && has(x)) ?? s1.policy.rootIdea;
  if (ev.type === "request") {
    const r = ev.request, a = s1.actors[ev.actor];
    switch (r.kind) {
      case "decompose": return pick(`I${r.name}`, r.reuse, r.parentIdea);
      case "realize": return pick(r.node, r.target);
      case "review": return pick(...(s1.batches[r.subject.ref.id]?.ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "artifact" ? [o.object.id] : [])) ?? []), s1.batches[r.subject.ref.id]?.scope);
      case "revise": {
        const b = r.mode === "publish" ? s1.batches[r.batch] : undefined;
        const first = (b?.ops ?? (r.mode === "stage" ? r.batch.ops : [])).find((o) => o.op === "putObject" && o.object.kind === "artifact");
        return pick(first && first.op === "putObject" && first.object.kind === "artifact" ? first.object.id : undefined, a?.idea);
      }
      case "return": return pick(a?.idea);
      case "send": return pick(s1.actors[r.to]?.idea);
    }
  }
  const rt = ev.rt;
  if (rt.kind === "seed") return pick(rt.seed.idea.id);
  const act = actorOfEvent(s0, ev);
  const at = rt.kind === "effectResult" ? s1.attempts["realize" in rt ? rt.realize.attempt : rt.review.attempt] : rt.kind === "checkpoint" || rt.kind === "timeout" || rt.kind === "cancelAck" ? s1.attempts[rt.attempt] : undefined;
  if (at?.node) return pick(at.node.id, at.target);
  if (at?.target) return pick(at.target);
  if (at?.evaluation) return pick(...(s1.batches[s1.evaluations[at.evaluation]?.subject.ref.id ?? ""]?.ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "artifact" ? [o.object.id] : [])) ?? []));
  return pick(act ? s1.actors[act]?.target : undefined, s1.policy.rootIdea);
}

/** Attribute each changed row to the routing rule that fired: a message delivered on this frame whose subject or recipient names the row. */
function attribute(raw: { id: string; kind: Change["kind"]; via: string[] }[], delivered: Message[], cause: string): Change[] {
  return raw.map((c) => {
    const base = c.id.replace(/^sec:/, "").replace(/@\d+$/, "");
    const keys = new Set([base, c.id, ...c.via]);
    let rule: string | undefined;
    for (const m of delivered) { if (keys.has(m.to) || m.subject.split(",").some((x) => keys.has(x))) { rule = m.rule; break; } }
    return { id: c.id, kind: c.kind, ...(rule ? { rule } : {}), cause };
  });
}

const liveNeons = (s: State): Actor[] => Object.values(s.actors).filter((a) => a.role === "neon" && a.life !== "closed");

export function runReplayCompactChecked(input: WorldInput, opts: RunOptions = {}): CompactReport {
  const kernel = makeKernel(opts.disabled ? { disabled: opts.disabled } : {});
  const expose = exposeWith(opts.disabled ?? new Set());
  const problems: string[] = [];
  const frames: CompactFrame[] = [];
  const states: State[] = [];
  const chapters: Replay["chapters"] = [];
  const builder = new CompactBuilder(!!opts.lossless);
  const cache = new ProjectCache();
  const every = Math.max(1, opts.checkEvery ?? 1);
  const fcap = opts.frontierCap ?? 160, ccap = opts.choiceOptions ?? 24, nAct = opts.choiceActors ?? 8;
  let s = emptyState();
  let dCur = derive(s);
  let inv: InvariantResult[] = [];
  let checked = 0;
  let goal = "";
  for (const ch of input.chapters) for (const it of ch.items) if (!goal && it.event.type === "runtime" && it.event.rt.kind === "seed") goal = it.event.rt.seed.problem.objective;
  for (const ch of input.chapters) {
    const from = frames.length;
    ch.items.forEach((item, k) => {
      const ev = item.event;
      const i = frames.length;
      const sPrev = s;
      const actorId = actorOfEvent(sPrev, ev);
      // ---- the choices the Neons faced (request frames): computed on the state before the event
      let choices: ChoiceOut[] = [];
      let chosen: Frame["actionSpace"]["chosen"];
      let templates: ChoiceOption[] = [];
      let actionActor = ev.type === "request" ? ev.actor : undefined;
      if (ev.type === "request") {
        const dPrev = dCur; // the Derived of the state before this event (built once, after the previous event)
        const reason = reasonOf(item);
        const neons = liveNeons(sPrev);
        const order = [ev.actor, ...neons.filter((a) => a.id !== ev.actor).sort((a, b) => (a.life === "running" ? 0 : a.life === "queued" ? 1 : 2) - (b.life === "running" ? 0 : b.life === "queued" ? 1 : 2)).map((a) => a.id)].filter((x, n, arr) => arr.indexOf(x) === n && !!sPrev.actors[x]).slice(0, nAct);
        for (const a of order) {
          const opts2 = optionsFor(sPrev, dPrev, expose, a, ccap);
          let taken: number | null = null;
          if (a === ev.actor) {
            const tgt = targetOf(sPrev.actors[a], ev.request);
            const hit = expose(sPrev, a, tgt, dPrev).find((x) => x.kind === ev.request.kind);
            if (hit) {
              const m = mapTpl(sPrev, dPrev, hit);
              let at = opts2.findIndex((o) => sameOpt(o, m));
              if (at < 0) { opts2.unshift(m); at = 0; if (opts2.length > ccap) opts2.pop(); }
              taken = at;
              chosen = { kind: m.kind, target: m.target, ...(m.anchor ? { anchor: m.anchor } : {}) };
              if (item.expect.ok && !hit.enabled) problems.push(`frame ${i} (${ev.id}): accepted ${ev.request.kind} was not an enabled template at ${tgt} [${hit.guards.join(",")}]`);
            } else if (item.expect.ok) problems.push(`frame ${i} (${ev.id}): accepted ${ev.request.kind} had no template at ${tgt}`);
            templates = opts2;
          }
          choices.push({ actor: a, at: viewTarget(sPrev, dPrev, sPrev.actors[a]!.idea).target, options: opts2, taken, rationale: a === ev.actor ? [reason] : [`standing:${sPrev.actors[a]!.life}`] });
        }
      }
      const r = kernel.reduce(sPrev, ev);
      s = r.state;
      // ---- project incrementally and fold into the once-emitted tables
      dCur = derive(s);
      const raw = projectRaw(s, cache, { edges: !!opts.lossless, derived: dCur });
      builder.ingest(i, partsOf(raw), { eventKind: eventKind(ev), actor: actorId ?? null }, []);
      const changes = attribute(builder.drainChanges(), r.delivered, ev.id);
      const last = k === ch.items.length - 1;
      if (i % every === 0 || last || inv.length === 0) { inv = checkInvariants(s); checked++; for (const x of inv) if (!x.ok) problems.push(`frame ${i} (${ev.id}): ${x.group} violated: ${x.detail}`); }
      const got = r.verdict;
      if (item.expect.ok !== got.ok) problems.push(`frame ${i} (${ev.id}): expected ${item.expect.ok ? "accept" : "reject " + item.expect.guards.join(",")} but got ${got.ok ? "accept" : "reject " + got.guards.join(",") + " (" + got.reason + ")"}`);
      else if (!item.expect.ok && !got.ok) {
        const missing = item.expect.guards.filter((g) => !got.guards.includes(g));
        if (missing.length) problems.push(`frame ${i} (${ev.id}): rejected for ${got.guards.join(",")} but expected ${missing.join(",")}`);
      }
      // ---- the frontier (post-state): ready targets across the Neons that can act next (plan nodes ready, candidates awaiting a decision, drafts), capped
      const dPost = dCur;
      const front = new Set<string>();
      const actors = liveNeons(s).filter((a) => a.life === "running" || a.life === "queued").slice(0, 12);
      for (const a of actors) {
        const idea = dPost.idea(a.idea);
        for (const t of frontier(s, a.id, dPost)) {
          const node = dPost.findNode(t);
          const ready = node ? dPost.nodeStatus(node.node) === "ready" : !!s.batches[t] || (!!s.objects.artifacts[t] && idea !== undefined) ;
          if (ready) front.add(viewTarget(s, dPost, t).target);
          if (front.size >= fcap) break;
        }
      }
      if (ev.type !== "request") {
        // runtime frames show what the focus actor faces next
        let postActor = actorId && s.actors[actorId]?.role === "neon" ? actorId : actorId ? s.actors[actorId]?.parent : undefined;
        if (postActor && s.actors[postActor]?.life === "closed") postActor = s.actors[postActor]?.parent;
        if (!postActor || s.actors[postActor]?.role !== "neon") postActor = actors.find((a) => a.life === "running")?.id ?? actors[0]?.id;
        actionActor = postActor;
        templates = postActor ? optionsFor(s, dPost, expose, postActor, ccap) : [];
      }
      const frame: CompactFrame = {
        i, t: ev.t, chapter: ch.id,
        event: { id: ev.id, kind: eventKind(ev), ...(actorId ? { actor: actorId } : {}), summary: item.summary, request: ev.type === "request" ? ev.request : ev.rt },
        verdict: got,
        actionSpace: { actor: actionActor ?? s.policy.rootIdea, templates, ...(chosen ? { chosen } : {}) },
        messages: r.delivered.map((m) => ({ id: m.id, rule: m.rule, to: m.to, from: m.from })),
        ledger: raw.ledger, invariants: inv.map((x) => ({ group: x.group, ok: x.ok, ...(x.detail ? { detail: x.detail } : {}) })),
        ...(item.finding ? { finding: item.finding } : {}),
        focus: focusOf(sPrev, s, ev, (id) => cache.nodeObj.has(id)),
        changes, frontier: [...front], choices,
      };
      frames.push(frame);
      if (opts.keepStates) states.push(s);
    });
    chapters.push({ id: ch.id, title: ch.title, useCases: ch.useCases, from, to: frames.length - 1 });
  }
  const meta: Replay["meta"] = {
    specVersion: "0.6", generatedBy: opts.generatedBy ?? "v06/export/run.ts", commit: opts.commit ?? "uncommitted", scenario: input.scenario, frames: frames.length,
    goal, ...(input.product ? { product: input.product } : {}),
  };
  return { compact: builder.finish(meta, chapters, frames), problems, ...(opts.keepStates ? { states } : {}), checked };
}

export const runReplayCompact = (input: WorldInput, opts: RunOptions = {}): CompactReplay => runReplayCompactChecked(input, opts).compact;

/** The per-frame Replay (expanded) with the run's problems and per-frame states. For small inputs. */
export function runReplayChecked(input: WorldInput, opts: RunOptions = {}): RunReport {
  const rep = runReplayCompactChecked(input, { ...opts, lossless: true, keepStates: true });
  return { replay: expandReplay(rep.compact), problems: rep.problems, states: rep.states ?? [] };
}
export const runReplay = (input: WorldInput, opts: RunOptions = {}): Replay => expandReplay(runReplayCompactChecked(input, { ...opts, lossless: true }).compact);
export type { InputItem };
