// Contract v1: the reducer's type. FV02 implements it in core/; FV03's sim/ types the injected
// reducer from here, because sim/ may not import core/ even for types (contract §16 R1).

import type { Effect } from "./effects.js";
import type { Event } from "./events.js";
import type { GuardId } from "./guards.js";
import type { Rejection } from "./rejection.js";
import type { State } from "./state.js";

export type StepResult = { readonly state: State; readonly effects: readonly Effect[]; readonly rejection?: Rejection };
export type Step = (s: State, e: Event) => StepResult;
/** FV07 builds a mutant with makeStep(new Set(["stale-commit-recheck"])); step = makeStep(new Set()). */
export type MakeStep = (disabled: ReadonlySet<GuardId>) => Step;
