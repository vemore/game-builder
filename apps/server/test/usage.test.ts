import { describe, expect, it } from 'vitest';
import { usageOfResult } from '../src/agent/types';

describe('usageOfResult', () => {
  it('reads the token figures of an SDK result message', () => {
    expect(
      usageOfResult({
        type: 'result',
        num_turns: 4,
        total_cost_usd: 0.12,
        usage: {
          input_tokens: 10,
          output_tokens: 20,
          cache_read_input_tokens: 300,
          cache_creation_input_tokens: 40,
        },
      }),
    ).toEqual({
      inputTokens: 10,
      outputTokens: 20,
      cacheReadTokens: 300,
      cacheCreationTokens: 40,
      numTurns: 4,
      costUsd: 0.12,
    });
  });

  it('returns undefined without usage', () => {
    expect(usageOfResult({ type: 'result' })).toBeUndefined();
    expect(usageOfResult(null)).toBeUndefined();
  });
});
