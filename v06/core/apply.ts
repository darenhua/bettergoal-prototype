// The six ref/object operations (P2). Applied to a private copy; callers validate the post-state before committing.
import type { Level, Op, Problem, Idea, Artifact, Contract, Qualification, Workspace, PutObject, State } from "./types.js";
import { canon } from "./util.js";

function putOne(s: State, o: PutObject): string | undefined {
  const same = (list: { rev: number }[] | undefined, obj: { rev: number }): string | undefined => {
    const have = list?.[obj.rev - 1];
    if (have) return canon(have) === canon(obj) ? "same" : `revision ${obj.rev} already exists with different content`;
    return obj.rev === (list?.length ?? 0) + 1 ? undefined : `revision ${obj.rev} is not the next revision (${(list?.length ?? 0) + 1})`;
  };
  const push = <T extends { rev: number; id: string }>(d: Record<string, T[]>, obj: T): string | undefined => {
    const r = same(d[obj.id], obj);
    if (r === "same") return undefined;
    if (r) return `${obj.id}: ${r}`;
    (d[obj.id] ??= []).push(obj);
    return undefined;
  };
  switch (o.kind) {
    case "problem": return push<Problem>(s.objects.problems, o);
    case "idea": return push<Idea>(s.objects.ideas, o);
    case "artifact": return push<Artifact>(s.objects.artifacts, o);
    case "contract": return push<Contract>(s.objects.contracts, o);
    case "qualification": return push<Qualification>(s.objects.qualifications, o);
    case "workspace": {
      const have = s.objects.workspaces[o.id] as Workspace | undefined;
      if (have) return canon(have) === canon(o) ? undefined : `workspace ${o.id} already exists with different content`;
      s.objects.workspaces[o.id] = o;
      return undefined;
    }
  }
}

/** Mutates s. mode 'trial' applies only putObject and trial-level setHead (seed authority); 'full' applies everything. */
export function applyOps(s: State, ops: Op[], mode: "trial" | "full"): string | undefined {
  for (const op of ops) {
    switch (op.op) {
      case "putObject": {
        const e = putOne(s, op.object);
        if (e) return e;
        break;
      }
      case "setHead": {
        if (mode === "trial" && op.level !== "trial") break;
        if (!s.objects.artifacts[op.artifact]?.[op.rev - 1]) return `setHead: ${op.artifact}@${op.rev} does not exist`;
        const h = { ...(s.refs.head[op.artifact] ?? {}) }; // replaced, never mutated: state.ts shares head entries
        if (op.level === "trial") h.trial = op.rev;
        else {
          h.accepted = op.rev;
          if (h.trial === undefined || h.trial < op.rev) h.trial = op.rev;
        }
        s.refs.head[op.artifact] = h;
        break;
      }
      case "select":
        if (mode === "full") s.refs.selected[op.problem] = op.idea;
        break;
      case "setEssential":
        if (mode === "full") {
          const set = new Set(s.refs.essential);
          if (op.value) set.add(op.problem); else set.delete(op.problem);
          s.refs.essential = [...set].sort();
        }
        break;
      case "delegate":
        if (mode === "full") { if (op.idea === null) delete s.refs.delegation[op.node]; else s.refs.delegation[op.node] = op.idea; }
        break;
      case "setPathOwner":
        if (mode === "full") { if (op.idea === null) delete s.refs.pathOwner[op.path]; else s.refs.pathOwner[op.path] = op.idea; }
        break;
    }
  }
  return undefined;
}

export const isAcceptedLevel = (op: Op): boolean => op.op !== "putObject" && !(op.op === "setHead" && op.level === "trial");
export const levelOf = (ops: Op[]): Level => (ops.some(isAcceptedLevel) ? "accepted" : "trial");
