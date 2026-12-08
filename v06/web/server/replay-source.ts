// The one source of truth: the real v0.6 functional core folded over the synthetic world (world/replay.json).
import { replay } from './core-replay';
import { toViewModel, viewAt, type FrameVM, type ReplayIn } from './view-model';

/** Built once when the server module loads (server startup), then served from memory. Nothing below recomputes per request. */
const vm = toViewModel(replay());
const { frames, beats, ...fixed } = vm;

/** The frame records the client pages in. A choice carries every template at the focus, so it is fetched on demand. */
type FrameRecord = Omit<FrameVM, 'choice'> & { hasChoice: boolean };
const records: FrameRecord[] = frames.map(({ choice, ...rest }) => ({ ...rest, hasChoice: choice !== null }));

export const staticVm = { ...fixed, frameCount: frames.length, beatCount: beats.length };
export const frameRecords = (from: number, to: number) => records.slice(from, to);
export const beatRecords = (from: number, to: number) => beats.slice(from, to);
/** The listed agents as the subagent pane shows them at frame i (the /about figure replays a few of them). */
export const agentRowsAt = (i: number, ids: readonly string[]) => viewAt(vm, i).agents.filter((a) => ids.includes(a.id));
export const choiceAt = (i: number) => frames[i]?.choice ?? null;
export type { ReplayIn };
