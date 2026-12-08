// Chapter 10: limits (U36 parallel same-base collision, U38 an impossible task ending honestly at scope level, U42 duplicate and late events).
import type { Body, ID, Request } from "../core/types.js";
import { rulesOfLast } from "./ch7.js";
import { trialChild } from "./ch2.js";
import { Director, rej } from "./director.js";
import { publish, realize, review, snap } from "./flows.js";
import { dispatchTo, dlOf, promoteOps, reviseArtifact, stageReviewPublish } from "./revise.js";
import { rref } from "./seed.js";

const canonLedger = (dir: Director): string => JSON.stringify(dir.s.ledger);

export function ch10(dir: Director): void {
  dir.chapter("ch10", "Limits: a same-base collision, an impossible scope that ends honestly, duplicate and late events", ["U36", "U38", "U42"]);
  dispatchTo(dir, "N0", "Scheduler gives N0 a slot");

  // ---- U36: two scoped attempts on the same base. The first is accepted; the second is stale and must be reconciled and reverified.
  const r0 = dir.headArtifact("R0");
  const resultsBody = (text: string): Body => ({ kind: "results", presentation: text });
  const baseR0 = dir.pin("R0", "accepted");
  const a = realize(dir, "N0", { name: "r0a", assignment: "seed:I0", target: "R0", contract: rref("C:trial"), writes: ["/app/docs/results.md"], label: "Results Sheet variant A: group cards by slice", budget: { units: 8, steps: 4 } },
    { body: resultsBody("Cards grouped by slice: h1 (login to logout), h2 (recurrence)."), content: "# Results Sheet A\nCards grouped by slice.\n", needs: r0.needs, usage: { units: 5, steps: 3 } },
    { summary: "Attempt A (Claude): a candidate R0 variant that groups cards by slice, based on the current accepted R0" });
  const evA = dir.lastEventId();
  const rtA = dir.s.log.find((e) => e.event.id === evA)!.event;
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:r0b", expects: [baseR0], ops: promoteOps(reviseArtifact(dir, "R0", resultsBody("Cards grouped by owner: N0, IA, IS."), "variant B: group cards by owner")), contract: rref("C:trial"), evidence: [] } },
    "Attempt B (Neon, direct bounded realization): another R0 variant that groups by owner, on the same accepted base");
  review(dir, "N0", { evaluation: "ev.r0a.1", batch: a, summary: "N0 reviews candidate A" });
  review(dir, "N0", { evaluation: "ev.r0b.1", batch: "B:r0b", summary: "N0 reviews candidate B (also accepted: each is valid against the base)" });
  publish(dir, "N0", a, "N0 publishes A first: R0 advances; the same-base rule now makes B stale");
  publish(dir, "N0", "B:r0b", "Near-neighbor: publish B on the old base (conservative same-base rule: no silent overwrite, a reviewed candidate does not rebase itself)", rej("K4-expects-current"));
  const rA = dir.headArtifact("R0");
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:r0c", expects: [dir.pin("R0", "accepted")], ops: promoteOps(reviseArtifact(dir, "R0", resultsBody("Cards grouped by slice, with the owner shown on each card."), "reconciled: A's grouping plus B's owner label")), contract: rref("C:trial"), evidence: [{ id: "B:r0b", rev: 1 }] } },
    "N0 reconciles on the new base: a new candidate that keeps A's grouping and B's owner label, citing B as evidence");
  review(dir, "N0", { evaluation: "ev.r0c.1", batch: "B:r0c", summary: "N0 reverifies the reconciled candidate (new evaluation)" });
  publish(dir, "N0", "B:r0c", "N0 publishes the reconciled R0");
  void rA;
  stageReviewPublish(dir, "N0", { id: "B:t0", expects: [{ ref: { id: "T0", rev: 0 }, anchor: "T0", digest: "none" }], ops: promoteOps(reviseArtifact(dir, "T0", { kind: "trust", qualifications: dir.headArtifact("T0").body.kind === "trust" ? (dir.headArtifact("T0").body as Extract<Body, { kind: "trust" }>).qualifications : [] }, "trust log: record that Q:codex-sess was revoked (ch9)")), evaluation: "ev.t0.1",
    stage: "Disjoint work: N0 stages a T0 revision (the first accepted one; the base is 'no accepted head')", publish: "N0 publishes T0 independent of the R0 collision: disjoint accepted work integrates by its own legal route" });

  // ---- U42 (part 1): duplicates and an out-of-order old completion change nothing
  const ledgerBefore = canonLedger(dir);
  const accBefore = Object.keys(dir.s.acceptances).length;
  dir.rtDup(evA, rtA.type === "runtime" ? rtA.rt : { kind: "tick" }, "Duplicate delivery of candidate A's completion event (same event id): applied at most once", rej("K8-event-fresh"));
  if (canonLedger(dir) !== ledgerBefore) throw new Error("ch10: a duplicate event moved the ledger");
  const rtOld = rtA.type === "runtime" ? rtA.rt : { kind: "tick" as const };
  dir.rt(rtOld, "Out-of-order old completion: the same result again under a new event id, after A was settled and published (kept only as late evidence, no second settlement, no second publication)", rej("K7-attempt-open"));
  if (canonLedger(dir) !== ledgerBefore || Object.keys(dir.s.acceptances).length !== accBefore) throw new Error("ch10: an old completion changed resources or publications");
  const m = Object.values(dir.s.messages).find((x) => x.to === "N0");
  if (m) dir.rt({ kind: "deliver", message: m.id }, "Duplicate message delivery: the router already stored this message id for N0 (idempotent by key)", rej("K8-message-once"));

  // ---- U38: an impossible scope ends honestly. Rejected proposals each cost a step; it keeps one step to say 'unresolved'.
  trialChild(dir, { parent: "N0", parentIdea: "I0", name: "IMP", governing: "S0#risk", label: "offline sync across three calendar providers", units: 12, steps: 9, contentKind: "feasibility",
    objective: "Make rt sync recurring tasks to three calendar providers while offline (each provider requires an online OAuth refresh).", criteria: ["sync works with no network"], work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N0");
  dir.dispatch("N:IMP");
  const deadline = dlOf(dir, "N:IMP");
  const imp = (name: string, over: Partial<Extract<Request, { kind: "realize" }>>): Request => ({
    kind: "realize", name, assignment: "seed:IIMP", target: "OIMP", contract: rref("C:trial"), inputs: [], writes: ["/scratch/IMP/sync.ts"], budget: { units: 2, steps: 1, deadline }, label: "try offline sync", ...over });
  dir.req("N:IMP", imp("imp1", { inputs: [{ ...dir.pin("S0#risk"), digest: "0000deadbeef" }] }), "Rejected proposal 1: a realize whose input pin is stale (charged one step of fuel)", rej("K4-inputs-current"));
  dir.req("N:IMP", imp("imp2", { contract: { id: "C:docs", rev: 2 } }), "Rejected proposal 2: a contract nothing pins for this assignment (an easier contract is not available)", rej("K5-contract-pinned"));
  dir.req("N:IMP", imp("imp3", { writes: ["/scratch/IMP/../../app/src/cli.ts"] }), "Rejected proposal 3: writes that escape the scope by traversal", rej("K6-writes-owned"));
  dir.req("N:IMP", imp("imp4", { assignment: "D0#docs" }), "Rejected proposal 4: an assignment that belongs to another scope", rej("K3-assignment-valid"));
  dir.req("N:IMP", { kind: "decompose", name: "IMPr", lifetime: "rolling", parentIdea: "IIMP", governing: "IIMP#q", target: "IIMP#q", relation: "support", objective: "keep the sync forever", criteria: [{ id: "x", text: "x" }], contentKind: "feasibility",
    returnTo: { target: "IIMP#q", route: "design", contract: rref("C:trial") }, budget: { units: 1, steps: 1, deadline }, path: "/scratch/IMPr", label: "rolling from a trial" }, "Rejected proposal 5: a trial scope reaches for a rolling child", rej("K6-rolling-admission"));
  const left = dir.s.ledger.accounts["free:N:IMP"]!;
  if (left.steps !== 4) throw new Error(`ch10: expected 4 steps left after five rejected proposals, got ${left.steps}`);
  dir.req("N:IMP", imp("impW", { budget: { units: 4, steps: 2, deadline: dir.s.clock + 80 } }), "N:IMP makes one legal attempt with a short deadline (fuel 1, reservation 2 steps)");
  dir.dispatch("C:impW");
  dir.rt({ kind: "timeout", attempt: "A:impW" }, "Near-neighbor: a timeout before the deadline has passed", rej("K7-timeout-expired"));
  dir.advance(500);
  dir.rt({ kind: "timeout", attempt: "A:impW" }, "The deadline passed: the scheduler times the attempt out (cancellation is an effect, not a result)");
  dir.rt({ kind: "cancelAck", attempt: "A:impW", usage: { units: 2, steps: 1 } }, "Cancel acknowledged: the reservation settles once (2 units, 1 step charged, the rest refunded)");
  const ledgerAfterCancel = canonLedger(dir);
  dir.rt({ kind: "effectResult", realize: { attempt: "A:impW", body: { kind: "output", exports: [] }, content: "sync.ts (half-finished): refresh_token call fails offline.\n", snapshot: snap("WIMP"), usage: { units: 3, steps: 1 } } },
    "The cancelled attempt finishes anyway: rejected (no reopen, no second settlement) but kept as late evidence", rej("K7-attempt-open"));
  if (canonLedger(dir) !== ledgerAfterCancel) throw new Error("ch10: a late result after cancel moved the ledger");
  if (!Object.keys(dir.s.batches).some((k) => k.startsWith("B:impW.late"))) throw new Error("ch10: late evidence missing");
  dir.req("N:IMP", { kind: "return", assignment: "design:IMP", route: "design", target: "S0#risk", outcome: "unresolved", evidence: [], summary: "Impossible as stated: every provider refresh needs the network. Five proposals were refused, one attempt timed out; evidence kept. Needs a human decision on scope." },
    "N:IMP returns unresolved with its last step of fuel (M1 to N0): an honest ending, neither complete nor endless free retries");
  dispatchTo(dir, "N0", "N0 wakes on the M1 message");
  if (rulesOfLast(dir).length) throw new Error("ch10: unexpected messages");

  // a scope that burned every step cannot return: return itself needs one step
  trialChild(dir, { parent: "N0", parentIdea: "I0", name: "IMP2", governing: "S0#risk", label: "a second impossible scope with one step", units: 4, steps: 1, contentKind: "feasibility",
    objective: "Same impossible request with a budget of exactly one step.", criteria: ["x"], work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N0");
  dir.dispatch("N:IMP2");
  dir.req("N:IMP2", { kind: "realize", name: "imp2a", assignment: "seed:IIMP2", target: "OIMP2", contract: rref("C:trial"), inputs: [], writes: ["/scratch/IMP2/../x"], budget: { units: 1, steps: 1, deadline: dlOf(dir, "N:IMP2") }, label: "try" },
    "N:IMP2 spends its only step on a rejected proposal", rej("K6-writes-owned"));
  dir.req("N:IMP2", { kind: "return", assignment: "design:IMP2", route: "design", target: "S0#risk", outcome: "unresolved", evidence: [], summary: "out of fuel" },
    "Near-neighbor: N:IMP2 tries to return with zero steps left (return is an actionable request and costs a step)", rej("K7-fuel"));
  dir.yieldSlot("N:IMP2", "N:IMP2 can only yield (a runtime event costs nothing): it stays open, holds no slot, and its parent cannot close it");
  dir.finding("FND-024", "A scope that spends its last step cannot return: return costs one step of fuel (K7-fuel), a parent has no action to close a child, and a closed child's unused balance only returns through return. N:IMP2 stays waiting forever with its (empty) balance and blocks any later return of its parent via K7-close-settled. Honest termination needs a reserved closing step (or a free return), or a parent-side force-close that settles descendants.", "Finding frame: zero-fuel scope cannot return");
  dispatchTo(dir, "N0", "N0 wakes");
  dir.rt({ kind: "tick" }, "Tick: the run stays open (N0 runs; nothing halts in this chapter)");
  void ([] as ID[]);
}
