// v0.6 functional core: the single type source (design.md section 1b P1-P10, section 2).
// State is JSON-only (plain objects and arrays) so it clones, canonicalizes and bundles without Node or browser APIs.

export type ID = string;
export type Dict<T> = Record<string, T>;
export type Ref = { id: ID; rev: number };
export type Pin = { ref: Ref; anchor: ID; digest: string };
export type Level = "trial" | "accepted";
export type Need = { anchor: ID; digest: string; level: Level };
export type Criterion = { id: ID; text: string };
export type Budget = { units: number; steps: number; deadline: number };
export type Amount = { units: number; steps: number };
export type ActorId = ID;
export type MsgId = string;

// ---------------------------------------------------------------- objects (immutable revisions)

export type Problem = {
  kind: "problem"; id: ID; rev: number; objective: string; criteria: Criterion[];
  parent?: { idea: ID; anchor: ID; relation: "part" | "support" };
};

export type SpecElement = { id: ID; text: string; criteria: ID[] };
export type SeedControls = { spec: SpecElement[]; contract: Ref; step: { id: ID; objective: string } };
export type ReturnBinding = { target: ID; route: "design" | "work"; contract: Ref };
type IdeaCommon = {
  kind: "idea"; id: ID; rev: number; problem: ID; hypothesis: string; output: ID; workspace: ID;
  needs: Need[]; returnTo?: ReturnBinding;
};
export type Idea = IdeaCommon &
  ({ lifetime: "trial"; inline: SeedControls } | { lifetime: "rolling"; controls: { spec: ID; dag: ID; results: ID; trust: ID } });

export type DagNode = {
  id: ID; element: ID; objective: string; after: ID[]; needs: Need[]; contract: Ref; target: ID; writes: string[];
};
export type Slice = { id: ID; nodes: ID[]; contract: Ref };
export type Body =
  | { kind: "spec"; elements: SpecElement[] }
  | { kind: "dag"; nodes: DagNode[]; slices: Slice[]; aggregate: { id: ID; contract: Ref } }
  | { kind: "results"; presentation: string }
  | { kind: "trust"; qualifications: Ref[] }
  | { kind: "output"; exports: ID[] };
export type Role = Body["kind"];

export type Artifact = {
  kind: "artifact"; id: ID; rev: number; owner: ID; producer: Ref; contentKind: string; represents: ID[]; design: ID;
  materialization: { workspace: ID; path: string; snapshot: string }; body: Body; content: string; needs: Need[];
};

export type Check = { id: ID; method: string; recipe: Ref; authority: Ref };
export type Contract = { kind: "contract"; id: ID; rev: number; criteria: ID[]; checks: Check[] };
export type Qualification = {
  kind: "qualification"; id: ID; rev: number; capability: string; assessorVersion: string; scope: ID;
  evidence: Ref[]; active: boolean; createdBy: ID;
};
export type Workspace = { kind: "workspace"; id: ID; repo: string; path: string };

export type Finding = {
  target: Pin; evidence: Ref[]; text: string; claim: "observation" | "contradiction" | "trust_failure";
};
export type Counted = { ok: boolean; reasons: string[] };
export type Judgment = {
  kind: "judgment"; id: ID; evaluation: ID; subject: Pin; contract: Pin; slot: ID; assessor: ID;
  qualification: Ref; evidence: Ref[]; verdict: "accept" | "reject" | "uncertain"; findings: Finding[];
  confidence?: number; attempt: ID;
  counted: Counted; // L13: authority checked once, at recording time
  at: string; // event id that recorded it
};

export type PutObject = Problem | Idea | Artifact | Contract | Qualification | Workspace;
export type Op =
  | { op: "putObject"; object: PutObject }
  | { op: "setHead"; artifact: ID; level: Level; rev: number }
  | { op: "select"; problem: ID; idea: ID }
  | { op: "setEssential"; problem: ID; value: boolean }
  | { op: "delegate"; node: ID; idea: ID | null }
  | { op: "setPathOwner"; path: string; idea: ID | null };
