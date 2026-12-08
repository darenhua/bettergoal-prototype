// Handlers for verification and trust: recordJudgment, commit, integrate, falsify, qualify, revoke, halt.

import type {
  AcceptanceBasis, EventOf, Judgment, JudgmentId, QualificationId, Ref, RejectionReason, SheetId, Subject, TrustArtifact,
} from "../contract/index.js";
import { accept, appendArtifact, cascade, put, requestCancel, setInvalid, supersede, type Ctx } from "./draft.js";
import { haltPreHolds } from "./halt.js";
import {
  acceptsNaming, aggregateOf, applicable, attemptNodeKey, childDagOf, citesIndependentEvidence, dagAggregateAccepts, dagAt, depHolds, entries,
  invalidAt, isActive, isValidAccepted, latestDagAccepted, latestSheetRef, latestV, nodeOf, nodeSubject, refKey, revokedSet, sameKey,
  sameRef, sheetAt, sheetOf, slotById, slotResults, subjectCurrent, subjectKey, unresolvedReason, validityEdges, type AggFlags, type SlotResult,
} from "./model.js";

type R = RejectionReason | undefined;

const flagsOf = (c: Ctx): AggFlags => ({ veto: c.on("veto"), noSelf: c.on("no-self-acceptance"), requiredVerifier: c.on("required-verifier") });

/**
 * D061, D080: an applicable reject or uncertain on a required slot cannot be recorded against a subject accepted under that contract.
 * Every channel that records a judgment asks this: `recordJudgment`, a reviewer's `submitReturn`, a `submitFeedback` answer.
 */
export function vetoesAccepted(c: Ctx, j: Judgment): boolean {
  if (!c.on("veto") || j.verdict === "accept") return false;
  const b = c.s.standing[subjectKey(j.subject)];
  const slot = slotById(sheetAt(c.s, j.contract), j.slot);
  return isValidAccepted(b) && b!.basis !== undefined && sameRef(b!.basis.contract, j.contract) && slot?.required === true && applicable(c.s, j, slot, revokedSet(c.s));
}

/**
 * D105, D106 (contract v3.5): every channel that records a judgment files it under the sheet that judges its subject: `recordJudgment`, a reviewer's
 * `submitReturn`, a `submitFeedback` answer. A subject with no sheet, or a contract that is another sheet, is `malformed_payload` (guard `sheet-scope`).
 */
export const outOfScope = (c: Ctx, j: Judgment): boolean => c.on("sheet-scope") && sheetOf(c.s, j.subject) !== j.contract.id;

export function recordJudgment(c: Ctx<EventOf<"recordJudgment">>): R {
  const j = c.e.payload.judgment;
  if (outOfScope(c, j)) return "malformed_payload";
  if (vetoesAccepted(c, j)) return "invalid_lifecycle";
  c.d.judgments = put(c.d.judgments, j.id, j);
  const led = c.d.sheets[j.contract.id] ?? { attempts: [], judgments: [] };
  c.d.sheets = put(c.d.sheets, j.contract.id, { ...led, judgments: [...led.judgments, j.id] });
  return undefined;
}

// ---------------------------------------------------------------- shared acceptance machinery

type Verdict = { readonly results: SlotResult[]; readonly aggregate: "accept" | "reject" | "unresolved" };

/** The aggregate of `subj` under the current version of `sheet`, with the DAG-aggregate faulty branch (aggregate-independent off). */
function judge(c: Ctx, subj: Subject, contract: Ref<SheetId>): Verdict {
  const f = flagsOf(c);
  const results = slotResults(c.s, subj, contract, f);
  if (!c.on("aggregate-independent") && subj.kind === "artifact" && subj.ref.id.startsWith("dag:")) {
    // SUBSTITUTIONS aggregate-independent: the aggregate accepts when every node of the revision is accepted (pass count).
    const dag = dagAt(c.s, subj.ref as Ref<`dag:${string}`>);
    const all = dag !== undefined && dag.content.nodes.length > 0 && dag.content.nodes.every((n) => isValidAccepted(c.s.standing[`node:${dag.id}@${dag.v}/${n.id}`]));
    return { results, aggregate: all ? "accept" : "unresolved" };
  }
  return { results, aggregate: aggregateOf(results, f) };
}

/**
 * The recorded basis of an accepted subject (§4): contract, one judgment per required slot, edges, qualifications, event.
 * For an integration, `attempt` is the integrated attempt: each slot cites the smallest-ID accept that names it (D094).
 */
