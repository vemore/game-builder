import type { FastifyInstance } from 'fastify';

// GB-061: bounded log of the HTTP requests the server answered, readable at /api/_test/requests.
// Registered only when GB_TEST_HOOK is on (404 otherwise). Lets a browser tester check what a game
// iframe fetched (read_network_requests does not see the iframe).
export const REQUEST_LOG_MAX = 500;
const ROUTE = '/api/_test/requests';

export interface LoggedRequest {
  seq: number;
  t: number;
  method: string;
  url: string;
  status: number;
}

export function registerRequestLog(app: FastifyInstance): void {
  const entries: LoggedRequest[] = [];
  let seq = 0;

  app.addHook('onResponse', async (req, reply) => {
    const url = req.raw.url ?? req.url;
    if (url.startsWith(ROUTE)) return;
    entries.push({ seq: ++seq, t: Date.now(), method: req.method, url, status: reply.statusCode });
    if (entries.length > REQUEST_LOG_MAX) entries.splice(0, entries.length - REQUEST_LOG_MAX);
  });

  // ?contains=<text> keeps urls containing it, ?since=<seq> keeps newer entries.
  app.get<{ Querystring: { contains?: string; since?: string } }>(ROUTE, async (req) => {
    const { contains, since } = req.query;
    const min = Number(since) || 0;
    const requests = entries.filter((e) => e.seq > min && (!contains || e.url.includes(contains)));
    return { total: seq, max: REQUEST_LOG_MAX, requests };
  });

  app.delete(ROUTE, async () => {
    entries.length = 0;
    return { ok: true, total: seq };
  });
}
