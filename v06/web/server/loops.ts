// Forward a ticket request to Loops. The local tickets file is the record; this only tells the owner's mailing tool.
// LOOPS_API_KEY wins over LOOPS_FORM_ID, and with neither set nothing is sent. Throws on failure, so the caller can log it.
export type LoopsEnv = { LOOPS_API_KEY?: string | undefined; LOOPS_FORM_ID?: string | undefined };
export type TicketContact = { email: string; n: number; title: string };

const API = 'https://app.loops.so/api/v1/contacts';
const FORM = 'https://app.loops.so/api/newsletter-form';
const TIMEOUT_MS = 4000;

export const SOURCE = 'better-goal-ticket';

export async function forwardToLoops(env: LoopsEnv, fetchFn: typeof fetch, { email, n, title }: TicketContact): Promise<void> {
  const userGroup = `ticket-${n}`;
  const signal = () => AbortSignal.timeout(TIMEOUT_MS);

  if (env.LOOPS_API_KEY) {
    const headers = { authorization: `Bearer ${env.LOOPS_API_KEY}`, 'content-type': 'application/json' };
    const created = await fetchFn(`${API}/create`, { method: 'POST', headers, body: JSON.stringify({ email, source: SOURCE, userGroup, ticketProfile: title }), signal: signal() });
    if (created.ok) return;
    if (created.status !== 409) throw new Error(`loops contacts/create ${created.status}`);
    // The contact exists (an earlier ticket, or the newsletter), so create changed nothing: move its group and profile to this ticket.
    const updated = await fetchFn(`${API}/update`, { method: 'PUT', headers, body: JSON.stringify({ email, userGroup, ticketProfile: title }), signal: signal() });
    if (!updated.ok) throw new Error(`loops contacts/update ${updated.status}`);
    return;
  }

  if (env.LOOPS_FORM_ID) {
    const body = new URLSearchParams({ email, userGroup });
    const res = await fetchFn(`${FORM}/${encodeURIComponent(env.LOOPS_FORM_ID)}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: signal() });
    if (!res.ok) throw new Error(`loops form ${res.status}`);
  }
}