function basisOf(c: Ctx, subj: Subject, contract: Ref<SheetId>, v: Verdict, extra: Partial<AcceptanceBasis> = {}, attempt?: string): AcceptanceBasis {
  const dag = subj.kind === "artifact" && subj.ref.id.startsWith("dag:") ? dagAt(c.s, subj.ref as Ref<`dag:${string}`>) : undefined;
  const judgments: Record<string, JudgmentId> = {};
  for (const r of v.results) {
    const independent = dag ? r.accepts.find((j) => citesIndependentEvidence(c.s, dag, [j.id], c.on("evidence-produced"))) : undefined;
    const named = attempt !== undefined && c.on("attempt-judged") ? r.accepts.find((j) => j.attempt === attempt) : undefined;
    const pick = independent?.id ?? named?.id ?? r.judgment;
    if (pick !== undefined && r.verdict === "accept") judgments[r.slot.id] = pick;
  }
  const quals = [...new Set(Object.values(judgments).flatMap((jid) => c.s.judgments[jid]?.qualification ?? []))];
  const child = childDagOf(c.s, subj);
  const deps = [...validityEdges(c.s, subj), ...(child !== undefined ? [`artifact:${child}@${latestV(c.s, child)}`] : [])];
  return { contract, judgments, deps, qualifications: quals, ...extra, event: c.e.id };
}

/** Records the acceptance, and under the `falsify-separation` faulty branch also the tested hypothesis. */
function acceptSubject(c: Ctx, subj: Subject, basis: AcceptanceBasis): void {
  accept(c.d, subj, basis);
  const tests = subj.kind === "node" ? nodeOf(dagAt(c.s, subj.dag), subj.node)?.target.tests : undefined;
  if (tests && !c.on("falsify-separation")) accept(c.d, tests, { contract: basis.contract, judgments: basis.judgments, deps: [], qualifications: basis.qualifications, event: basis.event });
}

/** Aggregate `reject`: the subject version becomes invalid `rejected` for good, citing the vetoing judgment (§8.2 `commit`). */
function recordRejection(c: Ctx, subj: Subject, v: Verdict): void {
  const jid = v.results.find((r) => r.verdict === "reject")?.judgment;
  if (jid === undefined) return;
  setInvalid(c.d, subj, { kind: "rejected", cause: { kind: "required_reject", judgment: jid }, event: c.e.id });
  cascade(c);
}

/** Checks 7 to 9 of `commit` and checks 11 to 13 of `integrate`: contract, dependencies, child DAG. */
function dependencyChecks(c: Ctx, subj: Subject, contract: Ref<SheetId>): R {
  if (c.on("required-verifier") && !(sheetAt(c.s, contract)?.content.slots.some((x) => x.required) ?? false)) return "empty_contract";
  if (c.on("stale-commit-recheck") && validityEdges(c.s, subj).some((d) => !depHolds(c.s, subj, d, true))) return "stale_dependency";
  const child = childDagOf(c.s, subj);
  if (child !== undefined && c.on("child-integration") && !latestDagAccepted(c.s, child)) return "stale_dependency";
  return undefined;
}

export function commit(c: Ctx<EventOf<"commit">>): R {
  const { subject, sheet } = c.e.payload;
  const s = c.s;
  const key = subjectKey(subject);
  const st = s.standing[key];
  if (c.on("stale-commit-recheck") && (st?.invalid !== undefined || isValidAccepted(st))) return "invalid_lifecycle";
  const node = subject.kind === "node" ? nodeOf(dagAt(s, subject.dag), subject.node) : undefined;
  if (c.on("integration-base") && node && node.target.allowedWrites.length > 0) return "invalid_lifecycle";
  if (c.on("stale-commit-recheck") && !subjectCurrent(s, subject)) return "stale_version";
  const own = sheetOf(s, subject);
  if (c.on("sheet-scope") && (own === undefined || sheet !== own)) return "malformed_payload";
  const contract = latestSheetRef(s, sheet); // the judged contract is the sheet's current version, so `stale_contract` cannot arise here
  const dep = dependencyChecks(c, subject, contract);
  if (dep) return dep;
  const v = judge(c, subject, contract);
  if (v.aggregate === "reject") { recordRejection(c, subject, v); return undefined; }
  if (v.aggregate === "unresolved") return unresolvedReason(v.results);
  const dag = subject.kind === "artifact" && subject.ref.id.startsWith("dag:") ? dagAt(s, subject.ref as Ref<`dag:${string}`>) : undefined;
  if (dag && c.on("aggregate-independent") && !citesIndependentEvidence(s, dag, dagAggregateAccepts(s, dag, flagsOf(c)), c.on("evidence-produced"))) return "missing_required_slot";
  acceptSubject(c, subject, basisOf(c, subject, contract, v));
  return undefined;
}

