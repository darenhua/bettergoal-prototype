# The problem with `/goal`

I don't think long-running coding agents are bottlenecked on solving problems anymore. They're bottlenecked on picking which problem to solve next.

In *The Bitterest Lesson*, TypeSafe AI takes Rich Sutton's argument about compute one step further, with a hierarchy:

**Doing the right task > data > compute > algorithms.**

I think this is true for coding agents too.

The longer an agent works on the wrong problem, the more expensive its intelligence becomes.

This is my problem with `/goal`. I want to dump a half-formed idea on an agent, walk away for a few hours, and come back to something real. What I usually get is a few hours of it confidently building my misunderstanding.

What if the agent spent some of that time figuring out what I actually wanted?

## How do we know what we know?

In 1620, Francis Bacon tackles the question, "what is the nature of heat?"

He collects observations. Sunlight produces heat. Boiling water is hot without producing light. Moonlight illuminates things without making them noticeably warmer. Friction can generate heat.

The observations let him cross explanations off. If heat is just a kind of light -- then what's going on with boiling water?

He lands on something about motion. He's not quite right by modern standards, but that's not the point. The method is the point.

He sorts what he sees by which explanations it supports and which it kills.

Three hundred years later, Karl Popper goes further: knowledge grows through error. You propose an explanation, then you try to break it.

What observation would convince me that my idea is wrong?

I argue that this formalization of how knowledge is formed is what long-running coding agents need.

## Writing software is a form of experimentation

Every time I design software, I'm making a bet about how to solve a problem.

An architecture is a hypothesis about how its components should interact. An interface is a hypothesis about what information its consumers need. A product is a hypothesis about what someone will find useful.

Building it is how I find out if I'm wrong.

Say you're building an AI code reviewer, and you're convinced that indexing the whole commit history will make its reviews better.

There are dozens of hard engineering problems hiding in that idea. But the most valuable thing you can do first is spend twenty minutes checking whether commit history even helps the model catch bugs it would otherwise miss.

If it doesn't, a whole branch of work just disappears.

The experiment succeeded. The proposed solution failed.

I want coding agents to get that difference.

## The right task changes as we learn

When an agent hits something hard, it has options:

- Keep going -- it's a real blocker.
- Run a quick experiment -- an assumption might be wrong.
- Decompose it -- it's too big.
- Do something else -- it's premature.
- Rethink the architecture -- this problem shouldn't exist.

Each one is a bet on where the next chunk of compute should go.

The hard part is that picking one needs context the agent doesn't have from the code in front of it.

An agent needs to understand why the problem exists, what other work depends on it, what we have already learned, and what we are ultimately trying to accomplish.

This is why I think research and specs matter so much more for agents than people realize.

A spec is just our current best understanding of the problem. Research makes it better. Experiments show where it's wrong. Learning what the user actually wants can flip it completely.

Before an agent burns thousands of tokens on a problem, it should check that it's solving the RIGHT problem.

## Who decides what happens next?

Everyone's experimenting with agent orchestration right now. Swarms of specialized agents. Shared memory. Tools for juggling a dozen coding sessions. I've tried a bunch of them.

I keep wondering how any of it maps onto how engineering actually works.

A good eng lead holds the big picture. They hand off smaller problems, review what comes back, shuffle priorities, and sometimes realize the whole plan was wrong.

And when the problem they handed off is hard enough, whoever owns it does the exact same thing.

Research, plan, implement, review, and reconsider.

The process applies recursively.

Even designing a good experiment can require an experiment of its own.

For my own system, I wrote a small set of rules for how agents delegate and update what they collectively know. Then I threw formal verification and property-based testing at those rules to find where they break.

Honestly, if those experiments end up showing me a simpler architecture, that's a better outcome than proving my original spec was consistent.

## A better `/goal`

So I'm building `/better-goal`.

I want to give it a dump of my intentions, existing code, half-formed ideas, and a time budget.

An orchestrator spends that budget researching, sharpening the spec, designing milestones I can actually review, and directing coding agents. Independent reviewers check the work. If something surprising turns up, it can change the plan -- or the spec itself.

If something's easy, just build it. If it's hard or unclear, decide whether more research, decomposition or an experiment is worth it.

When it's done, I want to see the software and what we learned building it.

Sometimes that's a real implementation. Sometimes it's a tiny prototype that saves me a week of building the wrong thing. Both are wins.

Here's the question I actually care about: given the same models and the same compute, can an agent produce more valuable work just by being smarter about what to do next?
