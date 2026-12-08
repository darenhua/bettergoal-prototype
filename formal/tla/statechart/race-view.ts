// Statechart view for formal/tla/statechart/race.cfg: how node n:a gets accepted when two executors race on one workspace head.
type V = Record<string, any>;

const node = (v: V): string => {
  const st = v.st.a;
  if (st.inv !== "none") return "n:a invalid";
  if (st.acc) return `n:a accepted (work of ${st.batt})`;
  const judged = (v.judg as V[]).filter((j) => j.n === "a").map((j) => j.att).sort();
  return judged.length === 0 ? "n:a unjudged" : `n:a judged on ${judged.join("+")}`;
};
const exec = (v: V, x: string): string => {
  const s = v.ag[x].st as string;
  if (s === "none") return "not spawned";
  if (s === "queued") return "queued";
  if (s === "running") return "working";
  const chain = Object.values(v.ws.root ?? {}) as V[]; // a TLA+ sequence arrives as an object keyed from 1
  const head = chain.length === 0 ? "ss0" : chain[chain.length - 1]!.att;
  if (v.att[x].kind === "completed") return v.base[x] === head ? "returned, on current head" : "returned, on old head";
  return s;
};

export const title = "n:a under a rebase race (executors a1, a2)";
export const state = (v: V) => ({ "Node n:a": node(v), "Executor a1": exec(v, "a1"), "Executor a2": exec(v, "a2") });

export function step(action: string, from: V, to: V): string | null {
  // TLC names steps under a nested \E as "Next" or "Op(\"; the lastEv variable names the reducer event exactly.
  const kind = to.lastEv?.kind as string | undefined;
  const byEvent: Record<string, string> = { requestSpawn: "Spawn", dispatch: "Dispatch", submitReturn: "Return", recordJudgment: "Judge", integrate: "Integrate", settle: "Settle", yield: "Yield" };
  void from;
  switch (kind ? byEvent[kind] ?? kind : action) {
    case "Spawn": return "the orchestrator spawns an executor";
    case "Dispatch": return "the controller dispatches it";
    case "Return": return "the executor returns its candidate";
    case "Judge": return "the test runner accepts a named attempt";
    case "Integrate": return "the controller integrates";
    case "Settle": return "the controller settles its budget";
    case "Yield": return null;
    default: return action;
  }
}
