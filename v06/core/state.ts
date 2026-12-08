// Structural-sharing state copy. Entries that are never mutated after insertion (objects, batches, judgments, messages, returns,
// acceptances, head and evaluation entries (replaced, not edited), settled attempts, log entries, policy) are shared by reference; containers and mutable entries (actors, open attempts)
// are copied. This keeps reduce O(mutable state) instead of O(whole history), and leaves the previous
// state untouched (the reducer is pure). Anything that mutates a shared entry in place is a bug: add its container below instead.
import type { Dict, State } from "./types.js";

const copyLists = <T>(d: Dict<T[]>): Dict<T[]> => {
  const out: Dict<T[]> = {};
  for (const k in d) out[k] = d[k]!.slice();
  return out;
};
const copyEntries = <T extends object>(d: Dict<T>, f: (x: T) => T): Dict<T> => {
  const out: Dict<T> = {};
  for (const k in d) out[k] = f(d[k]!);
  return out;
};

export function cloneState(s: State): State {
  return {
    objects: {
      problems: copyLists(s.objects.problems), ideas: copyLists(s.objects.ideas), artifacts: copyLists(s.objects.artifacts),
      contracts: copyLists(s.objects.contracts), qualifications: copyLists(s.objects.qualifications),
      workspaces: { ...s.objects.workspaces }, judgments: { ...s.objects.judgments },
    },
    batches: { ...s.batches },
    refs: {
      selected: { ...s.refs.selected }, head: { ...s.refs.head }, essential: s.refs.essential.slice(),
      delegation: { ...s.refs.delegation }, pathOwner: { ...s.refs.pathOwner },
    },
    acceptances: { ...s.acceptances },
    evaluations: { ...s.evaluations },
    attempts: copyEntries(s.attempts, (a) => (a.status === "settled" || a.status === "cancelled" ? a : { ...a, outputs: a.outputs.slice() })), // terminal attempts never change again
    actors: copyEntries(s.actors, (a) => ({ ...a, inbox: a.inbox.slice(), budget: { ...a.budget } })),
    messages: { ...s.messages },
    returns: { ...s.returns },
    ledger: { total: { ...s.ledger.total }, accounts: { ...s.ledger.accounts }, spentBy: { ...s.ledger.spentBy }, fuel: s.ledger.fuel },
    policy: s.policy,
    clock: s.clock,
    log: s.log.slice(),
    ...(s.halted ? { halted: { ...s.halted } } : {}),
  };
}
