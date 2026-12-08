import { join } from 'node:path';
import { readJson, writeJson } from '../util/fs';
import type { DiscardNote } from './types';

interface SessionEntry {
  sessionId: string;
  updatedAt: string;
  /** GB-086: the last AI changes were discarded and the AI was not told yet. */
  discarded?: DiscardNote & { at: string };
}

interface SessionsFile {
  version: 1;
  projects: Record<string, SessionEntry>;
}

/**
 * AI conversation (Agent SDK session) id per project, in data/state/sessions.json, with the note
 * that its last changes were discarded (GB-086). The note belongs to the session: it survives
 * `set` (the AI session goes on) and disappears with `reset` (a new session has no memory of the
 * discarded files).
 */
export class SessionStore {
  private cache: SessionsFile | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly stateDir: string) {}

  private get path(): string {
    return join(this.stateDir, 'sessions.json');
  }

  private async load(): Promise<SessionsFile> {
    if (this.cache) return this.cache;
    try {
      const raw = await readJson<SessionsFile>(this.path);
      this.cache = raw && raw.projects ? raw : { version: 1, projects: {} };
    } catch {
      this.cache = { version: 1, projects: {} };
    }
    return this.cache;
  }

  async get(projectId: string): Promise<string | null> {
    return (await this.load()).projects[projectId]?.sessionId ?? null;
  }

  async set(projectId: string, sessionId: string): Promise<void> {
    const data = await this.load();
    const discarded = data.projects[projectId]?.discarded;
    data.projects[projectId] = {
      sessionId,
      updatedAt: new Date().toISOString(),
      ...(discarded && { discarded }),
    };
    await this.save();
  }

  /** The pending "your changes were discarded" note of the project, if any. */
  async getDiscard(projectId: string): Promise<DiscardNote | null> {
    const entry = (await this.load()).projects[projectId]?.discarded;
    if (!entry) return null;
    return { reason: entry.reason, ...(entry.problems && { problems: entry.problems }) };
  }

  /**
   * Remember that the AI changes were discarded. Without a session there is no AI memory to
   * correct, so nothing is stored (returns false).
   */
  async setDiscard(projectId: string, note: DiscardNote): Promise<boolean> {
    const entry = (await this.load()).projects[projectId];
    if (!entry) return false;
    entry.discarded = {
      reason: note.reason,
      ...(note.problems && { problems: note.problems }),
      at: new Date().toISOString(),
    };
    await this.save();
    return true;
  }

  async clearDiscard(projectId: string): Promise<void> {
    const entry = (await this.load()).projects[projectId];
    if (!entry?.discarded) return;
    delete entry.discarded;
    await this.save();
  }

  async reset(projectId: string): Promise<void> {
    const data = await this.load();
    if (!(projectId in data.projects)) return;
    delete data.projects[projectId];
    await this.save();
  }

  private save(): Promise<void> {
    const snapshot = structuredClone(this.cache);
    this.writing = this.writing.then(() => writeJson(this.path, snapshot)).catch(() => undefined);
    return this.writing;
  }
}
