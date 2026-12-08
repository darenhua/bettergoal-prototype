// Fork B helpers: stage a typed revision batch, review it, publish it, and assert what the plan change did to the sheet.
import { artifactDigest } from "../core/derive.js";
import type { Artifact, Body, ID, Op, Pin, Ref } from "../core/types.js";
import type { Director } from "./director.js";
import { publish, review, snap, type SlotOutcome } from "./flows.js";
import { rref } from "./seed.js";

export const nextRev = (dir: Director, id: ID): number => dir.d.latestRev(id) + 1;

/** Build a next revision of an existing artifact from its current trial head. */
export function reviseArtifact(dir: Director, id: ID, body: Body, note: string, extra: Partial<Artifact> = {}): Artifact {
  const head = dir.headArtifact(id);
  return { ...head, rev: nextRev(dir, id), body, content: head.content + `\n${note}\n`, materialization: { ...head.materialization, snapshot: snap(head.materialization.workspace) }, ...extra };
}
export const promoteOps = (a: Artifact, extra: Op[] = []): Op[] => [
  ...extra, { op: "putObject", object: a }, { op: "setHead", artifact: a.id, level: "trial", rev: a.rev }, { op: "setHead", artifact: a.id, level: "accepted", rev: a.rev },
];

export type CycleSpec = {
  id: string; ops: Op[]; expects: Pin[]; contract?: Ref; evidence?: Ref[]; evaluation: string; stage: string; publish: string;
  results?: Record<ID, SlotOutcome>; slots?: ID[]; section?: ID; node?: { id: ID; digest: string };
};
/** Stage a batch, review it under its contract, and publish it. Returns nothing: callers read dir.s afterwards. */
export function stageReviewPublish(dir: Director, actor: ID, c: CycleSpec): void {
  const contract = c.contract ?? rref("C:trial");
  dir.req(actor, { kind: "revise", mode: "stage", batch: { id: c.id, expects: c.expects, ops: c.ops, contract, evidence: c.evidence ?? [], ...(c.node ? { node: c.node } : {}) } }, c.stage);
  review(dir, actor, { evaluation: c.evaluation, batch: c.id, ...(c.results ? { results: c.results } : {}), ...(c.slots ? { slots: c.slots } : {}), ...(c.section ? { section: c.section } : {}), summary: `${actor} reviews ${c.id}` });
  publish(dir, actor, c.id, c.publish);
}

/** Snapshot of every section status of an Idea, for before/after assertions that back the scripted claims. */
export const sectionMap = (dir: Director, idea: ID): Record<string, string> => Object.fromEntries(dir.d.sections(idea).map((x) => [x.target, x.status]));
export function assertSections(dir: Director, idea: ID, expect: Record<string, string>, what: string): void {
  const got = sectionMap(dir, idea);
  for (const [k, v] of Object.entries(expect)) if (got[k] !== v) throw new Error(`${what}: section ${k} is ${got[k]}, expected ${v} (all: ${JSON.stringify(got)})`);
}
export const dlOf = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;
void artifactDigest;

/** Give an actor a slot when it needs one (it may already be running). */
export function dispatchTo(dir: Director, actor: ID, summary: string): void {
  if (dir.s.actors[actor]?.life === "running") return;
  dir.dispatch(actor, summary);
}
