// Statechart view for formal/tla/statechart/resorch.cfg (finding D-FV06-1): where the review reserve's money goes.
type V = Record<string, any>;

export const title = "Review reserve funding a review-purpose orchestrator (D-FV06-1)";
export function state(v: V): string {
  const o2 = v.res.o2, c1 = v.res.c1;
  if (o2.st === "none") return "Reserve untouched";
  if (c1.st === "none") return o2.st === "open" ? "Orchestrator funded by the reserve" : "Orchestrator settled back to the reserve";
  if (c1.st === "open") return "Child carved from reserve-funded escrow";
  return o2.st === "open" ? "Child settled into the orchestrator" : "Everything settled";
}
export function group(v: V): string { return v.res.c1.st === "none" ? "ok" : "suspect"; }
export const colors = { ok: "blue", suspect: "orange" };

export function step(_action: string, _from: V, to: V): string | null {
  const ev = to.lastEv as V;
  const who = ev.agent === "o2" ? "the orchestrator" : ev.agent === "c1" ? "the child" : "the root orchestrator";
  switch (ev.kind) {
    case "requestSpawn": return ev.agent === "o2" ? "the root spawns a review-purpose orchestrator" : "the orchestrator spawns a work child";
    case "dispatch": return "the controller dispatches it";
    case "yield": return null;
    case "submitReturn": return null;
    case "fail": return null;
    case "settle": return `the controller settles ${who}`;
    default: return ev.kind;
  }
}
