// Every user-facing English word of the dashboard chrome, in one table. shell.ts renders from it and ships it to the client as
// a JSON script tag (#copy); src/*.js reads it as `copy` from dom.js. Domain and scenario text comes only from the replay.
export const copy = {
  aria: {
    start: 'Start', prompt: 'Command', send: 'Send',
    mat: 'Compounding materializations', frontier: 'Frontier', agents: 'Subagents',
    canvas: 'Frontier tree: color is status, shape is kind, size is weight',
    scrub: 'Chapter scrubber', speed: 'Speed', transport: 'Playback',
  },
  keys: { space: 'SPACE', esc: 'ESC' },
  glyph: { play: '▶', pause: '❚❚', replay: '↻', theme: '◐', closed: '◌', legend: '?', ret: '↵', prompt: '>' },
  tip: {
    play: 'Play or pause', replay: 'Replay', prev: 'Previous beat', next: 'Next beat', chPrev: 'Previous chapter', chNext: 'Next chapter',
    theme: 'Switch light and dark', closed: 'Show closed agents', legend: 'Legend',
    slot: 'holds a worker slot', noSlot: 'no worker slot', inbox: 'inbox', more: 'show all versions', less: 'fold earlier versions',
    open: 'Open the core concepts', here: 'the search is working here', dropped: 'the taken request is not among the listed templates',
    rejected: 'rejected', finding: 'finding', frame: 'frame', beat: 'beat',
    spent: 'spent', reserved: 'reserved', free: 'free', fuel: 'fuel', workers: 'workers', budget: 'budget',
    replaced: 'a newer version replaced it', delegates: 'delegates to', frameN: 'frame', failed: 'failed to load', noFrames: 'no frames',
  },
  status: {
    accepted: 'accepted', trial: 'trial', open: 'open', seed: 'seed', stale: 'stale', rejected: 'rejected', blocked: 'blocked',
    discarded: 'discarded', superseded: 'discarded',
  },
  kind: { problem: 'problem', idea: 'idea', artifact: 'artifact', node: 'plan node', slice: 'slice', judgment: 'judgment', attempt: 'attempt' },
  role: { spec: 'spec', dag: 'dag', results: 'results', trust: 'trust' },
  concepts: { plan: 'Plan', spec: 'Spec', sheet: 'Results', trust: 'Trust', controls: 'Controls', moved: 'Moved by' },
  speeds: [0.5, 1, 2, 4, 16],
} as const;
export type Copy = typeof copy;
