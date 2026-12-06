import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

export const DIALOG_MCP_SERVER = 'dialog';
export const PROPOSE_PLAN_TOOL = `mcp__${DIALOG_MCP_SERVER}__propose_plan`;
export const OFFER_CHOICES_TOOL = `mcp__${DIALOG_MCP_SERVER}__offer_choices`;
/** Both tools end the AI's turn: it waits for the child's answer. Only offered in advanced mode. */
export const DIALOG_TOOLS = [PROPOSE_PLAN_TOOL, OFFER_CHOICES_TOOL];

export interface DialogCallbacks {
  onPlan(plan: { title?: string; items: string[] }): void;
  onChoices(choices: string[]): void;
}

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

/**
 * In-process MCP server of the advanced mode (GB-005): the AI proposes a plan the child validates
 * or asks a question with ready-made answers. Neither tool touches a file; the studio shows what
 * they receive and the AI stops until the child answers.
 */
export function createDialogMcpServer(callbacks: DialogCallbacks) {
  const plan = tool(
    'propose_plan',
    'Show the child a short plan (3 to 6 points) for an important request, and wait for them to ' +
      'validate, modify or refuse it. Do not change any file in the same turn. Write the points ' +
      'in the language of the conversation, for a young creator, one concrete action each.',
    {
      items: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
      title: z.string().trim().max(100).optional().describe('Optional short title of the plan'),
    },
    async (args) => {
      callbacks.onPlan({ items: args.items, ...(args.title && { title: args.title }) });
      return text(
        'The plan is shown to the child, who will validate, modify or refuse it. Stop here: ' +
          'write nothing more and do not modify any file.',
      );
    },
  );

  const choices = tool(
    'offer_choices',
    'Show the child 2 to 4 short ready-made answers (buttons) to the question you just asked in ' +
      'your message. They can also answer freely. Do not change any file in the same turn.',
    { choices: z.array(z.string().trim().min(1).max(120)).min(2).max(4) },
    async (args) => {
      callbacks.onChoices(args.choices);
      return text(
        'The answers are shown as buttons. Stop here: write nothing more and do not modify any ' +
          'file until the child answers.',
      );
    },
  );

  return createSdkMcpServer({ name: DIALOG_MCP_SERVER, version: '1.0.0', tools: [plan, choices] });
}