export function integrate(c: Ctx<EventOf<"integrate">>): R {
  const p = c.e.payload, s = c.s;
  const att = s.attempts[p.attempt]!;
  const subject = nodeSubject(p.node.dag, p.node.node);
  const key = subjectKey(subject);
  if (att.disposition !== "work" || att.outcome !== "completed" || attemptNodeKey(att) !== key || s.reservations[att.reservation]?.purpose !== "work") return "invalid_lifecycle";
  const st = s.standing[key];
  if (c.on("stale-commit-recheck") && (st?.invalid !== undefined || isValidAccepted(st))) return "invalid_lifecycle";
  if (c.on("stale-commit-recheck") && !subjectCurrent(s, subject)) return "stale_version";
  if (c.on("epoch-check") && s.agents[att.agent]?.epoch !== att.epoch) return "stale_epoch";
  const ws = s.artifacts.workspace[p.workspace]!;
  const head = ws[ws.length - 1]!.content.head;
  const cand = att.candidateSnapshot ? s.snapshots[att.candidateSnapshot] : undefined;
  if (c.on("integration-base") && (cand === undefined || cand.parent !== head)) return "stale_base";
  const dag = dagAt(s, p.node.dag)!;
  const node = nodeOf(dag, p.node.node)!;
  if (c.on("write-set") && (cand === undefined || cand.writeSet.some((w) => !node.target.allowedWrites.includes(w)))) return "write_outside_target";
  if (c.on("logical-identity") && p.workspace !== dag.content.workspace) return "malformed_payload";
  if (c.on("sheet-scope") && p.sheet !== node.results) return "malformed_payload";
  const contract = latestSheetRef(s, p.sheet);
  if (c.on("stale-commit-recheck") && !sameRef(att.contract, contract)) return "stale_contract";
  const dep = dependencyChecks(c, subject, contract);
  if (dep) return dep;
  const v = judge(c, subject, contract);
  if (v.aggregate === "reject") { recordRejection(c, subject, v); return undefined; } // D049
  if (v.aggregate === "unresolved") return unresolvedReason(v.results);
  if (c.on("attempt-judged") && !acceptsNaming(v.results, p.attempt)) return "missing_required_slot"; // D094: a verdict about another candidate does not support this one
  const candidate = cand!;
  acceptSubject(c, subject, basisOf(c, subject, contract, v, { integration: p.integration, epoch: att.epoch, base: head }, p.attempt));
  const last = ws[ws.length - 1]!;
  appendArtifact(c.d, { ...last, v: last.v + 1, previous: { id: last.id, v: last.v }, authoredBy: { kind: "controller" }, content: { ...last.content, head: candidate.id } }, undefined);
  c.d.integrations = put(c.d.integrations, p.integration, {
    id: p.integration, workspace: p.workspace, node: p.node, attempt: p.attempt, base: head, candidate: candidate.id, resultVersion: last.v + 1,
  });
  supersede(c, `artifact:${last.id}@${last.v}`);
  return undefined;
}

// ---------------------------------------------------------------- falsify

const readsSubject = (c: Ctx, agentId: string, subj: Subject): boolean => {
  const a = c.s.agents[agentId as keyof typeof c.s.agents];
  const res = a ? c.s.reservations[a.reservation] : undefined;
  if (!a) return false;
  const reads = (r: Ref): boolean => (res?.inputRefs ?? []).some((x) => sameRef(x, r));
  switch (subj.kind) {
    case "problem": return reads(subj.ref) || sameRef(a.assignment.problem, subj.ref);
    case "idea": return reads(subj.ref) || sameRef(a.assignment.idea, subj.ref);
    case "artifact": return reads(subj.ref) || sameRef(a.assignment.dag, subj.ref);
    case "node": return a.assignment.dag.id === subj.dag.id && a.assignment.dag.v === subj.dag.v && a.assignment.node === subj.node;
    case "judgment": return false;
  }
};

export function falsify(c: Ctx<EventOf<"falsify">>): R {
  const { subject, experiment, finding, authority } = c.e.payload;
  const s = c.s;
  const key = subjectKey(subject), expKey = subjectKey(experiment);
  if (c.on("append-only") && s.standing[key]?.invalid !== undefined) return "invalid_lifecycle"; // D048
  if (c.on("falsify-authority")) {
    if (!isValidAccepted(s.standing[expKey]) || expKey === key) return "stale_dependency";
    const revoked = revokedSet(s);
    const okJudgment = (jid: JudgmentId): boolean => {
      const j = s.judgments[jid];
      const slot = j ? slotById(sheetAt(s, j.contract), j.slot) : undefined;
      return j !== undefined && slot !== undefined && slot.required && j.verdict === "accept" && subjectKey(j.subject) === expKey && applicable(s, j, slot, revoked);
    };
    if (authority.length === 0 || !authority.every(okJudgment)) return "unqualified_authority";
    const cited = authority.includes(finding.judgment) ? s.judgments[finding.judgment]?.findings.find((f) => f.id === finding.finding) : undefined;
    if (cited === undefined || cited.class !== "invalidated_assumption" || subjectKey(cited.target) !== key) return "unqualified_authority";
  }
  setInvalid(c.d, subject, { kind: "falsified", cause: { kind: "falsification", experiment: expKey, authority, finding }, event: c.e.id });
  cascade(c);
  if (c.on("obsolete-cancel")) for (const a of Object.values(s.agents)) if (isActive(a) && readsSubject(c, a.id, subject)) requestCancel(c, a.id);
  return undefined;
}

