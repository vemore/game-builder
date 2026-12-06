import type { FastifyReply } from 'fastify';

export interface SseStream {
  send(event: string, data: unknown): void;
  close(): void;
  readonly closed: boolean;
  /** Called once when the client goes away (not when we close the stream ourselves). */
  onClientClose(fn: () => void): void;
}

const PING_MS = 15_000;

/**
 * Take over the raw response and stream Server-Sent Events:
 *   event: <type>\ndata: <json>\n\n
 * plus a `: ping` comment every 15 s (keeps proxies and the browser from timing out).
 */
export function openSse(reply: FastifyReply, pingMs = PING_MS): SseStream {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(': connected\n\n');

  let closed = false;
  let closingOurselves = false;
  const clientCloseHandlers: (() => void)[] = [];

  const ping = setInterval(() => {
    if (!closed) res.write(': ping\n\n');
  }, pingMs);
  ping.unref?.();

  res.on('close', () => {
    closed = true;
    clearInterval(ping);
    if (!closingOurselves) for (const fn of clientCloseHandlers) fn();
  });

  return {
    get closed() {
      return closed;
    },
    send(event, data) {
      if (closed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      if (closed) return;
      closingOurselves = true;
      clearInterval(ping);
      res.end();
    },
    onClientClose(fn) {
      clientCloseHandlers.push(fn);
    },
  };
}
