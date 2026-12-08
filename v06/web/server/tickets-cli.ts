// Owner CLI for the tickets file, run through the root package.json scripts:
//   npm run tickets:list           states, request counts and the emails asked for each ticket
//   npm run tickets:fill -- <n>    the owner confirmed ticket n: it shows as taken and takes no more requests
//   npm run tickets:open -- <n>    ticket n is open again (its request log is kept)
// It prints emails, so it is for the owner's machine only. It reads TICKETS_PATH and NODE_ENV exactly as the server does.
import { fileURLToPath } from 'node:url';
import { profiles as defaultProfiles, type Profile } from './ticket-profiles';
import { fileStore, ticketsPath, type TicketsStore, type TicketState } from './tickets-store';

const USAGE = 'usage: tickets <list | fill <n> | open <n>>';
const pad = (n: number) => String(n).padStart(2, '0');

export async function runCli(argv: readonly string[], store: TicketsStore, profiles: readonly Profile[]): Promise<string> {
  const [command, arg] = argv;
  if (command === 'list') {
    const file = await store.read();
    return profiles
      .flatMap((p, i) => {
        const t = file.tickets[p.id];
        const head = `${pad(i + 1)}  ${(t?.state ?? 'open').padEnd(9)}  ${String(t?.requests.length ?? 0).padStart(2)} requests  ${p.title}`;
        return [head, ...(t?.requests ?? []).map((r) => `      ${r.email}  ${r.at}`)];
      })
      .join('\n');
  }
  if (command === 'fill' || command === 'open') {
    const n = Number(arg);
    const profile = Number.isInteger(n) ? profiles[n - 1] : undefined;
    if (!profile) throw new Error(`${USAGE}\nn is 1 to ${profiles.length}`);
    const state: TicketState = command === 'fill' ? 'filled' : 'open';
    await store.update((file) => { (file.tickets[profile.id] ??= { state, requests: [] }).state = state; });
    return `ticket ${pad(n)} is ${state}`;
  }
  throw new Error(USAGE);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli(process.argv.slice(2), fileStore(ticketsPath()), defaultProfiles).then(
    (out) => console.log(out),
    (e: Error) => { console.error(e.message); process.exitCode = 1; },
  );
}
