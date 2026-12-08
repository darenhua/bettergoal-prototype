// What each event kind's payload introduces, references and stamps: the data behind the common
// preconditions of contract §8.1 (rules 5, 8 and 9). One table by kind, so the kind-specific handlers
// never repeat reference or stamp checks.

import type {
  AnyArtifact, Author, Event, Judgment, Problem, Idea, Ref, Snapshot, State, Subject, SubjectKey,
} from "../contract/index.js";
import { has, listed, refKey, } from "./model.js";
import type { Agent } from "../contract/index.js";

export type Facts = {
  /** IDs the payload must introduce: unused in state and distinct within the payload. */
  readonly newIds: string[];
  /** `authoredBy` or `grantedBy` of every record the payload carries. */
  readonly authored: Author[];
  /** Judgments whose assessor and key must be the actor's stamp. */
  readonly judgments: Judgment[];
  readonly refs: Ref[];
  readonly subjects: Subject[];
  /** Plain IDs that must exist (agent, reservation, review item, snapshot, sheet, ...). */
  readonly ids: string[];
  /** Extra resolution tests that failed unknown_ref when false. */
  readonly resolves: (() => boolean)[];
  /** IDs and `id@v` the payload itself creates; they satisfy refs and ids. */
  readonly introduced: Set<string>;
  /** Validity edges of the records the event appends (rule 9). */
  readonly edges: SubjectKey[];
  /** Records the event appends that must have provenance and represent a subject (Spec, DAG). */
  readonly provenance: AnyArtifact[];
};

const empty = (): Facts => ({ newIds: [], authored: [], judgments: [], refs: [], subjects: [], ids: [], resolves: [], introduced: new Set(), edges: [], provenance: [] });

export function idExists(s: State, id: string): boolean {
  if (id.startsWith("ag:")) return has(s.agents, id);
  if (id.startsWith("rs:")) return has(s.reservations, id);
  if (id.startsWith("at:")) return has(s.attempts, id);
  if (id.startsWith("ss:")) return has(s.snapshots, id);
  if (id.startsWith("j:")) return has(s.judgments, id);
  if (id.startsWith("ig:")) return has(s.integrations, id);
  if (id.startsWith("q:")) return has(s.qualifications, id);
  if (id.startsWith("rv:")) return has(s.revocations, id);
  if (id.startsWith("rq:")) return has(s.reviewQueue, id);
  if (id.startsWith("qn:")) return Object.values(s.reviewQueue).some((q) => q.questions.some((x) => x.id === id));
  if (id.startsWith("m:")) return Object.values(s.mailboxes).some((ms) => ms.some((m) => m.id === id));
  if (id.startsWith("p:")) return has(s.problems, id);
  if (id.startsWith("i:")) return has(s.ideas, id);
  if (id.startsWith("spec:")) return has(s.artifacts.spec, id);
  if (id.startsWith("dag:")) return has(s.artifacts.dag, id);
  if (id.startsWith("ws:")) return has(s.artifacts.workspace, id);
  if (id.startsWith("sheet:")) return has(s.artifacts.results, id);
  if (id.startsWith("trust:")) return has(s.artifacts.trust, id);
  if (id.startsWith("art:")) return has(s.artifacts.other, id);
  return false;
}

const problemParts = (f: Facts, p: Problem): void => {
  f.authored.push(p.authoredBy);
  f.refs.push(...p.context);
  if (p.cause.kind === "induced") f.refs.push(p.cause.by);
  if (p.cause.kind === "motivated") f.subjects.push(p.cause.by);
};

const ideaParts = (f: Facts, i: Idea): void => {
  f.authored.push(i.authoredBy);
  f.refs.push(i.problem, ...i.deps, ...i.reuses);
  f.edges.push(...[i.problem, ...i.deps, ...i.reuses].map(refKey));
};

