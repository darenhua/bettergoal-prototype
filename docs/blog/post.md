# The problem with `/goal`

*What the scientific method can teach us about long-running coding agents.*

Perhaps the bottleneck in long-running coding agents isn't their ability to solve problems, but their ability to decide which problem is worth solving next.

In *The Bitterest Lesson*, TypeSafe AI extends Rich Sutton's argument about the importance of compute with a hierarchy:

**Doing the right task > data > compute > algorithms.**

I think this applies to coding agents, too.

The longer an agent works on the wrong problem, the more expensive its intelligence becomes.

This is my frustration with commands like `/goal`. I want to give an agent an incomplete idea, walk away for several hours, and come back to something meaningful. Instead, I risk giving it several hours to execute a misunderstanding.

What if the agent spent some of that time figuring out what I actually wanted?

## 1620: How do we know what we know?

In *Novum Organum*, Francis Bacon attempts to understand the nature of heat.

He collects observations. Sunlight produces heat. Boiling water is hot without producing light. Moonlight illuminates things without making them noticeably warmer. Friction can generate heat.

These observations allow him to eliminate explanations. If heat were simply a form of light, how would we explain boiling water?

Bacon arrives at a tentative explanation involving motion. His account differs from our modern understanding of heat, but the method is worth studying.

He organizes his observations according to which explanations they support or exclude.

Three centuries later, Karl Popper places even greater emphasis on the role of error in the growth of knowledge. A scientist proposes an explanation and attempts to expose its weaknesses through experiments.

What observation would convince me that my idea is wrong?

I've started asking myself that question much more frequently when building software.

## Writing software is a form of experimentation

When I design a piece of software, I'm making a hypothesis about how to solve a problem.

An architecture is a hypothesis about how its components should interact. An interface is a hypothesis about what information its consumers need. A product is a hypothesis about what someone will find useful.

Implementation gives me something I can evaluate.

Consider a developer building an AI code reviewer. They might believe that indexing a repository's entire commit history will improve the quality of its reviews.

There are dozens of engineering problems associated with implementing that idea. But perhaps the most valuable task is to spend twenty minutes testing whether commit history helps the model identify bugs that it otherwise misses.

If it doesn't, an entire branch of engineering work might disappear.

The experiment succeeded. The proposed solution failed.

I want coding agents to understand that distinction.

## The right task changes as we learn

There are several reasonable things an agent could do when it encounters a difficult implementation:

- Continue working because the implementation is a critical blocker.
- Run a small experiment because an assumption might be wrong.
- Decompose the problem because it contains too much complexity.
- Work on something else because the problem is premature.
- Reconsider the architecture because the problem shouldn't exist.

Each is a different decision about how to spend the next unit of computation.

The difficulty is that choosing between them requires context beyond the immediate implementation.

An agent needs to understand why the problem exists, what other work depends on it, what we have already learned, and what we are ultimately trying to accomplish.

This is where I think research and specification become particularly interesting for agents.

A specification is an evolving representation of our understanding of a problem. Research improves that representation. Experiments expose its mistakes. New information about the user's intentions can change it entirely.

Before committing thousands of tokens to solving a problem, an agent should be able to investigate whether it has formulated the right problem.

## What decades of software engineering already taught us

Software engineers have spent decades developing practices for working under uncertainty.

The 2001 Agile Manifesto emphasizes frequent delivery of working software and the ability to respond to changing requirements.

There is a reason we build in vertical slices.

Suppose I am developing an application with a frontend, backend and database. I could implement each component separately and integrate everything at the end.

Alternatively, I could implement one complete user interaction across all three components.

The second approach gives me earlier evidence about whether the architecture works. It also gives the user something concrete to react to.

A good implementation plan determines the order in which we want to learn things.

Which assumptions are most dangerous? Which can we test cheaply? What needs to exist before we can meaningfully evaluate the next idea?

These are questions about experimental design.

## Work backward from the results

One thing I particularly dislike about leaving an agent running overnight is reviewing its work the following morning.

I don't necessarily want to read twenty thousand lines of generated code. I want to understand what the software can do, whether it addresses my intentions, what the agent discovered, and what decisions I need to make.

What if the agent designed that review before writing the code?

I've been exploring the idea of a Results Sheet. Before each milestone, the agent decides what evidence it needs to collect and how it will present that evidence to me.

If the milestone concerns a user interface, I might need a working demonstration.

If it concerns an architecture decision, I might need two prototypes and a comparison of their limitations.

If it concerns a difficult algorithm, I might need property-based tests and the smallest counterexample the agent could find.

Once we know what evidence would make a milestone worthwhile, we can work backward to design its implementation plan.

This gives an agent a more useful definition of completion than finishing a checklist of coding tasks.

## Who decides what happens next?

A lot of people are experimenting with agent orchestration. Some are building swarms of specialized agents. Others are developing shared memory systems or tools for coordinating multiple coding sessions.

I've been thinking about how these ideas fit into the ordinary process of engineering.

An engineering lead needs to understand the broader problem. They delegate smaller problems, review intermediate results, change priorities and sometimes discover that their original plan was wrong.

When a delegated problem is sufficiently difficult, the engineer responsible for it has to do the same thing.

Research, plan, implement, review, and reconsider.

The process applies recursively.

Even designing a good experiment can require an experiment of its own.

While designing my own agent system, I've been specifying a small set of rules for how agents can delegate work and update their shared understanding. I want to use formal verification and property-based testing to discover where those rules fail.

I would consider finding a simpler architecture through those experiments a better outcome than merely demonstrating that my original specification is internally consistent.

## A better `/goal`

The project I want to build is called `/better-goal`.

I want to give it a dump of my intentions, existing code, half-formed ideas, and a time budget.

An orchestrating agent would spend that budget researching the problem, refining its specification, designing reviewable milestones and directing coding agents. Independent reviewers would evaluate the results. Unexpected findings could change the plan or the specification itself.

If an implementation is straightforward, the agent should simply implement it.

If it encounters complexity or uncertainty, it should decide whether further research, decomposition or experimentation is worth the cost.

At the end of the run, I want to review the software and what we learned about building it.

Sometimes that should mean a substantial implementation. Sometimes it should mean a small prototype that saves me a week of building the wrong thing.

The question I want to investigate is whether agents given the same models and the same amount of computation can produce more valuable work by making better decisions about what to do next.