// ---------------------------------------------------------------- qualify, revoke

/** Support for a qualification or revocation (§8.2 `qualify`): non-empty, none by the key itself, authoritative. */
function supportCheck(c: Ctx, evidence: readonly Ref[], judgments: readonly JudgmentId[], key: Judgment["assessorKey"] | undefined): R {
  if (!c.on("trust-evidence")) return undefined;
  const s = c.s;
  if (evidence.length + judgments.length === 0) return "unqualified_authority";
  if (key && judgments.some((jid) => s.judgments[jid] && sameKey(s.judgments[jid]!.assessorKey, key))) return "self_judgment";
  const revoked = revokedSet(s);
  const authoritative = (j: Judgment | undefined): boolean => {
    const q = j?.qualification !== undefined ? s.qualifications[j.qualification] : undefined;
    return j !== undefined && j.verdict === "accept" && q !== undefined && sameKey(q.key, j.assessorKey) && !revoked.has(j.qualification!);
  };
  if (!judgments.every((jid) => authoritative(s.judgments[jid]))) return "unqualified_authority";
  const authRef = (r: Ref): boolean => {
    const st = s.standing[refKey(r)];
    return st !== undefined && (st.tier === "authorized" || st.tier === "accepted") && !invalidAt(s, refKey(r));
  };
  return evidence.every(authRef) ? undefined : "unqualified_authority";
}

/** Appends a Trust Log version carrying `qualification` or `revocation`, minted with the actor's stamp (rule 5). */
function appendTrust(c: Ctx, add: { qualification?: QualificationId; revocation?: `rv:${string}` }): void {
  const id = Object.keys(c.s.artifacts.trust)[0] as TrustArtifact["id"] | undefined;
  const last = id ? c.s.artifacts.trust[id]?.at(-1) : undefined;
  if (!last) return;
  const author = c.e.actor.kind === "root" ? { kind: "root" as const } : { kind: "controller" as const };
  appendArtifact(c.d, {
    ...last, v: last.v + 1, previous: { id: last.id, v: last.v }, authoredBy: author,
    content: {
      qualifications: add.qualification ? [...last.content.qualifications, add.qualification] : last.content.qualifications,
      revocations: add.revocation ? [...last.content.revocations, add.revocation] : last.content.revocations,
    },
  }, undefined);
  supersede(c, `artifact:${last.id}@${last.v}`);
}

export function qualify(c: Ctx<EventOf<"qualify">>): R {
  const q = c.e.payload.qualification;
  const bad = supportCheck(c, q.evidence, q.judgments, q.key);
  if (bad) return bad;
  c.d.qualifications = put(c.d.qualifications, q.id, q);
  appendTrust(c, { qualification: q.id });
  return undefined;
}

export function revoke(c: Ctx<EventOf<"revoke">>): R {
  const r = c.e.payload.revocation;
  const s = c.s;
  if (revokedSet(s).has(r.qualification)) return "revoked_qualification";
  const bad = supportCheck(c, r.evidence, r.judgments, s.qualifications[r.qualification]?.key);
  if (bad) return bad;
  c.d.revocations = put(c.d.revocations, r.id, r);
  appendTrust(c, { revocation: r.id });
  if (c.on("invalidation")) {
    for (const [k, st] of entries(s.standing)) {
      const b = st.basis;
      if (st.tier !== "accepted" || st.invalid !== undefined || !b) continue;
      const uses = b.qualifications.includes(r.qualification) || Object.values(b.judgments).some((jid) => s.judgments[jid]?.qualification === r.qualification);
      if (uses) c.d.standing = put(c.d.standing, k, { ...st, invalid: { kind: "stale", cause: { kind: "revocation", revocation: r.id }, event: c.e.id } });
    }
    cascade(c);
  }
  return undefined;
}

// ---------------------------------------------------------------- halt

export function halt(c: Ctx<EventOf<"halt">>): R {
  const reason = c.e.payload.reason;
  if (reason === "fuel_exhausted") return "malformed_payload";
  if (c.on("honest-halt") && !haltPreHolds(c.s, reason, c.e.actor.kind === "root")) return "invalid_lifecycle";
  c.d.halt = reason;
  c.fx.push({ id: `fx:${c.e.id}/${c.fx.length}`, cause: c.e.id, kind: "halted", reason });
  return undefined;
}