function artifactParts(f: Facts, a: AnyArtifact): void {
  f.authored.push(a.authoredBy);
  f.refs.push(a.realizes, ...a.dependsOn, ...(a.previous ? [a.previous] : []));
  f.subjects.push(...a.represents);
  f.edges.push(...a.dependsOn.map(refKey));
  switch (a.kind) {
    case "spec": {
      const refs = [a.content.root, ...Object.values(a.content.selected), ...a.content.assumptions];
      f.refs.push(...refs);
      f.edges.push(...[...Object.values(a.content.selected), ...a.content.assumptions].map(refKey));
      f.provenance.push(a);
      break;
    }
    case "dag":
      f.refs.push(a.content.targetSpec);
      f.edges.push(refKey(a.content.targetSpec));
      f.ids.push(a.content.workspace, a.content.results);
      for (const n of a.content.nodes) {
        f.refs.push(n.idea, n.contract);
        f.ids.push(n.results);
        if (n.childDag) f.ids.push(n.childDag);
        if (n.target.tests) f.subjects.push(n.target.tests);
      }
      f.provenance.push(a);
      break;
    case "workspace": f.ids.push(a.content.head); break;
    case "results": f.ids.push(a.content.scope.dag); f.refs.push(...a.content.criteria.map((c) => c.problem)); break;
    case "trust": f.ids.push(...a.content.qualifications, ...a.content.revocations); break;
    case "other": break;
  }
}

function judgmentParts(f: Facts, j: Judgment): void {
  f.judgments.push(j);
  f.newIds.push(j.id);
  f.subjects.push(j.subject, ...j.findings.map((x) => x.target));
  f.refs.push(j.contract, ...j.evidence, ...j.findings.flatMap((x) => x.evidence));
  if (j.qualification) f.ids.push(j.qualification);
  if (j.attempt) f.ids.push(j.attempt); // D094: the attempt a judgment is about exists already, so one the same event creates does not count
}

const introduceArtifact = (f: Facts, a: AnyArtifact): void => { f.introduced.add(a.id); f.introduced.add(`${a.id}@${a.v}`); };