export type BatchOrigin = "stage" | "realize" | "checkpoint" | "late";
export type Batch = {
  kind: "batch"; id: ID; author: ActorId; scope: ID; origin: BatchOrigin; attempt?: ID;
  expects: Pin[]; ops: Op[]; contract: Ref; evidence: Ref[]; digest: string;
  node?: { id: ID; digest: string }; // the plan node this batch realizes, pinned at assignment time
  producer?: ActorId; // actor that produced the content (for independence, P8)
};

// ---------------------------------------------------------------- operational records

export type Life = "queued" | "running" | "waiting" | "closed";
export type Role3 = "neon" | "claude" | "codex";
export type Actor = {
  id: ActorId; role: Role3; parent?: ActorId; idea: ID; assignment: ID; label: string; budget: Budget;
  life: Life; inbox: MsgId[]; version?: string;
  assignmentDigest?: string; // digest of the assigned plan node when the assignment was made (K4 return binding)
  returnTo?: ReturnBinding; // the binding of this run (a retained module can be run again for another assignment)
  target: ID; // graph node the actor works on (an Idea or a plan node)
};
export type AttemptStatus = "reserved" | "running" | "cancelling" | "settled" | "cancelled";
export type Attempt = {
  id: ID; kind: "realize" | "review"; actor: ID; requester: ActorId; assignment: ID; contract: Pin; inputs: Pin[];
  baseSnapshot: string; reservation: ID; outputs: Ref[]; status: AttemptStatus; target?: ID;
  node?: { id: ID; digest: string }; writes: string[]; evaluation?: ID; slot?: ID; envelope: Amount; deadline: number;
  funded: "free" | "reserve"; scope: ID; human?: boolean;
};
export type Evaluation = { id: ID; subject: Pin; contract: Pin; slots: ID[]; requester: ActorId; section?: ID; order: number };
export type Acceptance = {
  batch: ID; subject: Pin; contract: Pin; evaluation: ID; judgments: ID[]; at: string; artifacts: Ref[];
  node?: { id: ID; digest: string };
};
export type ReturnRecord = {
  id: ID; actor: ActorId; assignment: ID; route: "design" | "work"; target: ID; outcome: "verified" | "unresolved";
  evidence: Ref[]; summary: string; at: string;
};
export type Message = { id: MsgId; rule: string; to: ActorId; from: string; source: string; subject: string; text: string };

export type Ledger = {
  total: Amount; accounts: Dict<Amount>; spentBy: Dict<Amount>; fuel: number;
};

export type Policy = {
  rootIdea: ID; rootContract: Ref; workers: { max: number }; maxPendingEffects: number; reviewReserve: Amount;
  authority: { rolling: ID[]; essential: ID[]; trust: ID[]; consequential: ID[] };
  assessors: Dict<{ kind: "runner" | "codex" | "human"; id: string }>;
  recipes: Dict<{ id: ID; rev: number; text: string }>;
  trialContracts: Ref[]; // seeded contracts that may govern trial work
};

export type HaltReason = "complete" | "blocked" | "awaiting_human" | "budget_exhausted";
export type LogEntry = { i: number; event: Event; verdict: Verdict; facts: string[] };
export type Verdict = { ok: true; note?: string } | { ok: false; reason: string; guards: string[] };

export type Refs = {
  selected: Dict<ID>; head: Dict<{ trial?: number; accepted?: number }>; essential: ID[];
  delegation: Dict<ID>; pathOwner: Dict<ID>;
};
export type State = {
  objects: {
    problems: Dict<Problem[]>; ideas: Dict<Idea[]>; artifacts: Dict<Artifact[]>; contracts: Dict<Contract[]>;
    qualifications: Dict<Qualification[]>; workspaces: Dict<Workspace>; judgments: Dict<Judgment>;
  };
  batches: Dict<Batch>;
  refs: Refs;
  acceptances: Dict<Acceptance>;
  evaluations: Dict<Evaluation>;
  attempts: Dict<Attempt>;
  actors: Dict<Actor>;
  messages: Dict<Message>;
  returns: Dict<ReturnRecord>;
  ledger: Ledger;
  policy: Policy;
  clock: number;
  log: LogEntry[];
  halted?: { reason: HaltReason; at: string };
};

