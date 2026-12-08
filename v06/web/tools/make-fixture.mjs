// Writes v06/web/server/fixture.json: a small schema-valid Replay (docs/v06/design.md §3) used when the
// core builder's v06/replay/replay.js is absent. Not a source of truth for the core.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const S = { mats: {}, nodes: {}, edges: [], actors: {}, ledger: { grant: 1000, free: 1000, reserved: 0, spent: 0, fuel: 0, workers: { used: 0, max: 3 } } };
const frames = [];
const snap = (w, n) => `snap:${w}:${n}`;
const addMat = (id, role, owner, path) => (S.mats[id] = { id, role, owner, workspace: 'ws-' + owner, path, revisions: [], sections: undefined });
const addRev = (id, producer, heads = [], stale = false) => {
  const m = S.mats[id];
  const rev = m.revisions.length + 1;
  if (heads.length) m.revisions.forEach((r) => (r.head = r.head.filter((h) => !heads.includes(h))));
  m.revisions.push({ rev, snapshot: snap(m.workspace, rev), producer, head: [...heads], stale });
};
const node = (id, type, label, extra = {}) => (S.nodes[id] = { id, type, label, ...extra });
const edge = (from, to, kind) => S.edges.push({ from, to, kind });
const actor = (id, role, parent, o = {}) =>
  (S.actors[id] = { id, role, parent, life: 'running', slot: false, assignment: '-', budget: { free: 100, reserved: 0, spent: 0 }, inbox: 0, ...o });
const spend = (id, reserved, spent) => {
  const b = S.actors[id].budget;
  b.reserved += reserved; b.free -= reserved + spent; b.spent += spent;
  S.ledger.reserved += reserved; S.ledger.spent += spent; S.ledger.free -= reserved + spent;
};
const slots = () => (S.ledger.workers.used = Object.values(S.actors).filter((a) => a.slot).length);

const K = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8'];
function frame(ev, verdict, opts = {}) {
  S.ledger.fuel += 1; slots();
  const i = frames.length;
  const f = {
    i, t: i * 10,
    event: { id: `ev-${String(i).padStart(3, '0')}`, ...ev },
    verdict,
    materializations: structuredClone(Object.values(S.mats)),
    graph: structuredClone({ nodes: Object.values(S.nodes), edges: S.edges }),
    actionSpace: opts.actionSpace ?? { actor: ev.actor ?? 'neon-0', templates: [] },
    actors: structuredClone(Object.values(S.actors)),
    messages: opts.messages ?? [],
    ledger: structuredClone(S.ledger),
    invariants: K.map((g) => ({ group: g, ok: !(opts.violate ?? []).includes(g), ...((opts.violate ?? []).includes(g) ? { detail: 'synthetic violation' } : {}) })),
  };
  if (opts.finding) f.finding = opts.finding;
  Object.values(S.actors).forEach((a) => (a.inbox = Math.max(0, a.inbox - ((opts.messages ?? []).filter((m) => m.to === a.id).length ? 1 : 0))));
  frames.push(f);
}
const T = (kind, target, enabled, guards = []) => ({ kind, target, enabled, guards });
const rej = (reason, guards) => ({ ok: false, reason, guards });

// --- chapter 1: bootstrap
actor('neon-0', 'neon', undefined, { slot: true, assignment: 'P0 root', budget: { free: 1000, reserved: 0, spent: 0 } });
S.actors['neon-0'].budget = { free: 1000, reserved: 0, spent: 0 };
node('P0', 'problem', 'Add login + sessions', { essential: true });
node('I1', 'idea', 'Auth module', { essential: true, lifetime: 'rolling' });
edge('P0', 'I1', 'selects');
for (const r of ['spec', 'dag', 'results', 'trust', 'out']) {
  addMat(`I1.${r}`, r === 'out' ? 'output' : r, 'I1', `modules/auth/${r === 'out' ? 'src' : r + '.md'}`);
  addRev(`I1.${r}`, 'seed');
  node(`I1.${r}`, 'artifact', `I1 ${r}`, { essential: r === 'spec', status: 'seed' });
  edge('I1', `I1.${r}`, 'part');
}
frame({ kind: 'seed', summary: 'Seed problem P0 and the Idea I1 with its four control artifacts. Seed revisions authorize trial work only.' }, { ok: true },
  { actionSpace: { actor: 'neon-0', templates: [T('decompose', 'I1', true), T('realize', 'I1.spec', true), T('review', 'I1.spec', false, ['K3.has-subject']), T('revise', 'I1.dag', false, ['K1.no-trial-head'])] } });

