// The boundary parser (contract §8.1 rule 5, "payload fails its schema"). Pure predicates over
// `unknown`: they check shape, ID prefixes and integer ranges, and never read a ContentToken's text.
// Unknown members are rejected, so an event is exactly an `Event` or it is `malformed_payload`.

type P = (x: unknown) => boolean;
type Rec = Record<string, unknown>;

const isObj = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const str: P = (x) => typeof x === "string";
const nat: P = (x) => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const pos: P = (x) => typeof x === "number" && Number.isSafeInteger(x) && x >= 1;
const num: P = (x) => typeof x === "number" && Number.isFinite(x);
const bool: P = (x) => typeof x === "boolean";
const lit = (...v: readonly string[]): P => (x) => typeof x === "string" && v.includes(x);
const pre = (...p: readonly string[]): P => (x) => typeof x === "string" && p.some((q) => x.startsWith(q) && x.length > q.length);
const arr = (p: P): P => (x) => Array.isArray(x) && x.every(p);
const rec = (k: P, v: P): P => (x) => isObj(x) && Object.entries(x).every(([a, b]) => k(a) && v(b));
const or = (...ps: readonly P[]): P => (x) => ps.some((p) => p(x));
const nul = (p: P): P => (x) => x === null || p(x);
/** Exact object: every `req` key present and valid, every `opt` key valid when present, no other keys. */
const o = (req: Record<string, P>, opt: Record<string, P> = {}): P => (x) => {
  if (!isObj(x)) return false;
  for (const k of Object.keys(x)) if (x[k] !== undefined && !(k in req) && !(k in opt)) return false;
  for (const k of Object.keys(req)) if (!req[k]!(x[k])) return false;
  for (const k of Object.keys(opt)) if (x[k] !== undefined && !opt[k]!(x[k])) return false;
  return true;
};

const ID = {
  problem: pre("p:"), idea: pre("i:"), dag: pre("dag:"), sheet: pre("sheet:"), node: pre("n:"), agent: pre("ag:"),
  res: pre("rs:"), att: pre("at:"), snap: pre("ss:"), judg: pre("j:"), find: pre("f:"), qual: pre("q:"),
  rev: pre("rv:"), msg: pre("m:"), item: pre("rq:"), qn: pre("qn:"), ig: pre("ig:"), ws: pre("ws:"), cp: pre("cp:"),
  crit: pre("c:"), slot: pre("slot:"), ev: pre("ev:"), spec: pre("spec:"), trust: pre("trust:"), art: pre("art:"),
};
const tok = pre("tok:");
const vid = pre("p:", "i:", "spec:", "dag:", "ws:", "sheet:", "trust:", "art:");
const ref: P = o({ id: vid, v: pos });
const refOf = (p: P): P => o({ id: p, v: pos });
const refs = arr(ref);

const role = lit("orchestrator", "executor", "reviewer");
const diagnosis = lit("complexity", "evidence_insufficient", "falsified", "unqualified", "ambiguous_intent", "transient", "conflict");
const reasonClass = or(diagnosis, lit("authorized_alternative", "new_evidence", "root_directive"));
const outcome = lit("completed", "partial", "blocked", "failed", "cancelled");
const author = or(o({ kind: lit("seed", "root", "controller") }), o({ kind: lit("agent"), agent: ID.agent, role }));

const subject: P = or(
  o({ kind: lit("problem"), ref: refOf(ID.problem) }), o({ kind: lit("idea"), ref: refOf(ID.idea) }),
  o({ kind: lit("artifact"), ref }), o({ kind: lit("node"), dag: refOf(ID.dag), node: ID.node }),
  o({ kind: lit("judgment"), id: ID.judg }),
);
const qkey = o({ assessor: str, version: nat, scopeTag: str });
const finding = o({ id: ID.find, target: subject, class: lit("missing_evidence", "implementation_defect", "invalidated_assumption", "verification_defect", "uncertainty"), evidence: refs, diagnosis: tok });
const judgment = o(
  {
    id: ID.judg, subject, contract: refOf(ID.sheet), slot: ID.slot,
    assessor: or(o({ kind: lit("agent"), agent: ID.agent }), o({ kind: lit("external"), source: lit("test-runner", "human", "fixture"), id: str })),
    assessorKey: qkey, verdict: lit("accept", "reject", "uncertain"), evidence: refs, findings: arr(finding), reason: tok,
  },
  { qualification: ID.qual, confidence: num, attempt: ID.att },
);

