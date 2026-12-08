// The unit-fixture table behind tests/core-transitions.test.ts, core-protected.test.ts and the coverage
// matrix (scripts/core-matrix.ts). One `Case` is a pre-state, one event and the reason it must give
// ("accepted" or a rejection reason). Pre-states are built by folding real events through the reducer
// (the S01 witness prefix plus extensions), so each case starts from a state the reducer itself reached.

import type { Actor, Event, EventKind, Judgment, RejectionReason, State } from "../contract/index.js";
import { KEY } from "./fixtures/world.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { run, type TraceEntry } from "./core-harness.js";
import { initialState } from "../core/step.js";

export type Reason = RejectionReason | "accepted" | "duplicate";
export type Case = {
  readonly name: string;
  readonly kind: EventKind;
  readonly reason: Reason;
  /** Sub-spec §5 family the event belongs to. */
  readonly family: string;
  /** Parent rows this case evidences: `7.1#n`, `7.2#n` (1-based, spec order) or `5.1:<command>`. */
  readonly rows?: readonly string[];
  readonly pre: () => State;
  readonly event: (s: State) => Event;
  readonly after?: (t: TraceEntry) => void;
};

// ---------------------------------------------------------------- event builders

let seq = 0;
export const nextId = (): `ev:${string}` => `ev:u${++seq}`;
export const A = (agent: `ag:${string}`, epoch = 0): Actor => ({ kind: "agent", agent, epoch });
export const CTL: Actor = { kind: "controller" };
export const ROOT: Actor = { kind: "root" };
export const CLOCK: Actor = { kind: "clock" };
export const VER: Actor = { kind: "verifier", id: "vitest", key: KEY.vitest };
export const ev = (s: State, kind: EventKind, actor: Actor, payload: object, over: Partial<Event> = {}): Event =>
  ({ id: nextId(), at: s.clock, kind, actor, payload, ...over }) as Event;

export const stampOf = (agent: `ag:${string}`, role: "orchestrator" | "executor" | "reviewer" = "orchestrator") => ({ kind: "agent", agent, role }) as const;

// ---------------------------------------------------------------- states

const cache = new Map<string, State>();
const memo = (k: string, f: () => State): (() => State) => () => { let v = cache.get(k); if (!v) { v = f(); cache.set(k, v); } return v; };

/** The S01 witness folded through the first `n` events (1 = just seeded). */
export const prefix = (n: number): State => { const k = `p${n}`; let v = cache.get(k); if (!v) { v = run(s01Witness.slice(0, n)).final; cache.set(k, v); } return v; };
/** Folds events that must all be accepted: a scenario builder, never a case under test. */
export const andThen = (s: State, ...events: Event[]): State => {
  const { final, trace } = run(events, { from: s });
  const bad = trace.find((t) => t.result.rejection);
  if (bad) throw new Error(`scenario event ${bad.event.id} (${bad.event.kind}) was rejected ${bad.result.rejection!.reason}`);
  return final;
};
export const unseeded = (): State => initialState();
export const seeded = memo("seeded", () => prefix(1));

// Judgments the extension scenarios use.
export const judgment = (over: Partial<Judgment> & Pick<Judgment, "id" | "subject" | "contract" | "slot">): Judgment => ({
  assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human",
  verdict: "accept", evidence: [], findings: [], reason: "tok:r", ...over,
});
export const node = (dag: number, id: `n:${string}`, dagId: `dag:${string}` = "dag:root") => ({ kind: "node", dag: { id: dagId, v: dag }, node: id }) as const;
export const hjudge = (s: State, subject: Judgment["subject"], sheet: `sheet:${string}`, slot: `slot:${string}`, id: `j:${string}`, over: Partial<Judgment> = {}): Event =>
  ev(s, "recordJudgment", ROOT, { judgment: judgment({ id, subject, contract: { id: sheet, v: 1 }, slot, ...over }) });

/** n:research@2 judged by the human and committed: the first acceptance of a run. */
export const researchAccepted = memo("researchAccepted", () => {
  const s = prefix(13);
  const subj = node(2, "n:research");
  const s1 = andThen(s, hjudge(s, subj, "sheet:research", "slot:human", "j:res-h"));
  return andThen(s1, ev(s1, "commit", CTL, { subject: subj, sheet: "sheet:research" }));
});

/** art:research-notes@1 (the research executor's output, which the DAG revision depends on) judged by the human and committed. */
export const notesAccepted = memo("notesAccepted", () => {
  const s = researchAccepted();
  const subj = { kind: "artifact", ref: { id: "art:research-notes", v: 1 } } as const;
  const s1 = andThen(s, hjudge(s, subj, "sheet:research", "slot:human", "j:notes-h"));
  return andThen(s1, ev(s1, "commit", CTL, { subject: subj, sheet: "sheet:research" }));
});

/** The S01 prefix after the spike's test-runner judgment and the settled spike (ev 13), with the human's preference on n:spike. */
export const spikeReady = memo("spikeReady", () => {
  const s = notesAccepted();
  return andThen(s, hjudge(s, node(2, "n:spike"), "sheet:spike", "slot:pref", "j:spike-pref", { attempt: "at:spike" }));
});

/** n:spike integrated: the workspace head moved to ss:spike-1. */
export const spikeIntegrated = memo("spikeIntegrated", () => {
  const s = spikeReady();
  return andThen(s, ev(s, "integrate", CTL, { integration: "ig:spike", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:spike", sheet: "sheet:spike" }));
});

/** Root DAG aggregate judged with independent evidence (ws:root@2, minted by the integration) and committed: root accepted. */
export const rootAccepted = memo("rootAccepted", () => {
  const s = spikeIntegrated();
  const dag = { kind: "artifact", ref: { id: "dag:root", v: 2 } } as const;
  const s1 = andThen(s, hjudge(s, dag, "sheet:root", "slot:human", "j:dag-h", { evidence: [{ id: "ws:root", v: 2 }] }));
  return andThen(s1, ev(s1, "commit", CTL, { subject: dag, sheet: "sheet:root" }));
});

export const rows = (...r: string[]): readonly string[] => r;
