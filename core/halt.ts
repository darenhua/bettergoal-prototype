// The halt frontier and the halt reasons (contract §8.2 `halt`, §8.4). `verifyRows` is the `verify` row;
// `haltFrontier` adds the `integrate` row with its state preconditions. With no active actor no agent
// can send, so these two rows are all that can keep a run from stopping (A27).

import type { DagArtifact, Ref, SheetId, State, Subject, } from "../contract/index.js";
import {
  ACTIVE, ALL_ON, aggregate, artifactSubject, citesIndependentEvidence, completedWork, currentDags, dagAggregateAccepts, depHolds, entries, isValidAccepted,
  latestDag, latestDagAccepted, latestSheetRef, nodeSubject, rootDagId, sheetAt, sheetOf, subjectKey, validityEdges,
} from "./model.js";
import type { HaltReason } from "../contract/index.js";

/** `verify`: (node of a current revision, required deterministic slot) with completed work and no judgment on the slot yet. */
export function verifyRows(s: State): { id: string; node: Subject; slot: string; contract: Ref<SheetId> }[] {
  const out: { id: string; node: Subject; slot: string; contract: Ref<SheetId> }[] = [];
  for (const d of currentDags(s)) {
    for (const n of d.content.nodes) {
      const subj = nodeSubject({ id: d.id, v: d.v }, n.id);
      const k = subjectKey(subj);
      const c = latestSheetRef(s, n.results);
      if (completedWork(s, k, c).length === 0) continue;
      for (const slot of sheetAt(s, c)?.content.slots ?? []) {
        if (!slot.required || slot.kind !== "deterministic") continue;
        const judged = Object.values(s.judgments).some((j) => subjectKey(j.subject) === k && j.contract.id === c.id && j.contract.v === c.v && j.slot === slot.id);
        if (!judged) out.push({ id: `cand:verify:${k}/${slot.id}`, node: subj, slot: slot.id, contract: c });
      }
    }
  }
  return out;
}

/** The subject is not invalid or valid accepted, its aggregate is accept, and its validity edges hold with currency. */
function ready(s: State, subj: Subject, c: Ref<SheetId>): boolean {
  const st = s.standing[subjectKey(subj)];
  if (st?.invalid !== undefined || isValidAccepted(st) || aggregate(s, subj, c, ALL_ON) !== "accept") return false;
  return validityEdges(s, subj).every((d) => depHolds(s, subj, d, true));
}

export function haltFrontier(s: State): string[] {
  const out: string[] = verifyRows(s).map((r) => r.id);
  for (const [id, vs] of entries(s.artifacts.other)) {
    const subj = artifactSubject({ id, v: vs.length });
    const sheet = sheetOf(s, subj);
    if (vs.length > 0 && sheet !== undefined && ready(s, subj, latestSheetRef(s, sheet))) out.push(`cand:integrate:${subjectKey(subj)}`);
  }
  for (const d of currentDags(s)) {
    const dagSubj = artifactSubject({ id: d.id, v: d.v });
    if (ready(s, dagSubj, latestSheetRef(s, d.content.results)) && citesIndependentEvidence(s, d, dagAggregateAccepts(s, d))) out.push(`cand:integrate:${subjectKey(dagSubj)}`);
    for (const n of d.content.nodes) {
      const subj = nodeSubject({ id: d.id, v: d.v }, n.id);
      const c = latestSheetRef(s, n.results);
      if (!ready(s, subj, c)) continue;
      if (n.childDag !== undefined && !latestDagAccepted(s, n.childDag)) continue;
      if (n.target.allowedWrites.length > 0) {
        const ws = s.artifacts.workspace[d.content.workspace];
        const head = ws?.[ws.length - 1]?.content.head;
        const fresh = completedWork(s, subjectKey(subj), c).some((t) => {
          const cand = t.candidateSnapshot ? s.snapshots[t.candidateSnapshot] : undefined;
          return cand !== undefined && cand.parent === head && s.agents[t.agent]?.epoch === t.epoch && cand.writeSet.every((w) => n.target.allowedWrites.includes(w));
        });
        if (!fresh) continue;
      }
      out.push(`cand:integrate:${subjectKey(subj)}`);
    }
  }
  return out;
}

/** Whether `reason` holds in `s`, the pre-state of a halting step (§8.2 `halt`); `byRoot` decides `cancelled`. */
export function haltPreHolds(s: State, reason: HaltReason, byRoot: boolean): boolean {
  const active = Object.values(s.agents).filter((a) => ACTIVE.has(a.status));
  const quiet = (): boolean => s.pendingEffects.every((x) => x.kind === "halted") && haltFrontier(s).length === 0;
  const asked = (): boolean => Object.values(s.reviewQueue).some((q) => q.questions.some((x) => x.status === "open"));
  switch (reason) {
    case "fuel_exhausted": return false;
    case "budget_exhausted": return s.budget.reserve === 0 && active.every((a) => a.role !== "orchestrator" || (s.reservations[a.reservation]?.held ?? 0) === 0);
    case "deadline": {
      const id = rootDagId(s);
      const d: DagArtifact | undefined = id ? latestDag(s, id) : undefined;
      return d !== undefined && s.clock >= d.content.budget.deadline;
    }
    case "root_accepted": { const id = rootDagId(s); return id !== undefined && latestDagAccepted(s, id); }
    case "no_legal_action": return active.length === 0 && quiet() && !asked();
    case "blocked_on_human": return active.length === 0 && quiet() && asked();
    case "cancelled": return byRoot;
  }
}

