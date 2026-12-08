// Every user-facing English word of the dashboard chrome, in one table. shell.ts renders from it and ships it to the client as
// a JSON script tag (#copy); src/*.js reads it as `copy` from dom.js. Domain and scenario text comes only from the replay.
export const copy = {
  aria: {
    start: 'Start', prompt: 'Command', send: 'Send',
    mat: 'Compounding materializations', frontier: 'Frontier', agents: 'Subagents',
    canvas: 'Frontier tree: color is status, shape is kind, size is weight',
    scrub: 'Chapter scrubber', speed: 'Speed', transport: 'Playback',
  },
  about: { title: 'About', back: '← better-goal', onPage: 'on this page' },
  // the /about ticket string; {n} and {total} are filled by src/tickets.js
  tickets: {
    aria: 'Raffle tickets hang from a string. Pull the string, or pick a ticket to ask for it.',
    no: 'No. {n}/{total}',
    stamp: { pending: 'PENDING', admit: 'ADMIT ONE' },
    state: { open: 'open', requested: 'requested', filled: 'taken' },
    hint: { open: 'click to ask for this ticket', requested: 'asked for, not confirmed yet. you can ask too', filled: 'this ticket is taken' },
    email: { label: 'Your email', placeholder: 'you@example.com', hint: '↵ take · esc cancel' },
    note: {
      sent: 'asked for. we will email you if it is yours',
      invalid: 'enter a valid email',
      filled: 'this ticket was just taken',
      limit: 'too many tries, wait a few minutes',
      failed: 'could not save that, try again',
    },
    failed: 'the tickets did not load',
  },
  // the call to action that ends /about: a second string of the same tickets
  cta: { title: 'Want to try it?', body: 'Take a ticket. If it is yours, we will email you.', note: 'click one of the cards to try' },
  link: { thesis: 'read better-goal thesis', thesisNav: 'thesis' },
  keys: { space: 'SPACE', esc: 'ESC' },
  glyph: { play: '▶', pause: '❚❚', replay: '↻', close: '×', legend: '?', ret: '↵', prompt: '>' },
  tip: {
    play: 'Play or pause', replay: 'Replay', prev: 'Previous beat', next: 'Next beat', chPrev: 'Previous chapter', chNext: 'Next chapter',
    theme: 'Switch light and dark', unfold: 'Show these agents', legend: 'Legend',
    inbox: 'inbox', more: 'show all versions', less: 'fold earlier versions',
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
  label: { agents: 'subagents', mat: 'materializations', close: 'close', back: 'agents' },
  // plain-English agent sentences; view-model.ts fills the {slots} from the core's records
  agent: {
    role: { neon: 'Neon', claude: 'Claude', codex: 'Codex' },
    // spoken only (aria-label of the status icon); the row draws the icon, never these words
    life: { queued: 'queued', running: 'working', waiting: 'waiting on children', closed: 'closed' },
    icon: { idle: 'waiting on children', queued: 'queued', working: 'working', done: 'done', failed: 'failed' },
    settled: 'settled',
    noun: { problem: 'Problem', idea: 'Idea', spec: 'Spec', dag: 'DAG', results: 'Results sheet', trust: 'Trust ledger', output: 'output', node: 'DAG node', slice: 'slice', judgment: 'judgment', attempt: 'attempt', artifact: 'artifact' },
    review: { faithful: 'faithfulness', interface: 'interface', review: 'quality', known: 'known-answer' },
    relation: { trial: 'Exploring: ', rolling: '' },
    scope: { root: 'root ', of: ' of {idea}' },
    sentence: {
      seed: '{relation}{objective}',
      work: '{task} ({target})',
      review: '{kind} review of {who}\'s work: {task} ({target}{rev})',
      reviewAnon: '{kind} review of a candidate draft ({target}{rev})',
      rev: ', revision {n}',
    },
  },
  // display form of the operation an agent last did: its tool, or the runtime event a Claude or Codex leaf produced
  op: {
    'revise.stage': 'revise·stage', 'revise.publish': 'revise·publish', send: 'send·steer',
  },
  speeds: [0.5, 1, 2, 4, 16],
} as const;
export type Copy = typeof copy;
