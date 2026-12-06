import { join } from 'node:path';
import { readJson, writeJson } from '../util/fs';

interface SessionsFile {
  version: 1;
  projects: Record<string, { sessionId: string; updatedAt: string }>;
}

/** AI conversation (Agent SDK session) id per project, in data/state/sessions.json. */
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
    data.projects[projectId] = { sessionId, updatedAt: new Date().toISOString() };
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
