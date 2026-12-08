import { Director } from "./director.js";
import { resetSnaps } from "./flows.js";
import { ch1 } from "./ch1.js";
import { ch2 } from "./ch2.js";
import { ch3 } from "./ch3.js";
import { ch4 } from "./ch4.js";
import { ch5 } from "./ch5.js";
import { ch6 } from "./ch6.js";
import { ch7 } from "./ch7.js";
import { ch8 } from "./ch8.js";
import { ch9 } from "./ch9.js";
import { ch10 } from "./ch10.js";
import type { MockAgent, WorldInput } from "./types.js";

const PRODUCT = { name: "better-goal", command: "/better-goal", tagline: "Give the system a goal, and watch it work." };

export const AGENTS: MockAgent[] = [
  { id: "N0", role: "neon", persona: "Root orchestrator: prefers direct work, decomposes only where a risk or module boundary appears." },
  { id: "claude", role: "claude", persona: "Realizing leaf: returns candidates and checkpoints, never publishes." },
  { id: "codex", role: "codex", persona: "Independent reviewer: can reject, abstain or find a weak test." },
  { id: "runner", role: "runner", persona: "Deterministic test runner (vitest, provider spike)." },
];

/** The main scenario ends honestly: nothing runnable, root outcome contract unaccepted. Completion would need the aggregate contract accepted (FND-001). */
function finalHalt(dir: Director): void {
  dir.finding("FND-001", "Completion is as honest as the declared needs: the run stops blocked because the root outcome contract is unaccepted, but halt complete would be reachable if an undeclared coupling were wrong (L10 limit).", "Finding frame: the completion rule limit (FND-001), shown at an honest stop");
  for (const a of Object.values(dir.s.actors)) if (a.role === "neon" && a.life === "running") dir.yieldSlot(a.id, `${a.id} yields: nothing is runnable`);
  dir.rt({ kind: "tick" }, "Tick: no runnable work and the root outcome contract is not accepted: the run stops honestly, never complete");
}

export function buildWorld(): WorldInput {
  resetSnaps();
  const dir = new Director();
  ch1(dir);
  ch2(dir);
  ch3(dir);
  ch4(dir);
  ch5(dir);
  ch6(dir);
  ch7(dir);
  ch8(dir);
  ch9(dir);
  ch10(dir);
  finalHalt(dir);
  return { ...dir.toInput("rt: recurring-task CLI, nested modules, results-sheet design, falsification, replan and limits", AGENTS), product: PRODUCT };
}
