// The pure functional core's public surface (contract §2). `makeStep(disabled)` is the reducer with the named
// guards removed; `step = makeStep(new Set())`. Nothing here performs an effect: effects are returned as intents.

export { makeStep, makeStepWith, step, initialState } from "./engine.js";
export { deriveFrontier, isLegal, select } from "./frontier.js";
export { haltFrontier, haltPreHolds } from "./halt.js";
export { projectResults, nodeStatus } from "./project.js";
export { fold, eventsOf, replay, parseEvents, serializeEvents, serializeState, stateHash, protectedHash, protectedOf } from "./replay.js";
export { canonical, hashOf, hashText } from "./canonical.js";
export { eventParses } from "./schema.js";
export { sheetOf, subjectKey, structuralDeps, premises } from "./model.js";
