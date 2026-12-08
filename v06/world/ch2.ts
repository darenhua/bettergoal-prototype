// Chapter 2: cheap research fan-out and returns (U03 research fans out cheaply, U05 fidelity without a new permanent module).
import type { Body, ID, Ref } from "../core/types.js";
import { Director, OK, rej } from "./director.js";
import { realize, review } from "./flows.js";
import { rref } from "./seed.js";

const report = (): Body => ({ kind: "output", exports: [] });
const dl = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;

/** Decompose a trial child under a parent, run its seed step and review, and return the design to its governing anchor. */
export function trialChild(dir: Director, p: {
  parent: ID; parentIdea: ID; name: string; governing: ID; objective: string; criteria: string[]; contentKind: string; label: string; units: number; steps?: number; contract?: Ref;
  work: { content: string; summary: string; verdicts?: Parameters<typeof review>[2]["results"] }; returnSummary: string; findingsFor?: ID;
}): void {
  const child = `N:${p.name}`, idea = `I${p.name}`;
  dir.req(p.parent, {
    kind: "decompose", name: p.name, lifetime: "trial", parentIdea: p.parentIdea, governing: p.governing, target: p.governing, relation: "support", objective: p.objective,
    criteria: p.criteria.map((t, i) => ({ id: `${p.name}.c${i + 1}`, text: t })), contentKind: p.contentKind,
    returnTo: { target: p.governing, route: "design", contract: p.contract ?? rref("C:trial") }, budget: { units: p.units, steps: p.steps ?? 16, deadline: dl(dir, p.parent) - 5_000 }, path: `/scratch/${p.name}`, label: p.label,
  }, `${p.parent} decomposes a trial child ${p.name} under ${p.governing} (support): ${p.label}`);
  void child; void idea;
}

export function runTrial(dir: Director, p: { name: string; governing: ID; content: string; summary: string; returnSummary: string; results?: Parameters<typeof review>[2]["results"]; parent: ID }): void {
  const child = `N:${p.name}`, idea = `I${p.name}`;
  dir.dispatch(child);
  const b = realize(dir, child, { name: `${p.name}w`, assignment: `seed:${idea}`, target: `O${p.name}`, contract: rref("C:trial"), writes: [`/scratch/${p.name}/report.md`], label: p.summary, budget: { units: 8, steps: 4 } },
    { body: report(), content: p.content, usage: { units: 5, steps: 3 } }, { summary: `${child} realizes its seed step: ${p.summary}` });
  review(dir, child, { evaluation: `ev.${p.name}.1`, batch: b, ...(p.results ? { results: p.results } : {}) });
  dir.req(child, { kind: "return", assignment: `design:${p.name}`, route: "design", target: p.governing, outcome: "verified", evidence: [{ id: b, rev: 1 }], summary: p.returnSummary },
    `${child} returns the design evidence to ${p.governing} (M1 wakes the owner); the Spec itself is not changed`);
}

