import { describe, expect, it } from 'vitest';
import { renderPrompt } from '../src/agent/prompts';

describe('turn prompts carry the interface language (GB-058)', () => {
  for (const name of ['chat-turn', 'chat-turn-plan-approve', 'chat-turn-plan-continue']) {
    it(`${name} states the language`, () => {
      expect(renderPrompt(name, 'en', { message: 'x', plan: 'p' })).toContain(
        'Interface language: English',
      );
      expect(renderPrompt(name, 'fr', { message: 'x', plan: 'p' })).toContain(
        "Langue de l'interface : français",
      );
    });
  }
});
