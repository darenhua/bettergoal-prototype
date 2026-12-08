// Runs the synthetic input through the functional core.
import { runReplay } from '../../export/run';
import input from '../../world/replay.json';
import type { ReplayIn } from './view-model';

export function replay(): ReplayIn {
  return runReplay(input as never) as unknown as ReplayIn;
}