actor('claude-1', 'claude', 'neon-0', { life: 'queued', assignment: 'I1.spec' });
spend('claude-1', 0, 0);
frame({ kind: 'dispatch', actor: 'claude-1', summary: 'Scheduler assigns claude-1 a worker slot for I1.spec.' }, { ok: true });
S.actors['claude-1'].life = 'running'; S.actors['claude-1'].slot = true; spend('claude-1', 120, 0);
frame({ kind: 'dispatch', actor: 'claude-1', summary: 'claude-1 reserves 120 and starts realizing I1.spec.' }, { ok: true },
  { actionSpace: { actor: 'claude-1', templates: [T('realize', 'I1.spec', true), T('review', 'I1.spec', false, ['K3.no-self-qualification']), T('decompose', 'I1', true), T('return', 'I1.spec', false, ['K2.no-result'])] } });

addRev('I1.spec', 'claude-1', ['trial']); S.nodes['I1.spec'].status = 'trial';
S.actors['claude-1'].life = 'waiting'; S.actors['claude-1'].slot = false;
spend('claude-1', -60, 60);
frame({ kind: 'effectResult', actor: 'claude-1', summary: 'Realize result staged: I1.spec rev 2 becomes the trial head.' }, { ok: true });

S.actors['claude-1'].life = 'running'; S.actors['claude-1'].slot = true;
frame({ kind: 'review', actor: 'claude-1', summary: 'claude-1 asks to review its own I1.spec rev 2.', request: { tool: 'review', subject: 'I1.spec@2', reviewer: 'claude-1' } },
  rej('reviewer produced the subject (self-qualification)', ['K3.no-self-qualification', 'K3.independent-judge']),
  { actionSpace: { actor: 'claude-1', templates: [T('review', 'I1.spec', false, ['K3.no-self-qualification', 'K3.independent-judge']), T('revise', 'I1.spec', true), T('decompose', 'I1', true)] } });

actor('codex-2', 'codex', 'neon-0', { slot: true, assignment: 'review I1.spec@2' });
spend('codex-2', 40, 0); S.actors['codex-2'].inbox = 1; S.actors['codex-2'].inbox = 0;
node('J1', 'judgment', 'J1 pass', { status: 'accepted' }); edge('J1', 'I1.spec', 'judges'); edge('codex-2'.length ? 'J1' : 'J1', 'I1', 'returns');
addRev('I1.spec', 'claude-1', ['accepted']); S.mats['I1.spec'].revisions[1].head = ['trial', 'accepted']; S.nodes['I1.spec'].status = 'accepted';
S.actors['claude-1'].slot = false; S.actors['claude-1'].life = 'waiting';
// the extra rev above duplicates; remove it so history stays 2 revisions
S.mats['I1.spec'].revisions.pop();
S.mats['I1.spec'].revisions[1].head = ['trial', 'accepted'];
spend('codex-2', -40, 40);
frame({ kind: 'effectResult', actor: 'codex-2', summary: 'Independent Codex review passes I1.spec@2; accepted head set by the controller.' }, { ok: true },
  { messages: [{ id: 'm1', rule: 'M3', to: 'claude-1' }, { id: 'm2', rule: 'M1', to: 'neon-0' }], actionSpace: { actor: 'codex-2', templates: [T('review', 'I1.spec', true), T('revise', 'I1.spec', false, ['K4.reviewer-read-only']), T('return', 'J1', true)] } });

