import type { ChatEvent } from '@game-builder/shared';
import { describe, expect, it, vi } from 'vitest';
import { readSseBody } from './client';
import { StreamCutError } from './errors';

const encoder = new TextEncoder();

/** A response whose body yields `chunks`, then ends or fails with `error`. */
function responseOf(chunks: string[], error?: unknown): Response {
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[i++];
      if (chunk !== undefined) controller.enqueue(encoder.encode(chunk));
      else if (error) controller.error(error);
      else controller.close();
    },
  });
  return new Response(body);
}

const frame = (event: ChatEvent) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

describe('readSseBody', () => {
  it('passes the events on and reports every chunk, pings included', async () => {
    const onEvent = vi.fn();
    const onBytes = vi.fn();
    await readSseBody(
      responseOf([': ping\n\n', frame({ type: 'text', delta: 'Salut' }), ': ping\n\n']),
      onEvent,
      onBytes,
    );
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({ type: 'text', delta: 'Salut' });
    expect(onBytes).toHaveBeenCalledTimes(3);
  });

  it('throws a StreamCutError when the connection breaks while reading', async () => {
    const onEvent = vi.fn();
    const read = readSseBody(
      responseOf([frame({ type: 'text', delta: 'Salut' })], new TypeError('network error')),
      onEvent,
    );
    await expect(read).rejects.toBeInstanceOf(StreamCutError);
    expect(onEvent).toHaveBeenCalledWith({ type: 'text', delta: 'Salut' });
  });

  it('keeps an abort as an abort', async () => {
    const read = readSseBody(
      responseOf([], new DOMException('aborted', 'AbortError')),
      () => undefined,
    );
    await expect(read).rejects.toMatchObject({ name: 'AbortError' });
  });
});
