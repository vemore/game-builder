import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ConversationMessageSchema,
  type ConversationMessage,
  type ConversationPlan,
  type ConversationResponse,
} from '@game-builder/shared';
import { readJson, writeJson } from '../util/fs';
import { KeyedMutex } from '../util/keyed-mutex';

/** Oldest messages are dropped beyond this size, so the file stays small. */
export const MAX_CONVERSATION_MESSAGES = 400;
/** Longest text kept for one message. */
export const MAX_MESSAGE_CHARS = 20000;

interface ConversationFile {
  version: 1;
  advanced: boolean;
  messages: ConversationMessage[];
}

/** What the caller gives to append(): the id and the date are filled in. */
export type NewMessage = Omit<ConversationMessage, 'id' | 'createdAt'>;

/**
 * Conversation of each project (messages shown in the chat, advanced-mode switch), one JSON file
 * per project in data/state/conversations/. It lives outside the project's git repository on
 * purpose: going back to an earlier step must not rewrite what was said.
 */
export class ConversationStore {
  private readonly mutex = new KeyedMutex();

  constructor(private readonly stateDir: string) {}

  private path(projectId: string): string {
    return join(this.stateDir, 'conversations', `${projectId}.json`);
  }

  private async read(projectId: string): Promise<ConversationFile> {
    try {
      const raw = await readJson<Partial<ConversationFile>>(this.path(projectId));
      const messages: ConversationMessage[] = [];
      for (const m of Array.isArray(raw.messages) ? raw.messages : []) {
        const parsed = ConversationMessageSchema.safeParse(m);
        if (parsed.success) messages.push(parsed.data);
      }
      return { version: 1, advanced: raw.advanced === true, messages };
    } catch {
      return { version: 1, advanced: false, messages: [] };
    }
  }

  private edit<T>(projectId: string, fn: (file: ConversationFile) => T): Promise<T> {
    return this.mutex.run(projectId, async () => {
      const file = await this.read(projectId);
      const result = fn(file);
      if (file.messages.length > MAX_CONVERSATION_MESSAGES) {
        file.messages.splice(0, file.messages.length - MAX_CONVERSATION_MESSAGES);
      }
      await writeJson(this.path(projectId), file);
      return result;
    });
  }

  async get(projectId: string): Promise<ConversationResponse> {
    const file = await this.mutex.run(projectId, () => this.read(projectId));
    return { advanced: file.advanced, messages: file.messages };
  }

  async setAdvanced(projectId: string, advanced: boolean): Promise<void> {
    await this.edit(projectId, (file) => {
      file.advanced = advanced;
    });
  }

  async append(projectId: string, message: NewMessage): Promise<ConversationMessage> {
    const full: ConversationMessage = {
      ...message,
      text: message.text.slice(0, MAX_MESSAGE_CHARS),
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    await this.edit(projectId, (file) => {
      file.messages.push(full);
    });
    return full;
  }

  /** Change the status of the plan carried by a message. Returns false when there is none. */
  async setPlanStatus(
    projectId: string,
    messageId: string,
    status: ConversationPlan['status'],
  ): Promise<boolean> {
    return this.edit(projectId, (file) => {
      const message = file.messages.find((m) => m.id === messageId);
      if (!message?.plan) return false;
      message.plan = { ...message.plan, status };
      return true;
    });
  }

  async delete(projectId: string): Promise<void> {
    await this.mutex.run(projectId, () => rm(this.path(projectId), { force: true }));
  }
}