// --- chapter 2: decompose and fan out
node('n1', 'node', 'login flow'); node('n2', 'node', 'token store'); node('s1', 'slice', 'auth slice');
edge('I1', 'n1', 'part'); edge('I1', 'n2', 'part'); edge('n1', 'n2', 'needs'); edge('s1', 'n1', 'governs'); edge('s1', 'n2', 'governs');
addRev('I1.dag', 'claude-1', ['trial']); addRev('I1.results', 'claude-1', ['trial']);
S.mats['I1.results'].sections = [{ target: 'n1', status: 'planned', contract: 'c-login' }, { target: 'n2', status: 'planned', contract: 'c-token' }];
S.actors['claude-1'].life = 'running'; S.actors['claude-1'].slot = true;
frame({ kind: 'decompose', actor: 'claude-1', summary: 'Decompose I1 into DAG nodes n1, n2 and slice s1; Results Sheet sections planned.' }, { ok: true },
  { actionSpace: { actor: 'claude-1', templates: [T('realize', 'n1', true), T('realize', 'n2', false, ['K5.needs-unmet:n1']), T('decompose', 'n1', true)] } });

node('I2', 'idea', 'Session module', { essential: true, lifetime: 'rolling' }); edge('P0', 'I2', 'selects'); edge('I1', 'I2', 'delegates');
for (const r of ['spec', 'dag', 'results', 'trust']) { addMat(`I2.${r}`, r, 'I2', `modules/auth/session/${r}.md`); addRev(`I2.${r}`, 'seed'); node(`I2.${r}`, 'artifact', `I2 ${r}`, { status: 'seed' }); edge('I2', `I2.${r}`, 'part'); }
actor('neon-3', 'neon', 'claude-1', { slot: true, assignment: 'I2 session module' });
spend('neon-3', 150, 0); S.mats['I1.results'].sections[0].status = 'collecting';
frame({ kind: 'decompose', actor: 'neon-3', summary: 'Nested rolling Idea I2 discovered under I1; neon-3 takes it (essential count stays 1 branch).' }, { ok: true },
  { messages: [{ id: 'm3', rule: 'M5', to: 'neon-3' }], actionSpace: { actor: 'neon-3', templates: [T('decompose', 'I2', true), T('realize', 'I2.spec', true), T('revise', 'I1.spec', false, ['K2.path-owner:I1'])] } });

frame({ kind: 'realize', actor: 'neon-3', summary: 'neon-3 tries to write into modules/auth/src, owned by I1.', request: { tool: 'realize', path: 'modules/auth/src/session.ts', idea: 'I2' } },
  rej('path overlaps owner I1 (nested ownership)', ['K2.path-owner', 'K2.no-overlap']),
  { actionSpace: { actor: 'neon-3', templates: [T('realize', 'I2.spec', true), T('realize', 'I1.out', false, ['K2.path-owner', 'K2.no-overlap'])] } });

node('I3', 'idea', 'Alt token store (trial)', { lifetime: 'trial' }); edge('I1', 'I3', 'delegates'); addMat('I3.spec', 'spec', 'I3', 'trials/token-store/spec.md'); addRev('I3.spec', 'codex-2', ['trial']);
node('I3.spec', 'artifact', 'I3 spec', { status: 'trial' }); edge('I3', 'I3.spec', 'part'); edge('I3.spec', 'n2', 'support');
actor('claude-4', 'claude', 'neon-3', { slot: true, assignment: 'I3 trial' }); spend('claude-4', 80, 0);
frame({ kind: 'checkpoint', actor: 'claude-4', summary: 'Exploration trial I3 checkpoints a token-store alternative.' }, { ok: true }, { messages: [{ id: 'm4', rule: 'M2', to: 'neon-3' }] });

addRev('I2.spec', 'neon-3', ['trial']); S.nodes['I2.spec'].status = 'trial';
S.mats['I1.dag'].revisions[S.mats['I1.dag'].revisions.length - 1].stale = true; S.nodes['I1.dag'].status = 'stale';
S.mats['I1.results'].sections[1].status = 'stale';
S.actors['neon-3'].life = 'waiting'; S.actors['neon-3'].slot = false; spend('neon-3', -70, 70);
frame({ kind: 'effectResult', actor: 'claude-4', summary: 'Experiment falsifies the token-store design. Exactly the declared consumers (I1.dag, section n2) go stale.' }, { ok: true },
  { messages: [{ id: 'm5', rule: 'M7', to: 'claude-1' }, { id: 'm6', rule: 'M7', to: 'neon-3' }] });

