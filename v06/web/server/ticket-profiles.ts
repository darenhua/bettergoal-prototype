// The ten tickets on /about. Edit this file freely: `title` is one line, `description` is a sentence or two in the essay's voice.
// `id` is the key in the tickets file, so keep it stable once people have asked for a ticket. Ticket numbers follow the order here.
// A glyph for each id lives in ticket-glyphs.ts; an id with no glyph there gets a generated one.
export type Profile = { id: string; title: string; description: string };

export const profiles: readonly Profile[] = [
  {
    id: 'solo-founder',
    title: 'Solo founder with a half-formed idea',
    description: 'You have the shape of a product and none of the details. Hand over the fuzzy version, walk away for a night, and come back to something that worked out what you meant.',
  },
  {
    id: 'staff-engineer',
    title: 'Staff engineer drowning in agent output',
    description: 'The agents write faster than you can read. You do not want twenty thousand lines of diff. You want to know what it can do, what was checked and what is still a guess.',
  },
  {
    id: 'researcher',
    title: 'Researcher who runs experiments, not just builds',
    description: 'A design is a hypothesis, and you want the agent to treat it like one. Write down what would prove it wrong, run that, and let a passing experiment kill a bad idea.',
  },
  {
    id: 'product-manager',
    title: 'PM whose specs keep changing under the team',
    description: 'The spec changed on Tuesday and again on Thursday. A spec is an evolving picture of the problem, so the plan should bend with it instead of starting over.',
  },
  {
    id: 'indie-hacker',
    title: 'Indie hacker already running agents overnight',
    description: 'Your agents work while you sleep. The open question is whether the night went to the right problem, because the longer an agent works on the wrong one, the more it costs.',
  },
  {
    id: 'formal-methods',
    title: 'Formal-methods nerd who wants to break the rules engine',
    description: 'The rules for how agents delegate and share what they know are small enough to check. You would like to be the one who finds where they fail.',
  },
  {
    id: 'orchestration',
    title: 'Agent-orchestration tinkerer building swarms',
    description: 'You already coordinate many agents. Here every level does the same thing: research, plan, implement, review, reconsider. A reviewer can change the plan itself.',
  },
  {
    id: 'designer',
    title: 'Designer who wants prototypes to argue with',
    description: 'One prototype only agrees with you. Two, with a comparison of their limits, give you something to push against before anyone builds the wrong thing.',
  },
  {
    id: 'engineering-lead',
    title: 'Engineering lead who delegates and wants better morning reviews',
    description: 'You hand out the smaller problems and review what comes back. You want the review designed before the code is written, so the morning starts with evidence, not a checklist.',
  },
  {
    id: 'student',
    title: 'Student learning how real engineering decisions get made',
    description: 'You want to see why a branch was dropped, what a small experiment taught, and what changed the plan. The record of those decisions is the lesson.',
  },
];
