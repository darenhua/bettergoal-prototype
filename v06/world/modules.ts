// Builds the typed batch that retains a local rolling module: Problem, Idea with its four controls, workspace, path ownership,
// selection, delegation and the parent's binding. Content is data; the kernel only checks it (no module-specific branch).
import { elementDigest, nodeDigest } from "../core/derive.js";
import type { Artifact, Contract, DagNode, ID, Idea, Need, Op, Ref, SpecElement } from "../core/types.js";
import { rref } from "./seed.js";

export type ModuleSpec = {
  name: string; parentIdea: ID; parentAnchor: ID; parentNode?: ID; relation: "part" | "support"; path: string; repo: string; objective: string;
  spec: SpecElement[]; nodes: Omit<DagNode, "needs">[]; nodeNeeds?: Record<ID, Need[]>; slices: { id: ID; nodes: ID[]; contract: Ref }[]; aggregate: Ref;
  exports: ID[]; returnTo: { target: ID; route: "design" | "work"; contract: Ref }; contracts: Contract[]; accept: ("spec" | "dag")[]; hypothesis: string; contentKind?: string;
  needsOfModule?: Need[];
};

export const specNeed = (e: SpecElement): Need => ({ anchor: e.id, digest: elementDigest(e), level: "accepted" });

export function moduleOps(m: ModuleSpec): Op[] {
  const n = m.name;
  const ids = { problem: `P${n}`, idea: `I${n}`, ws: `W${n}`, spec: `S${n}`, dag: `D${n}`, results: `R${n}`, trust: `T${n}`, out: `O${n}` };
  const art = (id: ID, body: Artifact["body"], file: string, kind: string, content: string): Artifact => ({
    kind: "artifact", id, rev: 1, owner: ids.idea, producer: { id: ids.idea, rev: 1 }, contentKind: kind, represents: [], design: m.parentAnchor,
    materialization: { workspace: ids.ws, path: file ? `${m.path}/${file}` : m.path, snapshot: `snap:${ids.ws}:0` }, body, content, needs: [],
  });
  const nodes: DagNode[] = m.nodes.map((x) => ({ ...x, needs: m.nodeNeeds?.[x.id] ?? [] }));
  const arts: Artifact[] = [
    art(ids.spec, { kind: "spec", elements: m.spec }, "docs/spec.md", "spec", `# ${n} Spec\n${m.spec.map((e) => `- ${e.id}: ${e.text}`).join("\n")}\n`),
    art(ids.dag, { kind: "dag", nodes, slices: m.slices, aggregate: { id: `${ids.dag}#agg`, contract: m.aggregate } }, "docs/plan.md", "dag", `# ${n} plan\n${nodes.map((x) => `- ${x.id}: ${x.objective}`).join("\n")}\n`),
    art(ids.results, { kind: "results", presentation: "" }, "docs/results.md", "results", `# ${n} results\n`),
    art(ids.trust, { kind: "trust", qualifications: [] }, "docs/trust.md", "trust", `# ${n} trust\nInherits the root seeded policy.\n`),
    art(ids.out, { kind: "output", exports: m.exports }, "", m.contentKind ?? "code", ""),
  ];
  const idea: Idea = {
    kind: "idea", id: ids.idea, rev: 1, problem: ids.problem, lifetime: "rolling", hypothesis: m.hypothesis, output: ids.out, workspace: ids.ws, needs: m.needsOfModule ?? [],
    controls: { spec: ids.spec, dag: ids.dag, results: ids.results, trust: ids.trust }, returnTo: m.returnTo,
  };
  const accepted = new Set(m.accept);
  return [
    { op: "putObject", object: { kind: "workspace", id: ids.ws, repo: m.repo, path: m.path } },
    { op: "putObject", object: { kind: "problem", id: ids.problem, rev: 1, objective: m.objective, criteria: [], parent: { idea: m.parentIdea, anchor: m.parentAnchor, relation: m.relation } } },
    { op: "putObject", object: idea },
    ...m.contracts.map((c): Op => ({ op: "putObject", object: c })),
    ...arts.map((a): Op => ({ op: "putObject", object: a })),
    ...arts.map((a): Op => ({ op: "setHead", artifact: a.id, level: "trial", rev: 1 })),
    ...arts.filter((a) => (a.body.kind === "spec" && accepted.has("spec")) || (a.body.kind === "dag" && accepted.has("dag"))).map((a): Op => ({ op: "setHead", artifact: a.id, level: "accepted", rev: 1 })),
    { op: "setPathOwner", path: m.path, idea: ids.idea },
    { op: "select", problem: ids.problem, idea: ids.idea },
    ...(m.parentNode ? [{ op: "delegate", node: m.parentNode, idea: ids.idea } as Op] : []),
  ];
}
void [nodeDigest, rref];
