import { describe, expect, it } from 'vitest';
import { SseParser } from './sse';

describe('SseParser', () => {
  it('parses complete frames and ignores comments', () => {
    const parser = new SseParser();
    const frames = parser.push(': ping\n\nevent: text\ndata: {"type":"text","delta":"Salut"}\n\n');
    expect(frames).toEqual([{ event: 'text', data: '{"type":"text","delta":"Salut"}' }]);
  });

  it('keeps an incomplete frame until the rest arrives', () => {
    const parser = new SseParser();
    expect(parser.push('event: done\ndata: {"ty')).toEqual([]);
    expect(parser.push('pe":"done"}\n\n')).toEqual([{ event: 'done', data: '{"type":"done"}' }]);
  });

  it('handles CRLF and multi-line data', () => {
    const parser = new SseParser();
    const frames = parser.push('event: x\r\ndata: a\r\ndata: b\r\n\r\n');
    expect(frames).toEqual([{ event: 'x', data: 'a\nb' }]);
  });
});
