# v06 web

The better-goal dashboard and the `/about` page. A Hono app (`server/app.ts`) served by Vite in development and by `server/prod.ts` in production. `npm run dev -- --port 5199 --strictPort` starts it here.

## Tickets on /about

`/about` opens with a string of raffle tickets. Each ticket is one profile from `server/ticket-profiles.ts` (edit the titles and descriptions there; keep an `id` stable once people have asked for that ticket). A visitor clicks a ticket, types an email and presses Enter. The ticket then shows as `requested`. The owner confirms it by hand, and it shows as `filled` (taken). The page never shows who took a ticket.

| State | Meaning | Ticket |
|---|---|---|
| `open` | nobody has asked | clean, stub intact |
| `requested` | someone entered an email, the owner has not confirmed | punched hole, `PENDING` stamp, hangs lower. Others can still ask. |
| `filled` | the owner confirmed | stub torn off, `ADMIT ONE` stamp, not clickable |

### API

- `GET /api/tickets` returns `[{ id, n, title, description, state }]`. It never returns an email.
- `POST /api/tickets/:id/take` with `{ "email": "…" }` returns `{ "state": "requested" }`. It answers 400 for a bad email (a simple pattern, at most 254 characters), 404 for an unknown ticket, 409 for a filled ticket and 429 after 5 requests in 10 minutes from one client. The same email on the same ticket counts once. The body must be JSON.

### Owner CLI

Run these from the repository root. They read and write the same file as the server, and they print emails, so run them only on your own machine or the host.

```sh
npm run tickets:list          # state, request count and the emails for each ticket
npm run tickets:fill -- 3     # you confirmed ticket 3
npm run tickets:open -- 3     # ticket 3 is open again (its request log is kept)
```

### Data file

One JSON file: `{ "tickets": { "<id>": { "state": "open|requested|filled", "requests": [{ "email", "at" }] } } }`. Profiles are not stored in it. The server reads it on every request and writes it by temp file and rename, one write at a time, so a crash never leaves half a file. A file that does not parse is refused and never overwritten. The CLI is a second writer; if you fill a ticket in the same millisecond a visitor asks for one, run the CLI again.

Path: `TICKETS_PATH`, else `/var/lib/apps/coding-agent/tickets.json` when `NODE_ENV=production`, else `v06/web/.data/tickets.json` (git-ignored). The server creates the file and its directory when they are missing.

### Loops

A request is saved to the file first, then sent to Loops. A Loops failure is logged (with no email) and does not lose the request.

| Variable | Effect |
|---|---|
| `LOOPS_API_KEY` | `POST https://app.loops.so/api/v1/contacts/create` with `source: better-goal-ticket`, `userGroup: ticket-<n>` and `ticketProfile: <title>`. A 409 (contact exists) falls back to `PUT …/contacts/update` so the contact moves to the new ticket. |
| `LOOPS_FORM_ID` | Used only when there is no API key. Form-encoded `POST https://app.loops.so/api/newsletter-form/<id>` with `email` and `userGroup`. |
| neither | Nothing is sent. |

Create the `ticketProfile` contact property (text) in Loops before the first request; Loops asks for custom properties to exist first.

### Production setup

Never commit a key. Add the variables to the prod env file on the host, `/etc/apps/coding-agent/env`:

```sh
NODE_ENV=production
LOOPS_API_KEY=…          # or LOOPS_FORM_ID=…
# TICKETS_PATH=/var/lib/apps/coding-agent/tickets.json   (this is the default under NODE_ENV=production)
```

The service user must be able to write `/var/lib/apps/coding-agent/`. Behind Caddy the rate limit keys on the client address Caddy puts last in `X-Forwarded-For`.

### Checks

```sh
npx tsc --noEmit -p v06/web && node v06/web/tools/no-literals.mjs
(cd v06/web && npx vitest run server)
# browser check against a running dev server; it resets the dev tickets file
PW_DIR=<dir with node_modules/playwright-core> node v06/web/tools/tickets-check.mjs
```