// ---------------------------------------------------------------- requests (the five actions plus send)

export type DecomposeReq = {
  kind: "decompose"; name: string; lifetime: "trial" | "rolling"; parentIdea: ID; governing: ID; target: ID;
  relation: "part" | "support"; objective: string; criteria: Criterion[]; contentKind: string;
  returnTo: ReturnBinding; budget: Budget; path?: string; reuse?: ID; label: string;
};
export type RealizeReq = {
  kind: "realize"; name: string; assignment: ID; target: ID; node?: ID; contract: Ref; inputs: Pin[]; writes: string[];
  budget: Budget; label: string;
};
export type ReviewReq = {
  kind: "review"; evaluation: ID; subject: Pin; contract: Pin; slots: ID[]; section?: ID; budget: Budget;
};
export type ReviseReq =
  | { kind: "revise"; mode: "stage"; batch: Omit<Batch, "kind" | "digest" | "author" | "scope" | "origin" | "attempt" | "producer"> }
  | { kind: "revise"; mode: "publish"; batch: ID };
export type ReturnReq = {
  kind: "return"; assignment: ID; route: "design" | "work"; target: ID; outcome: "verified" | "unresolved";
  evidence: Ref[]; summary: string;
};
export type SendReq = { kind: "send"; to: ActorId; assignment: ID; text: string };
export type Request = DecomposeReq | RealizeReq | ReviewReq | ReviseReq | ReturnReq | SendReq;
export type RequestKind = Request["kind"];

// ---------------------------------------------------------------- runtime events

export type SeedPayload = {
  problem: Problem; idea: Idea; workspace: Workspace; artifacts: Artifact[]; contracts: Contract[];
  qualifications: Qualification[]; policy: Policy; rootActor: { id: ActorId; label: string };
  budget: Budget; path: string;
};
export type Usage = { units: number; steps: number };
export type RealizeResult = {
  attempt: ID; body: Body; content: string; snapshot: string; usage: Usage; contentKind?: string;
  needs?: Need[]; represents?: ID[]; design?: ID; path?: string; contracts?: Contract[];
};
export type ReviewResult = {
  attempt: ID; assessor: ID; qualification: Ref; verdict: Judgment["verdict"]; findings: Finding[];
  evidence: Ref[]; confidence?: number; usage: Usage;
};
export type Runtime =
  | { kind: "seed"; seed: SeedPayload }
  | { kind: "dispatch"; actor: ActorId }
  | { kind: "yield"; actor: ActorId }
  | { kind: "checkpoint"; attempt: ID; body: Body; content: string; snapshot: string; note: string }
  | { kind: "effectResult"; realize: RealizeResult }
  | { kind: "effectResult"; review: ReviewResult }
  | { kind: "timeout"; attempt: ID }
  | { kind: "cancelAck"; attempt: ID; usage: Usage }
  | { kind: "deliver"; message: MsgId }
  | { kind: "humanDecision"; review: ReviewResult }
  | { kind: "tick" }
  | { kind: "finding"; id: string; text: string };
export type RuntimeKind = Runtime["kind"];

export type Event =
  | { id: string; t: number; type: "request"; actor: ActorId; request: Request }
  | { id: string; t: number; type: "runtime"; rt: Runtime };

export type GuardId = string;
export type Group = "K1" | "K2" | "K3" | "K4" | "K5" | "K6" | "K7" | "K8";
export type Decision = { ok: true; applied: GuardId[] } | { ok: false; failed: { id: GuardId; group: Group; reason: string }[]; applied: GuardId[] };
export type ActionTemplate = { kind: RequestKind; target: ID; anchor?: ID; enabled: boolean; guards: GuardId[]; request: Request };

export type Effect =
  | { kind: "dispatchAttempt"; attempt: ID }
  | { kind: "cancelAttempt"; attempt: ID }
  | { kind: "askHuman"; attempt: ID };