export function factsOf(s: State, e: Event, sender: Agent | undefined): Facts {
  const f = empty();
  switch (e.kind) {
    case "seed": {
      const p = e.payload;
      problemParts(f, p.problem); f.authored.push(p.idea.authoredBy);
      for (const a of [p.spec, p.dag, p.workspace, p.trust, ...p.results]) f.authored.push(a.authoredBy);
      for (const q of p.qualifications) f.authored.push(q.grantedBy);
      break;
    }
    case "proposeProblem": problemParts(f, e.payload.problem); break;
    case "proposeIdea": ideaParts(f, e.payload.idea); f.refs.push(...e.payload.evidence); break;
    case "selectIdea": f.ids.push(e.payload.spec); artifactParts(f, e.payload.next); break;
    case "decompose": {
      const p = e.payload;
      f.refs.push(p.idea, ...p.evidence);
      for (const q of p.induced) { f.authored.push(q.authoredBy); f.refs.push(...q.context); }
      ideaParts(f, p.nextIdea);
      break;
    }
    case "refine": f.refs.push(e.payload.target, ...e.payload.evidence); artifactParts(f, e.payload.next); break;
    case "proposePlan": {
      const p = e.payload;
      f.introduced.add(p.dag.id);
      for (const r of p.results) { introduceArtifact(f, r); }
      if (p.workspace) introduceArtifact(f, p.workspace);
      f.refs.push(...p.evidence);
      artifactParts(f, p.dag);
      for (const r of p.results) artifactParts(f, r);
      if (p.workspace) artifactParts(f, p.workspace);
      break;
    }
    case "requestSpawn": {
      const p = e.payload;
      f.newIds.push(p.child, p.reservation);
      f.refs.push(p.assignment.dag, p.assignment.problem, p.assignment.idea, p.assignment.contract, ...p.inputRefs);
      f.ids.push(p.baseSnapshot);
      if (p.reviews) { f.subjects.push(p.reviews.target); if (p.reviews.agent) f.ids.push(p.reviews.agent); }
      break;
    }
    case "dispatch": f.ids.push(e.payload.agent); break;
    case "checkpoint": {
      const p = e.payload;
      f.refs.push(p.dag, ...p.evidence);
      if (p.snapshot) f.newIds.push(p.snapshot.id);
      for (const a of p.artifacts) { introduceArtifact(f, a); artifactParts(f, a); }
      f.resolves.push(() => s.artifacts.dag[p.dag.id]?.[p.dag.v - 1]?.content.checkpoints.some((cp) => cp.id === p.checkpoint) ?? false);
      break;
    }
    case "reportDivergence": f.subjects.push(e.payload.finding.target); f.refs.push(...e.payload.finding.evidence); break;
    case "proposeSteering": {
      const p = e.payload;
      f.ids.push(p.target); f.newIds.push(p.message); f.refs.push(...p.evidence);
      if (p.changes?.contract) f.refs.push(p.changes.contract);
      if (p.changes?.inputs) f.refs.push(...p.changes.inputs);
      break;
    }
    case "ackSteering": f.ids.push(e.payload.message); break;
    case "submitReturn": {
      const p = e.payload;
      f.ids.push(p.reservation); f.newIds.push(p.attempt);
      if (p.candidateSnapshot) f.newIds.push(p.candidateSnapshot.id);
      for (const a of p.artifacts) { introduceArtifact(f, a); artifactParts(f, a); }
      f.refs.push(...p.outputRefs, ...p.observations);
      for (const j of p.judgments) judgmentParts(f, j);
      break;
    }
    case "recordJudgment": judgmentParts(f, e.payload.judgment); break;
    case "commit": f.subjects.push(e.payload.subject); f.ids.push(e.payload.sheet); break;
    case "integrate": {
      const p = e.payload;
      f.newIds.push(p.integration);
      f.subjects.push({ kind: "node", dag: p.node.dag, node: p.node.node });
      f.ids.push(p.attempt, p.workspace, p.sheet);
      break;
    }
    case "falsify": f.subjects.push(e.payload.subject, e.payload.experiment); f.ids.push(...e.payload.authority); break;
    case "qualify": {
      const q = e.payload.qualification;
      f.newIds.push(q.id); f.authored.push(q.grantedBy); f.refs.push(...q.evidence); f.ids.push(...q.judgments);
      break;
    }
    case "revoke": {
      const r = e.payload.revocation;
      f.newIds.push(r.id); f.ids.push(r.qualification, ...r.judgments); f.refs.push(...r.evidence);
      break;
    }
    case "settle": case "fail": f.ids.push(e.payload.reservation); break;
    case "cancel": f.ids.push(e.payload.agent); break;
    case "raiseQuestion": {
      const p = e.payload;
      f.ids.push(p.review); f.newIds.push(p.question.id); f.subjects.push(p.question.target); f.refs.push(...p.question.alternatives);
      break;
    }
    case "submitFeedback": {
      f.ids.push(e.payload.review);
      for (const a of e.payload.answers) judgmentParts(f, a.judgment);
      break;
    }
    case "tick": case "yield": case "halt": break;
  }
  void sender;
  return f;
}

/** The expected assessor stamp of a judgment sent by this actor (§6, I05.T2); undefined when the actor cannot send one. */
export function judgmentStampOk(s: State, e: Event, sender: Agent | undefined, j: Judgment): boolean {
  const a = e.actor;
  if (a.kind === "verifier") {
    return j.assessor.kind === "external" && j.assessor.source === "test-runner" && j.assessor.id === a.id &&
      j.assessorKey.assessor === a.key.assessor && j.assessorKey.version === a.key.version && j.assessorKey.scopeTag === a.key.scopeTag &&
      listed(s.policy.assessorKeys.verifier, a.key);
  }
  if (a.kind === "root") {
    return j.assessor.kind === "external" && j.assessor.source === "human" && j.assessor.id === "root" && listed(s.policy.assessorKeys.human, j.assessorKey);
  }
  if (a.kind === "agent") {
    const rk = sender?.reviews?.key;
    return j.assessor.kind === "agent" && j.assessor.agent === a.agent && rk !== undefined &&
      rk.assessor === j.assessorKey.assessor && rk.version === j.assessorKey.version && rk.scopeTag === j.assessorKey.scopeTag;
  }
  return false;
}

export const snapshotOf = (p: { candidateSnapshot?: Snapshot | undefined; snapshot?: Snapshot | undefined }): Snapshot | undefined => p.candidateSnapshot ?? p.snapshot;