frame({ kind: 'send', actor: 'codex-2', summary: 'A step the five actions cannot express: reroute an accepted need without revising its owner.' }, { ok: true },
  { finding: { id: 'FND-001', text: 'The reducer has no action to retarget a Need whose owner Idea is closed; the replanner worked around it with revise on the parent.' } });

// --- chapter 3
addRev('I1.dag', 'claude-1', ['trial']); S.nodes['I1.dag'].status = 'trial'; S.mats['I1.results'].sections[1].status = 'blocked';
S.actors['claude-4'].life = 'closed'; S.actors['claude-4'].slot = false; spend('claude-4', -80, 30);
S.actors['claude-1'].slot = true; S.actors['claude-1'].life = 'running';
frame({ kind: 'revise', actor: 'claude-1', summary: 'Revise I1.dag (stage): token store re-planned; section n2 blocked on the new need.', request: { tool: 'revise', mode: 'stage' } }, { ok: true },
  { actionSpace: { actor: 'claude-1', templates: [T('revise', 'I1.dag', true), T('revise', 'I1.spec', false, ['K1.accepted-head-needs-review']), T('return', 'I1', true)] } });

addRev('I1.out', 'claude-1', ['trial']); S.nodes['I1.out'].status = 'trial'; S.mats['I1.results'].sections[0].status = 'ready'; S.mats['I1.results'].sections[1].status = 'ready';
frame({ kind: 'revise', actor: 'claude-1', summary: 'Publish request without a qualified judge on the whole DAG.', request: { tool: 'revise', mode: 'publish' } },
  rej('whole-DAG judgment missing: node passes do not imply completion', ['K4.whole-dag-judgment', 'K4.declared-need-current']),
  { actionSpace: { actor: 'claude-1', templates: [T('revise', 'I1.out', false, ['K4.whole-dag-judgment', 'K4.declared-need-current']), T('review', 'I1.results', true)] } });

node('J2', 'judgment', 'J2 whole-DAG pass', { status: 'accepted' }); edge('J2', 'I1.results', 'judges');
S.mats['I1.results'].sections.forEach((s) => (s.status = 'awaiting_human'));
addRev('I1.results', 'codex-2', ['trial']); S.mats['I1.results'].sections.forEach((s) => (s.status = 'awaiting_human'));
S.actors['codex-2'].life = 'closed'; S.actors['codex-2'].slot = false; S.actors['codex-2'].inbox = 0;
frame({ kind: 'effectResult', actor: 'codex-2', summary: 'Codex passes the whole-DAG Results Sheet; the human is asked to accept.' }, { ok: true }, { messages: [{ id: 'm7', rule: 'M9', to: 'neon-0' }] });

addRev('I1.out', 'claude-1', ['accepted']); addRev('I1.results', 'human', ['accepted']); addRev('I1.dag', 'claude-1', ['accepted']);
S.mats['I1.results'].sections.forEach((s) => (s.status = 'accepted')); S.nodes['I1.out'].status = 'accepted'; S.nodes['I1.dag'].status = 'accepted';
S.actors['claude-1'].life = 'closed'; S.actors['claude-1'].slot = false; S.actors['neon-3'].life = 'closed';
frame({ kind: 'humanDecision', actor: 'neon-0', summary: 'Human accepts; root output head accepted, halt complete.' }, { ok: true });

const chapters = [
  { id: 'c1', title: 'Bootstrap and review', useCases: ['U01', 'U02'], from: 0, to: 5 },
  { id: 'c2', title: 'Decompose and fan-out', useCases: ['U15', 'U16'], from: 6, to: 9 },
  { id: 'c3', title: 'Falsify, replan, accept', useCases: ['U27', 'U28'], from: 10, to: frames.length - 1 },
];
const replay = { meta: { specVersion: '0.6', generatedBy: 'web/tools/make-fixture.mjs', commit: 'fixture', scenario: 'viewer-fixture', frames: frames.length }, chapters, frames };
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'fixture.json');
writeFileSync(out, JSON.stringify(replay));
console.log('wrote', out, frames.length, 'frames');
