// View types shared by project() and the replay schema (pure data, no behaviour).
import type { ID, Need } from "./types.js";

export type SectionStatus = "planned" | "collecting" | "ready" | "stale" | "blocked" | "awaiting_human" | "accepted";
export type SectionView = { target: ID; status: SectionStatus; contract: string; detail?: string };
export type RevisionView = {
  rev: number; snapshot: string; producer: string; head: ("trial" | "accepted")[]; stale: boolean;
  iterates?: number; // the revision this one iterates on (previous revision of the same artifact)
  batch?: string; // candidate batch that carries it
  outcome: "accepted" | "rejected" | "superseded" | "pending" | "evidence";
  judgments: { id: ID; slot: ID; verdict: string; counted: boolean }[]; // judgments that accepted, rejected or withheld it
  staleReasons?: string[];
};
export type MaterializationView = {
  id: ID; role: string; owner: ID; workspace: ID; path: string; revisions: RevisionView[]; sections?: SectionView[];
};
export type GraphNodeView = {
  id: ID; type: "problem" | "idea" | "artifact" | "judgment" | "node" | "slice"; label: string;
  essential?: boolean; lifetime?: "trial" | "rolling"; status?: string; owner?: ID;
  role?: string; // artifacts: the control or output role
  parent?: ID; // tree parent hint: problem -> parent Idea, Idea -> its Problem, artifact/plan node/slice -> owning Idea, judgment -> judged artifact
};
export type EdgeKindView = "selects" | "part" | "support" | "realizes" | "judges" | "returns" | "needs" | "governs" | "delegates";
export type GraphView = { nodes: GraphNodeView[]; edges: { from: ID; to: ID; kind: EdgeKindView }[] };
export type ActorView = {
  id: ID; role: "neon" | "claude" | "codex"; parent?: ID; life: string; slot: boolean; assignment: string; target: ID;
  budget: { free: number; reserved: number; spent: number }; inbox: number;
};
export type LedgerView = {
  grant: number; free: number; reserved: number; spent: number; fuel: number; workers: { used: number; max: number };
  steps: { grant: number; free: number; reserved: number; spent: number };
};
export type DagNodeDoc = {
  id: ID; element: ID; objective: string; after: ID[]; needs: Need[]; contract: string; target: ID; writes: string[];
  status: string; delegatesTo?: ID; childDag?: ID; // nested DAG: the delegated Idea's DAG artifact id
};
export type DagDoc = {
  id: ID; rev: number; owner: ID; head: ("trial" | "accepted")[]; nodes: DagNodeDoc[];
  slices: { id: ID; nodes: ID[]; contract: string }[]; aggregate: { id: ID; contract: string };
};
/** Spec anchor document (like DagDoc): every element of every Spec revision with its text and digest. */
export type SpecDoc = {
  id: ID; rev: number; owner: ID; head: ("trial" | "accepted")[];
  elements: { id: ID; text: string; digest: string; criteria: ID[] }[];
};
/** One revision of a qualification: what it authorizes, whether it is the current (latest) revision, and which judgments relied on it. */
export type TrustView = {
  id: ID; rev: number; capability: string; assessorVersion: string; scope: ID; active: boolean; current: boolean;
  evidence: ID[]; createdBy: ID; reliedOn: ID[];
};
/** Problem-level branches: the Ideas that compete for one Problem (selected, or alternative sibling branches). */
export type ProblemBranch = { problem: ID; ideas: { idea: ID; status: "selected" | "alternative"; lifetime: "trial" | "rolling" }[] };
export type Views = {
  materializations: MaterializationView[]; graph: GraphView; actors: ActorView[]; ledger: LedgerView; dags: DagDoc[];
  essential: ID[]; // essential Problems (the essential projection)
  specs: SpecDoc[]; trust: TrustView[]; problems: ProblemBranch[];
};
