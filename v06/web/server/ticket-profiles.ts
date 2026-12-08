// The ten tickets on /about. Edit this file freely: `title` is one line, `description` is a sentence or two in the essay's voice.
// `id` is the key in the tickets file, so keep it stable once people have asked for a ticket. Ticket numbers follow the order here.
// A glyph for each id lives in ticket-glyphs.ts; an id with no glyph there gets a generated one.
export type Profile = { id: string; title: string; description: string };

export const profiles: readonly Profile[] = [
  {
    id: 'solo-founder',
    title: 'Solo founder with a half-formed idea',
    description: 'You know the shape of it and not the details. Dump it on the agent, walk away for a night, and come back to something real.',
  },
  {
    id: 'staff-engineer',
    title: 'Staff engineer drowning in agent output',
    description: 'The agents write faster than you can review. You would rather be told what was checked and what is still a guess than read another diff.',
  },
  {
    id: 'researcher',
    title: 'Researcher who runs experiments, not just builds',
    description: 'A design is a bet. The agent spends twenty minutes trying to prove it wrong first, and a passing experiment can still kill the idea.',
  },
  {
    id: 'product-manager',
    title: 'PM whose specs keep changing under the team',
    description: 'The spec changed on Tuesday and again on Thursday. A spec is just the current best understanding, so the plan should bend when it does.',
  },
  {
    id: 'indie-hacker',
    title: 'Indie hacker already running agents overnight',
    description: 'The question is not whether the agents run, but whether the night went to the right problem. The longer an agent works on the wrong one, the more it costs.',
  },
  {
    id: 'formal-methods',
    title: 'Formal-methods nerd who wants to break the rules engine',
    description: 'You would rather break the rules than trust them. The delegation rules here have been hit with formal verification and property-based tests. Go find where they still break.',
  },
  {
    id: 'orchestration',
    title: 'Agent-orchestration tinkerer building swarms',
    description: 'You have tried the swarms and the shared memory. Here every level does the same thing: research, plan, implement, review, reconsider. A reviewer\'s finding can change the plan.',
  },
  {
    id: 'designer',
    title: 'Designer who wants prototypes to argue with',
    description: 'A prototype that only agrees with you teaches you nothing. You want one that pushes back, so the design gets argued with before anyone builds it.',
  },
  {
    id: 'engineering-lead',
    title: 'Engineering lead who delegates and wants better morning reviews',
    description: 'You hand off the smaller problems and read what comes back in the morning. You want that review to show what was learned and what is left for you to decide.',
  },
  {
    id: 'student',
    title: 'Student learning how real engineering decisions get made',
    description: 'You want to see how real engineering decisions get made: why a branch was dropped, what a small experiment showed, what changed the plan. The record is the lesson.',
  },
];