const criterion = o({ id: ID.crit, statement: tok, authority: lit("root", "derived") });
const problem = o({
  id: ID.problem, v: pos, objective: tok, criteria: arr(criterion), context: refs,
  cause: or(o({ kind: lit("seed") }), o({ kind: lit("induced"), by: refOf(ID.idea), diagnosis }), o({ kind: lit("motivated"), by: subject, diagnosis })),
  authoredBy: author,
});
const idea = o({ id: ID.idea, v: pos, problem: refOf(ID.problem), subproblems: arr(ID.problem), description: tok, deps: refs, reuses: refs, authoredBy: author });

const budgetLimit = o({ compute: nat, deadline: nat });
const target = o({ output: lit("artifact", "workspace", "experiment", "review"), allowedWrites: arr(str) }, { artifact: ID.art, tests: subject });
const node = o(
  { id: ID.node, idea: refOf(ID.idea), target, prerequisites: arr(ID.node), results: ID.sheet, contract: refOf(ID.sheet), budget: budgetLimit },
  { childDag: ID.dag, outcomeGuard: o({ node: ID.node, outcome }) },
);
const slot = o({ id: ID.slot, required: bool, kind: lit("deterministic", "semantic", "human"), accepts: arr(qkey) });

const envelope = (kind: string, id: P, content: P): P => o(
  { id, v: pos, kind: lit(kind), realizes: refOf(ID.idea), represents: arr(subject), dependsOn: refs, fidelity: tok, authoredBy: author, content },
  { previous: ref },
);
const specArt = envelope("spec", ID.spec, o({ root: refOf(ID.problem), selected: rec(ID.problem, refOf(ID.idea)), unresolved: arr(ID.problem), assumptions: refs }));
const dagArt = envelope("dag", ID.dag, o({
  targetSpec: refOf(ID.spec), workspace: ID.ws, results: ID.sheet, budget: budgetLimit, nodes: arr(node),
  checkpoints: arr(o({ id: ID.cp, nodes: arr(ID.node), gates: arr(ID.node), criteria: arr(ID.crit) })),
}));
const wsArt = envelope("workspace", ID.ws, o({ location: tok, head: ID.snap }));
const resultsArt = envelope("results", ID.sheet, o({
  scope: o({ dag: ID.dag }, { node: ID.node }), criteria: arr(o({ problem: refOf(ID.problem), criterion: ID.crit })),
  slots: arr(slot), evidence: arr(o({ id: str, kind: lit("observation", "artifact", "test-log") })),
}));
const trustArt = envelope("trust", ID.trust, o({ qualifications: arr(ID.qual), revocations: arr(ID.rev) }));
const otherArt = envelope("other", ID.art, o({ ref: tok }));
const anyArtifact = or(specArt, dagArt, wsArt, resultsArt, trustArt, otherArt);

const snapshot = o({ id: ID.snap, workspace: ID.ws, parent: nul(ID.snap), writeSet: arr(str), fingerprint: str }, { attempt: ID.att });
const qualification = o({ id: ID.qual, key: qkey, evidence: refs, grantedBy: author, judgments: arr(ID.judg) });
const revocation = o({ id: ID.rev, qualification: ID.qual, evidence: refs, judgments: arr(ID.judg) });
const question = o({ id: ID.qn, target: subject, alternatives: refs, status: lit("open", "answered") });
const policy = o({
  rules: arr(o({ role, command: str, grants: lit("proposed", "authorized") })),
  maxRetries: nat, maxDepth: nat, reviewReserveMin: nat,
  assessorKeys: o({ reviewer: arr(qkey), verifier: arr(qkey), human: arr(qkey) }),
});
const assignment = o({ dag: refOf(ID.dag), node: ID.node, problem: refOf(ID.problem), idea: refOf(ID.idea), contract: refOf(ID.sheet) });
const reviews = o({ target: subject, key: qkey }, { agent: ID.agent });
const agent = o(
  {
    id: ID.agent, role, children: arr(ID.agent), assignment, reservation: ID.res, epoch: nat,
    status: lit("queued", "running", "waiting", "returned", "closed", "cancelled"), cancelRequested: bool,
  },
  { parent: ID.agent, reviews },
);
const haltReason = lit("fuel_exhausted", "budget_exhausted", "deadline", "root_accepted", "no_legal_action", "blocked_on_human", "cancelled");

