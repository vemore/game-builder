#!/usr/bin/env node
// Secret scanner for a public repository. No dependencies.
//   node tools/scan-secrets.mjs            scan the staged diff (used by the pre-commit hook)
//   node tools/scan-secrets.mjs --all      scan every tracked file
// Exit code 1 when something looks like a secret.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  ['Anthropic API key', /sk-ant-[A-Za-z0-9_-]{16,}/],
  ['Claude OAuth token', /sk-ant-oat\d*-[A-Za-z0-9_-]{8,}|oat01-[A-Za-z0-9_-]{16,}/],
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|github_pat_[A-Za-z0-9_]{30,}/],
  ['Generic API key (sk-)', /\bsk-[A-Za-z0-9]{32,}\b/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['Bearer token', /\bBearer\s+[A-Za-z0-9._~+/-]{24,}={0,2}/],
  ['Token assignment', /\b(?:TOKEN|SECRET|PASSWORD|API_KEY)\s*=\s*[A-Za-z0-9._~+/-]{20,}\s*$/m],
  ['Personal home path', /\/home\/vemore\b/],
];

/** Lines that may legitimately match (documentation placeholders, test fixtures). */
const ALLOW = /placeholder|example|<[a-z-]+>|\.\.\.|xxxx|fake|dummy|test-fixture/i;
/** Files that define or exercise the patterns themselves. */
const SKIP_FILES = new Set(['tools/scan-secrets.mjs', 'package-lock.json']);

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

const all = process.argv.includes('--all');
const findings = [];

function scanLine(file, lineNo, line) {
  if (ALLOW.test(line)) return;
  for (const [name, re] of PATTERNS) {
    if (re.test(line)) findings.push(`${file}:${lineNo}: ${name}`);
  }
}

if (all) {
  for (const file of git(['ls-files', '-z']).split('\0').filter(Boolean)) {
    if (SKIP_FILES.has(file)) continue;
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\0')) continue; // binary
    text.split('\n').forEach((line, i) => scanLine(file, i + 1, line));
  }
} else {
  const diff = git(['diff', '--cached', '--no-color', '-U0', '--diff-filter=ACMR']);
  let file = '';
  let lineNo = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ b/')) file = line.slice(6);
    else if (line.startsWith('@@')) lineNo = Number(/\+(\d+)/.exec(line)?.[1] ?? 0) - 1;
    else if (line.startsWith('+') && !line.startsWith('+++')) {
      lineNo++;
      if (!SKIP_FILES.has(file)) scanLine(file, lineNo, line.slice(1));
    }
  }
  const names = git(['diff', '--cached', '--name-only', '-z']).split('\0').filter(Boolean);
  for (const n of names) {
    if (/(^|\/)\.env(\..*)?$/.test(n) && !n.endsWith('.example'))
      findings.push(`${n}: env file staged`);
    if (/\.(pem|key|p12|pfx)$/.test(n) || /(^|\/)id_(rsa|ed25519)/.test(n))
      findings.push(`${n}: key file staged`);
  }
}

if (findings.length) {
  console.error('Possible secrets found, commit blocked:');
  for (const f of findings) console.error(`  ${f}`);
  console.error(
    'Fix the file or, for a false positive, reword the line (placeholders are allowed).',
  );
  process.exit(1);
}
console.log(all ? 'No secrets found in tracked files.' : 'No secrets found in the staged diff.');
