// Chapter 5: verification spec 4.6 step 4 (U34 active parent check-in). One Claude attempt in IS emits a checkpoint,
// a Codex review of that exact checkpoint finds a divergence, the parent steers, a new evaluation reviews the final candidate.
// A waiting parent releases its slot; another ready branch proceeds; the worker pool is bounded.
import type { ID } from "../core/types.js";
import { Director, rej } from "./director.js";
import { publish, review, snap } from "./flows.js";
import { rref } from "./seed.js";

const dl = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;

export function ch5(dir: Director): void {
  dir.chapter("ch5", "Child work with a checkpoint: Codex review, steer, new evaluation, bounded workers", ["U34"]);
  dir.dispatch("N:A", "Scheduler wakes N:A (IA's Neon) to run D0#auth's session step");
  dir.req("N:A", { kind: "decompose", name: "S", lifetime: "rolling", reuse: "IS", parentIdea: "IA", governing: "SA#session", target: "DA#session", relation: "part", objective: "Session module", criteria: [], contentKind: "code",
    returnTo: { target: "DA#session", route: "work", contract: rref("C:session") }, budget: { units: 100, steps: 56, deadline: dl(dir, "N:A") - 5_000 }, label: "run the session module for DA#session" },
    "N:A starts a run of the retained module IS for DA#session (its work return will go to DA#session, not to the root Results Sheet)");
  dir.req("N0", { kind: "send", to: "N:S", assignment: "DA#session", text: "Skip the file store, use the keychain." },
    "Near-neighbor: N0, the grandparent, tries to steer N:S directly (steering reaches only a direct live child)", rej("K3-steer-direct-child"));
  dir.yieldSlot("N0", "N0 yields: it is only a supervisor now and keeps no slot");
  dir.yieldSlot("N:A", "N:A yields: a waiting parent releases its slot and stays addressable");
  dir.dispatch("N:S");
  dir.req("N:S", { kind: "realize", name: "storeW", assignment: "DS#store", node: "DS#store", target: "OS", contract: rref("C:session"), inputs: dir.d.resolveAnchor("SS#iface", "trial") ? [dir.pin("SS#iface")] : [], writes: ["/app/auth/session/store.ts", "/app/auth/session/store.test.ts"],
    budget: { units: 14, steps: 6, deadline: dl(dir, "N:S") }, label: "implement the session store" }, "N:S realizes DS#store: one Claude attempt against the session contract");
  dir.dispatch("C:storeW");
  dir.rt({ kind: "checkpoint", attempt: "A:storeW", body: { kind: "output", exports: [] }, content: "WIP store.ts: createSession, touch, revoke. touch() extends expiry on every call (9 tests, 6 pass).\n", snapshot: snap("WS"), note: "draft passes 6 of 9 tests; touch() path for revoked tokens untested" },
    "C:storeW emits a checkpoint (an authenticated runtime event, not a tool); M6 reaches its supervisor N:S");
  review(dir, "N:S", { evaluation: "ev.storeW.cp", batch: "B:storeW.cp1", slots: ["review"], results: { review: { verdict: "reject", text: "touch() renews a revoked token",
    findings: [{ target: dir.pin("SS#iface"), evidence: [], claim: "observation", text: "touch() renews the expiry of a revoked token; SS#iface says revoke is final." }] } },
    summary: "N:S asks an independent Codex to review that exact checkpoint (slot review only)" });
  publish(dir, "N:S", "B:storeW.cp1", "Near-neighbor: publish the checkpoint candidate (a checkpoint is evidence only, and its review is not a final approval)", rej("K6-origin-publishable"));
  dir.req("N:S", { kind: "send", to: "C:storeW", assignment: "DS#store", text: "touch() must return null for a revoked token; add a regression test for revoke-then-touch." },
    "N:S steers its direct child C:storeW within the existing assignment (M9); new scope would need a revise");

  // another ready branch proceeds while IS works; the worker pool is bounded (3), so a fourth live call must wait
  dir.dispatch("N0", "Scheduler gives N0 the third slot while N:S and C:storeW run");
  dir.req("N0", { kind: "realize", name: "researchW", assignment: "D0#research", node: "D0#research", target: "O0", contract: rref("C:research"), inputs: [], writes: ["/app/docs/research"], budget: { units: 8, steps: 4, deadline: dl(dir, "N0") }, label: "write the research summary" },
    "N0 realizes the independent node D0#research while its grandchild's work is in flight");
  dir.dispatch("C:researchW", "Scheduler tries to start C:researchW as a fourth live call", rej("K7-worker-cap"));
  dir.yieldSlot("N0", "N0 yields, freeing a slot");
  dir.dispatch("C:researchW", "C:researchW starts now that a slot is free");
  dir.rt({ kind: "effectResult", realize: { attempt: "A:researchW", body: { kind: "output", exports: [] }, content: "research summary: token file 0600 with expiry stamp; provider refresh behavior untested (S0#assumption).\n", snapshot: snap("W0"), usage: { units: 5, steps: 3 }, needs: [dir.need("S0#risk")] } },
    "C:researchW returns a candidate for D0#research (unreviewed for now)");
  dir.rt({ kind: "effectResult", realize: { attempt: "A:storeW", body: { kind: "output", exports: [] }, content: "store.ts: createSession, touch (null after revoke or 30 min idle), revoke; +regression test revoke-then-touch (10 tests pass).\n", snapshot: snap("WS"), usage: { units: 9, steps: 4 }, needs: [dir.need("SS#iface")] } },
    "C:storeW returns the final candidate after the steer");
  review(dir, "N:S", { evaluation: "ev.storeW.cp", batch: "B:storeW", expect: rej("K5-evaluation-exact"), summary: "Near-neighbor: reuse the checkpoint's evaluation id for the final candidate (an evaluation groups one exact subject)" });
  review(dir, "N:S", { evaluation: "ev.storeW.2", batch: "B:storeW", section: "DS#store", results: { "known-answer": { text: "10 of 10 pass" }, review: { text: "revoke is now final" } },
    summary: "N:S requests a new evaluation of the final candidate: both required slots" });
  publish(dir, "N:S", "B:storeW", "N:S publishes OS rev 2 (accepted): DS#store is done. M7 reaches IA, the parent integration target");
  dir.req("N:S", { kind: "return", assignment: "DA#session", route: "work", target: "DA#session", outcome: "verified", evidence: [{ id: "B:storeW", rev: 1 }], summary: "Session store accepted: idle expiry 30 minutes, revoke is final, 10 known answers." },
    "N:S returns the work to DA#session (M2 to N:A: pending integration, not an accepted parent)");
}