const payloads: Record<string, P> = {
  seed: o({
    problem, idea, spec: specArt, dag: dagArt, workspace: wsArt, rootSnapshot: snapshot, results: arr(resultsArt), trust: trustArt,
    qualifications: arr(qualification), policy, budget: o({ initial: nat, reserve: nat }), fuel: pos, slots: nat, rootAgent: agent, rootEnvelope: nat,
  }),
  proposeProblem: o({ problem }),
  proposeIdea: o({ idea, evidence: refs, reason: reasonClass }),
  selectIdea: o({ spec: ID.spec, next: specArt }),
  decompose: o({ idea: refOf(ID.idea), diagnosis, evidence: refs, induced: arr(problem), nextIdea: idea }),
  refine: o({ target: ref, next: anyArtifact, evidence: refs, reason: reasonClass }),
  proposePlan: o({ dag: dagArt, results: arr(resultsArt), evidence: refs, reason: reasonClass }, { workspace: wsArt }),
  requestSpawn: o({
    child: ID.agent, role, assignment, reservation: ID.res, purpose: lit("work", "review"), envelope: nat, deadline: nat,
    inputRefs: refs, baseSnapshot: ID.snap,
  }, { reviews }),
  checkpoint: o({ dag: refOf(ID.dag), checkpoint: ID.cp, artifacts: arr(anyArtifact), evidence: refs }, { snapshot }),
  reportDivergence: o({ finding }),
  proposeSteering: o({
    target: ID.agent, message: ID.msg, directive: tok, evidence: refs,
  }, { changes: o({}, { contract: refOf(ID.sheet), inputs: refs }) }),
  submitReturn: o({
    reservation: ID.res, attempt: ID.att, outcome, outputRefs: refs, observations: refs, artifacts: arr(anyArtifact),
    actual: nat, judgments: arr(judgment),
  }, { candidateSnapshot: snapshot }),
  yield: o({ awaiting: lit("children", "messages") }),
  ackSteering: o({ message: ID.msg }),
  dispatch: o({ agent: ID.agent }),
  recordJudgment: o({ judgment }),
  commit: o({ subject, sheet: ID.sheet }),
  integrate: o({ integration: ID.ig, workspace: ID.ws, node: o({ dag: refOf(ID.dag), node: ID.node }), attempt: ID.att, sheet: ID.sheet }),
  falsify: o({ subject, experiment: subject, finding: o({ judgment: ID.judg, finding: ID.find }), authority: arr(ID.judg) }),
  qualify: o({ qualification }),
  revoke: o({ revocation }),
  settle: o({ reservation: ID.res }),
  cancel: o({ agent: ID.agent, reason: reasonClass }),
  fail: o({ reservation: ID.res, failure: lit("adapter_error", "malformed_output", "timeout") }),
  tick: o({ to: nat }),
  raiseQuestion: o({ review: ID.item, question }),
  submitFeedback: o({ review: ID.item, answers: arr(o({ question: ID.qn, judgment })) }),
  halt: o({ reason: haltReason }),
};

const actor: P = or(
  o({ kind: lit("agent"), agent: ID.agent, epoch: nat }), o({ kind: lit("controller", "root", "clock") }),
  o({ kind: lit("verifier"), id: str, key: qkey }),
);

/** Whether `e` is exactly an `Event` (envelope, actor shape and the kind's payload). */
export function eventParses(e: unknown): boolean {
  if (!isObj(e) || !o({ id: ID.ev, at: nat, kind: str, actor, payload: (x) => isObj(x) })(e)) return false;
  const p = payloads[e["kind"] as string];
  return p !== undefined && Object.prototype.hasOwnProperty.call(payloads, e["kind"] as string) && p(e["payload"]);
}

/** Whether `x` parses as one record shape; used by the seed's own-consistency checks and tests. */
export const SCHEMA = { problem, idea, judgment, snapshot, qualification, revocation, question, agent, anyArtifact } as const;
