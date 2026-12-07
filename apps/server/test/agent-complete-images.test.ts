import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: queryMock,
  createSdkMcpServer: () => ({}),
  tool: () => ({}),
}));

import { AssetIndex } from '../src/assets/asset-index';
import { ClaudeAgentRunner, imagePrompt } from '../src/agent/claude-agent-runner';
import { TemplateRegistry } from '../src/templates/template-registry';

async function* answer(text: string) {
  yield { type: 'assistant', message: { content: [{ type: 'text', text }] } };
  yield { type: 'result', subtype: 'success', is_error: false, result: text };
}

describe('ClaudeAgentRunner.complete with pictures', () => {
  let dir: string;
  let runner: ClaudeAgentRunner;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gb-runner-'));
    queryMock.mockReset();
    runner = new ClaudeAgentRunner({
      assets: new AssetIndex(dir),
      templates: new TemplateRegistry(dir),
      stateDir: dir,
      maxTurns: 3,
      model: 'agent-model',
      env: { CLAUDE_CODE_OAUTH_TOKEN: 'x' },
    });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('streams one user message with image blocks before the text', async () => {
    queryMock.mockImplementation(() => answer('{"ok":true}'));
    const result = await runner.complete({
      system: 'sys',
      prompt: 'what is this?',
      images: [{ mediaType: 'image/png', data: 'QUJD' }],
      model: 'vision-model',
      signal: new AbortController().signal,
      onSdkMessage: () => {},
    });
    expect(result).toMatchObject({ outcome: 'success', text: '{"ok":true}' });
    const arg = queryMock.mock.calls[0]![0] as {
      prompt: AsyncIterable<unknown>;
      options: Record<string, unknown>;
    };
    expect(typeof arg.prompt).not.toBe('string');
    expect(arg.options).toMatchObject({ maxTurns: 1, tools: [], model: 'vision-model' });
    const sent: unknown[] = [];
    for await (const m of arg.prompt) sent.push(m);
    expect(sent).toEqual([
      {
        type: 'user',
        parent_tool_use_id: null,
        message: {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } },
            { type: 'text', text: 'what is this?' },
          ],
        },
      },
    ]);
  });

  it('keeps a plain string prompt without pictures and the runner model by default', async () => {
    queryMock.mockImplementation(() => answer('hi'));
    await runner.complete({
      system: 'sys',
      prompt: 'plain',
      signal: new AbortController().signal,
      onSdkMessage: () => {},
    });
    const arg = queryMock.mock.calls[0]![0] as {
      prompt: unknown;
      options: Record<string, unknown>;
    };
    expect(arg.prompt).toBe('plain');
    expect(arg.options.model).toBe('agent-model');
  });

  it('imagePrompt yields exactly one message', async () => {
    const all = [];
    for await (const m of imagePrompt('t', [{ mediaType: 'image/png', data: 'A' }])) all.push(m);
    expect(all).toHaveLength(1);
  });
});
