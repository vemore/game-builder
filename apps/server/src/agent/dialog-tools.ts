import {
  createSdkMcpServer,
  tool,
  type SdkMcpToolDefinition,
} from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

export const DIALOG_MCP_SERVER = 'dialog';
export const PROPOSE_PLAN_TOOL = `mcp__${DIALOG_MCP_SERVER}__propose_plan`;
export const OFFER_CHOICES_TOOL = `mcp__${DIALOG_MCP_SERVER}__offer_choices`;
export const REPORT_PLAN_STATUS_TOOL = `mcp__${DIALOG_MCP_SERVER}__report_plan_status`;
/** Both tools end the AI's turn: it waits for the child's answer. Only offered in advanced mode. */
export const DIALOG_TOOLS = [PROPOSE_PLAN_TOOL, OFFER_CHOICES_TOOL, REPORT_PLAN_STATUS_TOOL];

/** One reported plan point: `point` is the 1-based number shown in the plan. */
export interface PlanPointStatus {
  point: number;
  done: boolean;
  reason?: string;
}

/**
 * Line the reported points up with the plan points the turn carried out. A point the AI did not
 * mention counts as not done; the points beyond the plan are ignored.
 */
export function alignPlanReport(
  items: readonly string[],
  points: readonly PlanPointStatus[],
): { text: string; done: boolean; reason?: string }[] {
  return items.slice(0, 10).map((text, i) => {
    const reported = points.find((p) => p.point === i + 1);
    return {
      text,
      done: reported?.done === true,
      ...(reported && !reported.done && reported.reason && { reason: reported.reason }),
    };
  });
}

export interface DialogCallbacks {
  onPlan(plan: { title?: string; items: string[] }): void;
  onChoices(choices: string[]): void;
  /**
   * Only given on a turn that carries out a plan (GB-011): registers `report_plan_status`, which
   * does not end the turn.
   */
  onPlanStatus?(points: PlanPointStatus[]): void;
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools: SdkMcpToolDefinition<any>[] = [plan, choices];
  const { onPlanStatus } = callbacks;
  if (onPlanStatus) {
    tools.push(
      tool(
        'report_plan_status',
        'Once you finished carrying out the validated plan, report the status of EVERY plan ' +
          'point, honestly: done, or not done with a short reason. Call it once, after your last ' +
          'file change, then write your final answer. It does not end your turn. Write each ' +
          'reason in the language of the conversation, for a young creator.',
        {
          points: z
            .array(
              z.object({
                point: z
                  .number()
                  .int()
                  .min(1)
                  .max(10)
                  .describe('Number of the plan point (1 = first)'),
                done: z.boolean(),
                reason: z
                  .string()
                  .trim()
                  .max(300)
                  .optional()
                  .describe('Why the point is not done (leave out when it is done)'),
              }),
            )
            .min(1)
            .max(10),
        },
        async (args) => {
          onPlanStatus(
            args.points.map((p) => ({
              point: p.point,
              done: p.done,
              ...(!p.done && p.reason && { reason: p.reason }),
            })),
          );
          return text(
            'The status of each point is shown to the child. Now write your final answer.',
          );
        },
      ),
    );
  }

  return createSdkMcpServer({ name: DIALOG_MCP_SERVER, version: '1.0.0', tools });
}
