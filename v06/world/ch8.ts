// Chapter 8: verification spec 4.6 step 7 (U18 upward integration without duplicate responsibilities, U28 local pass, whole-DAG fail).
import type { Body, DagNode, Need } from "../core/types.js";
import { rulesOfLast } from "./ch7.js";
import { Director, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { dispatchTo, promoteOps, reviseArtifact, stageReviewPublish } from "./revise.js";
import { rref } from "./seed.js";

export function ch8(dir: Director): void {
  dir.chapter("ch8", "Upward integration: module work returns, the root integrates, a local pass fails the whole slice", ["U18", "U28"]);
  const controlsBefore = ["S0", "D0", "R0", "T0", "O0"].map((a) => `${a}:${dir.s.objects.artifacts[a]![0]!.owner}`).join();
  const ideasBefore = Object.keys(dir.s.objects.ideas).length;
  dir.yieldSlot("N0", "N0 yields while IA finishes its own slice");
  dispatchTo(dir, "N:A", "Scheduler wakes N:A to continue the auth module");

  // IA integrates the session store (a new attempt on the replanned node), then builds login; the slice DA#s1 needs its own contract accepted on the completing candidate
  const sessInt = realize(dir, "N:A", { name: "sessInt2", assignment: "DA#session", node: "DA#session", target: "OA", contract: rref("C:session"), inputs: ["SA#session", "SS#iface"], writes: ["/app/auth/session-adapter.ts", "/app/auth/verify.ts"], label: "integrate the session store behind verify()", budget: { units: 12, steps: 6 } },
    { body: { kind: "output", exports: ["SA#iface"] }, content: "session-adapter.ts wraps IS's createSession/touch/revoke; verify.ts returns Principal | null.\n", needs: [dir.need("SS#iface"), dir.need("OS")], usage: { units: 8, steps: 4 } },
    { summary: "N:A realizes DA#session again on the replanned node: a new attempt, a new evaluation, nothing reused from the late result" });
  review(dir, "N:A", { evaluation: "ev.sessInt2.1", batch: sessInt, section: "DA#session", results: { "known-answer": { text: "10 of 10 session answers still pass through the adapter" }, review: { text: "adapter keeps revoke final" } } });
  publish(dir, "N:A", sessInt, "N:A publishes OA rev: DA#session is done. M7 reaches IA's parent (the output changed); the slice DA#s1 still needs login");

  const login = realize(dir, "N:A", { name: "login1", assignment: "DA#login", node: "DA#login", target: "OA", contract: rref("C:login"), inputs: ["SA#iface", "SS#iface"], writes: ["/app/auth/login.ts"], label: "implement login() with lockout", budget: { units: 12, steps: 6 } },
    { body: { kind: "output", exports: ["SA#iface"] }, content: "login.ts: scrypt verify, createSession on success, 15 minute lockout after 5 failures.\n", needs: dir.carryNeeds("OA", [dir.need("SA#iface"), dir.need("SS#iface"), dir.need("OS")]), usage: { units: 8, steps: 4 } });
  review(dir, "N:A", { evaluation: "ev.login1.node", batch: login, section: "DA#login", results: { "known-answer": { text: "good password, bad password, lockout all pass" }, review: { text: "lockout window is correct" } } });
  publish(dir, "N:A", login, "Near-neighbor: publish with the node contract accepted only; this candidate completes slice DA#s1 and the slice contract has no evidence", rej("K5-slice-contract-required"));
  review(dir, "N:A", { evaluation: "ev.login1.slice", batch: login, contract: rref("C:slice-auth"), section: "DA#s1", results: { e2e: { text: "login, verify, revoke, verify-again all pass" }, review: { text: "the module boundary holds" } },
    summary: "N:A evaluates the same candidate under the slice contract C:slice-auth (section DA#s1)" });
  publish(dir, "N:A", login, "N:A publishes OA again: DA#login is done and slice DA#s1 is accepted. IA verified its own integration independently");
  dir.req("N:A", { kind: "return", assignment: "D0#auth", route: "work", target: "D0#auth", outcome: "verified", evidence: [{ id: login, rev: 1 }], summary: "Auth module accepted at slice DA#s1: login with lockout over the session module, SA#iface unchanged." },
    "N:A returns the work to D0#auth (M2 to N0): pending integration and review, never an accepted parent");

  // the root integrates: only the reviewed result, only under /app outside the child's path
  dispatchTo(dir, "N0", "N0 wakes on M2 and M7");
  dir.req("N0", { kind: "realize", name: "glueBad", assignment: "D0#auth", node: "D0#auth", target: "O0", contract: rref("C:auth"), inputs: [], writes: ["/app/auth/glue.ts"], budget: { units: 4, steps: 2, deadline: dir.s.actors["N0"]!.budget.deadline }, label: "integrate by editing the child" },
    "Near-neighbor: the root integrates D0#auth by writing inside /app/auth, which IA owns (an accepted child return is not write authority)", rej("K6-writes-owned"));
  const glue = realize(dir, "N0", { name: "glue", assignment: "D0#auth", node: "D0#auth", target: "O0", contract: rref("C:auth"), inputs: ["SA#iface", "OA"], writes: ["/app/src/auth-guard.ts"], label: "wire the CLI to the accepted auth interface", budget: { units: 10, steps: 5 } },
    { body: { kind: "output", exports: [] }, content: "src/auth-guard.ts: requireSession() calls verify(token) from /app/auth and exits 2 on null.\n", needs: dir.carryNeeds("O0", [dir.need("SA#iface"), dir.need("OA")]), usage: { units: 6, steps: 3 } },
    { summary: "N0 realizes the integration step for D0#auth: the reservation authorizes only this reviewed patch" });
  review(dir, "N0", { evaluation: "ev.glue.1", batch: glue, section: "D0#auth", results: { "known-answer": { text: "guard rejects a missing, expired and revoked token" }, review: { text: "uses only the accepted interface" } } });
  publish(dir, "N0", glue, "N0 publishes O0: D0#auth is done. The root accepted its own slice step after its own integration check");

  // D0#integrate depends on S0#assumption, which chapter 6 corrected: re-pin the need through a plan revision first
  const d0 = dir.headArtifact("D0");
  const d0Body = d0.body as Extract<Body, { kind: "dag" }>;
  const fresh: Need = dir.need("S0#assumption");
  const repinned: Body = { ...d0Body, nodes: d0Body.nodes.map((n): DagNode => (n.id === "D0#integrate" ? { ...n, needs: n.needs.map((x) => (x.anchor === "S0#assumption" ? fresh : x)) } : n)) };
  stageReviewPublish(dir, "N0", { id: "B:d0repin", ops: promoteOps(reviseArtifact(dir, "D0", repinned, "D0#integrate re-pinned to the corrected assumption")), expects: [dir.pin("D0#integrate", "accepted")], evaluation: "ev.d0repin.1",
    stage: "N0 stages D0 re-pinning D0#integrate's need on S0#assumption to the corrected digest (the plan must acknowledge the falsification before the node can run)",
    publish: "N0 publishes the re-pinned D0: D0#integrate is ready again (M4)" });

  const integ1 = realize(dir, "N0", { name: "integ1", assignment: "D0#integrate", node: "D0#integrate", target: "O0", contract: rref("C:integrate"), inputs: ["S0#cli", "SA#iface", "S0#assumption"], writes: ["/app/src/cli.ts", "/app/test/cli.test.ts"], label: "wire the commands to the guard and the JSON store", budget: { units: 12, steps: 6 } },
    { body: { kind: "output", exports: [] }, content: "cli.ts: add/list/done over ~/.rt/tasks.json behind requireSession(); done <id> addresses a task by its printed id. logout deletes the local token file.\n",
      needs: dir.carryNeeds("O0", [dir.need("S0#cli"), dir.need("S0#assumption"), dir.need("SA#iface")]), usage: { units: 8, steps: 4 } });
  review(dir, "N0", { evaluation: "ev.integ1.node", batch: integ1, section: "D0#integrate", results: { e2e: { text: "node e2e: commands work with a valid session" }, review: { text: "error paths are covered" } } });
  review(dir, "N0", { evaluation: "ev.integ1.slice", batch: integ1, contract: rref("C:h1"), section: "D0#h1", summary: "N0 evaluates the same candidate under the slice contract C:h1 (login to logout flow)",
    results: { e2e: { verdict: "reject", text: "logout leaves the token valid: the old token is still accepted after logout",
      findings: [{ target: dir.pin("S0#cli"), evidence: [], claim: "observation", text: "S0#cli does not say that logout must invalidate the token server side; the CLI only deletes the local file." }] }, review: { text: "wiring is correct, the gap is the revocation call" } } });
  publish(dir, "N0", integ1, "Near-neighbor: every node check passed, but the slice contract rejects: no accepted product slice from node passes alone (U28)", rej("K5-slice-contract-required"));
  review(dir, "N0", { evaluation: "ev.integ1.agg", batch: integ1, contract: rref("C:root"), section: "D0#agg", summary: "N0 evaluates the same candidate under the aggregate contract C:root (section D0#agg)",
    results: { acceptance: { verdict: "reject", text: "c3 fails: logout does not invalidate the token" }, review: { verdict: "reject", text: "aggregate criteria c3 unmet" } } });
  dir.rt({ kind: "tick" }, "Tick: the aggregate rejects, so there is no completion; the run stays open (N0 is still running)");
  if (dir.s.halted) throw new Error("ch8: the run must not halt after a rejected aggregate");

  // fix: a new attempt on the same node (the old one stays as evidence), then the slice contract accepts and the root slice is published
  const integ2 = realize(dir, "N0", { name: "integ2", assignment: "D0#integrate", node: "D0#integrate", target: "O0", contract: rref("C:integrate"), inputs: ["S0#cli", "SA#iface", "S0#assumption"], writes: ["/app/src/cli.ts", "/app/test/cli.test.ts"], label: "fix logout: revoke the token through verify()'s session store", budget: { units: 12, steps: 6 } },
    { body: { kind: "output", exports: [] }, content: "cli.ts: logout calls revoke(token) on the session store before deleting the local file; +e2e: logout-then-reuse is rejected.\n",
      needs: dir.carryNeeds("O0", [dir.need("S0#cli"), dir.need("S0#assumption"), dir.need("SA#iface")]), usage: { units: 8, steps: 4 } },
    { summary: "N0 realizes D0#integrate again (a new attempt, new evaluations): the first candidate stays as rejected evidence" });
  review(dir, "N0", { evaluation: "ev.integ2.node", batch: integ2, section: "D0#integrate", results: { e2e: { text: "node e2e passes" }, review: { text: "logout now revokes" } } });
  review(dir, "N0", { evaluation: "ev.integ2.slice", batch: integ2, contract: rref("C:h1"), section: "D0#h1", results: { e2e: { text: "login, add, complete a recurring task, logout, old token rejected" }, review: { text: "slice flow is complete" } } });
  const oBefore = dir.s.refs.head["O0"]!.accepted!;
  publish(dir, "N0", integ2, "N0 publishes the root slice: D0#integrate is done and slice D0#h1 is accepted. O0 advances once; control identities and history stay");
  if (dir.s.refs.head["O0"]!.accepted! <= oBefore) throw new Error("ch8: O0 should have advanced");
  if (["S0", "D0", "R0", "T0", "O0"].map((a) => `${a}:${dir.s.objects.artifacts[a]![0]!.owner}`).join() !== controlsBefore || Object.keys(dir.s.objects.ideas).length !== ideasBefore) throw new Error("ch8: identities changed");
  review(dir, "N0", { evaluation: "ev.integ2.agg", batch: integ2, contract: rref("C:root"), section: "D0#agg", summary: "N0 also evaluates the candidate under the aggregate contract C:root",
    results: { acceptance: { text: "c1-c4 acceptance suite passes" }, review: { text: "aggregate criteria met" } } });
  dir.rt({ kind: "tick" }, "Tick: still open. The aggregate section reads accepted, yet the run is not complete (the root output was published under C:integrate, not C:root)");
  if (dir.s.halted) throw new Error("ch8: the run must not complete from a section status");
  dir.finding("FND-021", "Two derivations of 'the root is accepted' disagree: the aggregate Results Sheet section reads accepted (latest evaluation under C:root accepts the candidate), while halt complete requires the O0 acceptance record to carry C:root. A candidate can be accepted at the aggregate and still not complete the run until a batch is published under the root contract. Completion and the section should derive from one rule (L8).", "Finding frame: aggregate section accepted but run not complete");
  void rulesOfLast;
}