export function ch2(dir: Director): void {
  dir.chapter("ch2", "Cheap research fan-out and returns", ["U03", "U05"]);
  const dlN0 = dir.s.actors["N0"]!.budget.deadline;
  // U03: S0#risk is ambiguous. Two cheap trial questions under support edges.
  trialChild(dir, {
    parent: "N0", parentIdea: "I0", name: "Q1", governing: "S0#risk", label: "keychain vs 0600 file for the session token", units: 30, contentKind: "research-report",
    objective: "Compare the OS keychain with a 0600 file under ~/.rt for storing the session token: portability, headless CI, failure modes.",
    criteria: ["names at least two failure modes per option", "ends with one recommendation and what would change it"], work: { content: "", summary: "" }, returnSummary: "",
  });
  dir.req("N0", {
    kind: "decompose", name: "Q2bad", lifetime: "trial", parentIdea: "I0", governing: "S0#risk", target: "S0#risk", relation: "support", objective: "survey", criteria: [{ id: "x", text: "x" }], contentKind: "research-report",
    returnTo: { target: "R0", route: "design", contract: rref("C:trial") }, budget: { units: 10, steps: 6, deadline: dlN0 - 5_000 }, path: "/scratch/Q2bad", label: "bad return",
  }, "Near-neighbor: a design child whose return is bound to the Results Sheet R0 instead of the governing Spec element", rej("K3-return-binding"));
  trialChild(dir, {
    parent: "N0", parentIdea: "I0", name: "Q2", governing: "S0#risk", label: "how comparable CLIs keep and expire sessions", units: 36, steps: 26, contentKind: "research-plan",
    objective: "Survey how gh, aws-vault and 1password-cli keep sessions alive and expire them, as a small research plan with its own sub-question.",
    criteria: ["covers three tools", "states the expiry rule of each"], work: { content: "", summary: "" }, returnSummary: "",
  });
  dir.yieldSlot("N0", "N0 yields its slot: it waits for the two research children and stays addressable");

  // Q1: direct Claude research, then a design return to S0#risk.
  runTrial(dir, { parent: "N0", name: "Q1", governing: "S0#risk", summary: "write the keychain-vs-file comparison",
    content: "## Session storage options\nKeychain: libsecret needs a running secret-service, so headless CI fails; macOS prompts on first read. File: 0600 under ~/.rt works everywhere but any same-user process can read it.\nRecommendation: 0600 file with a 30 minute expiry stamp; keychain later behind a flag. Would change if CI never runs headless.\n",
    returnSummary: "File store at 0600 with an expiry stamp; keychain deferred. Two failure modes each." });

  // Q2: its own trial sub-question. A trial scope cannot admit a rolling child; the nested trial returns to Q2's inline anchor.
  dir.dispatch("N:Q2");
  dir.req("N:Q2", {
    kind: "decompose", name: "Q2bRolling", lifetime: "rolling", parentIdea: "IQ2", governing: "IQ2#q", target: "IQ2#q", relation: "support", objective: "keep it forever", criteria: [{ id: "x", text: "x" }], contentKind: "research-plan",
    returnTo: { target: "IQ2#q", route: "design", contract: rref("C:trial") }, budget: { units: 6, steps: 4, deadline: dir.s.actors["N:Q2"]!.budget.deadline - 1000 }, path: "/scratch/Q2bRolling", label: "rolling from a trial",
  }, "Near-neighbor: a trial scope tries to create a rolling child (a trial cannot authorize a new rolling boundary)", rej("K6-rolling-admission"));
  trialChild(dir, {
    parent: "N:Q2", parentIdea: "IQ2", name: "Q2a", governing: "IQ2#q", label: "read the gh and aws-vault session docs", units: 12, steps: 8, contentKind: "research-note",
    objective: "Read the gh and aws-vault documentation and extract the session expiry rules.", criteria: ["quotes the expiry rule of each tool"], work: { content: "", summary: "" }, returnSummary: "",
  });
  dir.yieldSlot("N:Q2", "N:Q2 yields while its nested trial Q2a works");
  runTrial(dir, { parent: "N:Q2", name: "Q2a", governing: "IQ2#q", summary: "extract expiry rules from gh and aws-vault docs",
    content: "gh: tokens never expire locally, revocation is server side. aws-vault: STS session expires after the configured duration (default 1h) and is re-fetched on demand.\n",
    returnSummary: "gh keeps tokens until revoked; aws-vault re-fetches STS sessions at expiry." });
  dir.dispatch("N:Q2", "N:Q2 wakes on the M1 message from Q2a and takes a slot");
  dir.req("N:Q2", { kind: "return", assignment: "design:Q2a", route: "design", target: "S0#risk", outcome: "unresolved", evidence: [], summary: "wrong binding" },
    "Near-neighbor: Q2 tries to close with Q2a's assignment, which is not its own", rej("K3-return-assignment"));
  const q2b = realize(dir, "N:Q2", { name: "Q2w", assignment: "seed:IQ2", target: "OQ2", contract: rref("C:trial"), writes: ["/scratch/Q2/survey.md"], label: "write the three-tool survey from Q2a's note", budget: { units: 8, steps: 4 } },
    { body: report(), content: "## Survey\nThree tools: gh (no local expiry), aws-vault (1h STS), 1password-cli (30 min idle). Common rule: short idle expiry, explicit revoke.\n", usage: { units: 5, steps: 3 } });
  review(dir, "N:Q2", { evaluation: "ev.Q2.1", batch: q2b });
  dir.req("N:Q2", { kind: "return", assignment: "design:Q2", route: "design", target: "S0#risk", outcome: "verified", evidence: [{ id: q2b, rev: 1 }], summary: "Common rule across tools: short idle expiry plus explicit revoke; 30 minutes is in range." },
    "N:Q2 returns the survey to S0#risk (M1); its nested trial Q2a stays as evidence");

  // U05: increase fidelity without a new permanent module. A throwaway prototype answers a vague design question.
  dir.dispatch("N0", "N0 wakes on the M1 messages and takes a slot");
  trialChild(dir, {
    parent: "N0", parentIdea: "I0", name: "Q3", governing: "S0#cli", label: "throwaway CLI prototype to test `rt done <id>`", units: 26, contentKind: "prototype",
    objective: "Build a throwaway prototype of the command surface and observe whether `rt done <id>` is unambiguous when two recurring tasks share a title.",
    criteria: ["prototype runs against a seeded task list", "records the observed ambiguity"], work: { content: "", summary: "" }, returnSummary: "",
  });
  dir.yieldSlot("N0");
  runTrial(dir, { parent: "N0", name: "Q3", governing: "S0#cli", summary: "prototype the command surface",
    content: "prototype: rt done 3 -> ok; rt done standup -> ambiguous (two tasks titled 'standup'). Observation: ids must be shown by `list` and titles are not keys.\n",
    results: { faithful: { findings: [{ target: dir.pin("S0#cli"), evidence: [], claim: "observation", text: "S0#cli does not say how a task is addressed; titles collide, so `done` needs the id that `list` prints." }], text: "accepts the prototype; notes an underspecified command" } },
    returnSummary: "Prototype shows title collisions; propose that `done` takes the printed id. Proposal only, the Spec is unchanged." });
  dir.dispatch("N0");
  dir.rt({ kind: "tick" }, "Tick: N0 holds the only live slot, so the run stays open; essential projection is still one Problem, S0 unchanged");
}
void OK; void ({} as Ref);
