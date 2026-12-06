import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkToolCall } from '../src/agent/path-guard';

const root = mkdtempSync(join(tmpdir(), 'gb-guard-'));
const game = join(root, 'game');
mkdirSync(join(game, 'src'), { recursive: true });
mkdirSync(join(game, 'uploads'), { recursive: true });
writeFileSync(join(root, 'project.json'), '{}');
symlinkSync(root, join(game, 'escape'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('checkToolCall', () => {
  it('allows file tools inside the game folder', () => {
    expect(checkToolCall('Read', { file_path: join(game, 'src', 'main.js') }, game)).toBeNull();
    expect(checkToolCall('Edit', { file_path: 'src/main.js' }, game)).toBeNull();
    expect(
      checkToolCall('Write', { file_path: join(game, 'src', 'new-file.js') }, game),
    ).toBeNull();
    expect(checkToolCall('Read', { file_path: 'uploads/hero.png' }, game)).toBeNull();
    expect(checkToolCall('Glob', { pattern: 'src/**/*.js' }, game)).toBeNull();
    expect(checkToolCall('Grep', { pattern: '../weird regex', path: 'src' }, game)).toBeNull();
    expect(checkToolCall('mcp__assets__search_assets', { query: 'coin' }, game)).toBeNull();
  });

  it('refuses paths outside the game folder, symlink escapes and writes to uploads', () => {
    expect(checkToolCall('Read', { file_path: '/etc/passwd' }, game)).not.toBeNull();
    expect(checkToolCall('Read', { file_path: '../project.json' }, game)).not.toBeNull();
    expect(checkToolCall('Read', { file_path: 'escape/project.json' }, game)).not.toBeNull();
    expect(checkToolCall('Write', { file_path: 'uploads/hero.png' }, game)).not.toBeNull();
    expect(
      checkToolCall('Edit', { file_path: join(game, 'uploads', 'x.png') }, game),
    ).not.toBeNull();
    expect(checkToolCall('Glob', { pattern: '/etc/*' }, game)).not.toBeNull();
    expect(checkToolCall('Glob', { pattern: '../**' }, game)).not.toBeNull();
    expect(checkToolCall('Grep', { pattern: 'x', path: '/home' }, game)).not.toBeNull();
  });

  it('refuses home and variable expansions', () => {
    expect(checkToolCall('Read', { file_path: '~/.ssh/id_rsa' }, game)).not.toBeNull();
    expect(checkToolCall('Read', { file_path: '~/x' }, game)).not.toBeNull();
    expect(checkToolCall('Read', { file_path: '$HOME/.env' }, game)).not.toBeNull();
    expect(checkToolCall('Write', { file_path: '%USERPROFILE%/x' }, game)).not.toBeNull();
    expect(checkToolCall('Glob', { pattern: '*', path: '~' }, game)).not.toBeNull();
    expect(checkToolCall('Grep', { pattern: 'x', path: '~/.ssh' }, game)).not.toBeNull();
    expect(checkToolCall('Glob', { pattern: '~/*' }, game)).not.toBeNull();
  });

  it('refuses hidden files and folders such as .git', () => {
    expect(checkToolCall('Write', { file_path: '.git/config' }, game)).not.toBeNull();
    expect(checkToolCall('Write', { file_path: '.git/hooks/pre-commit' }, game)).not.toBeNull();
    expect(checkToolCall('Write', { file_path: '.gitignore' }, game)).not.toBeNull();
    expect(checkToolCall('Edit', { file_path: join(game, '.gitattributes') }, game)).not.toBeNull();
    expect(checkToolCall('Read', { file_path: 'src/.secret' }, game)).not.toBeNull();
    expect(checkToolCall('Grep', { pattern: 'x', path: '.git' }, game)).not.toBeNull();
    expect(checkToolCall('Glob', { pattern: '.git/**' }, game)).not.toBeNull();
  });

  it('refuses tools that are not allowed', () => {
    expect(checkToolCall('Bash', { command: 'ls' }, game)).not.toBeNull();
    expect(checkToolCall('WebFetch', { url: 'https://example.com' }, game)).not.toBeNull();
    expect(checkToolCall('mcp__other__tool', {}, game)).not.toBeNull();
  });
});
