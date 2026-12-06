import type { ReactNode } from 'react';
import { CONCEPT_MARK } from '../learning/concepts';

/**
 * Minimal, safe Markdown renderer for the chat. It builds React elements only (never HTML
 * strings), supports paragraphs, headings (shown as bold lines), bullet / numbered lists,
 * code blocks, **bold**, *italics* and `inline code`. Raw HTML stays literal text and links are
 * shown as plain text: no element created here can run script or navigate.
 */

const INLINE =
  /`([^`\n]+)`|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|\*([^*\s][^*\n]*?)\*|(?<![\p{L}\p{N}_])_([^_\s][^_\n]*?)_(?![\p{L}\p{N}_])|\[([^\]\n]+)\]\([^)\n]*\)/gu;

/** Turns a plain piece of text into nodes (the chat uses it to underline glossary words). */
export type TextLinker = (text: string, key: string) => ReactNode[];

export function renderInline(text: string, keyPrefix = 'i', link?: TextLinker): ReactNode[] {
  const out: ReactNode[] = [];
  const plain = (slice: string, key: string) => (link ? link(slice, key) : [slice]);
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const index = m.index ?? 0;
    if (index > last) out.push(...plain(text.slice(last, index), `${keyPrefix}-t${n}`));
    const key = `${keyPrefix}-${n++}`;
    if (m[1] !== undefined) out.push(<code key={key}>{plain(m[1], key)}</code>);
    else if (m[2] !== undefined || m[3] !== undefined)
      out.push(<strong key={key}>{renderInline(m[2] ?? m[3] ?? '', key, link)}</strong>);
    else if (m[4] !== undefined || m[5] !== undefined)
      out.push(<em key={key}>{renderInline(m[4] ?? m[5] ?? '', key, link)}</em>);
    else if (m[6] !== undefined) out.push(...plain(m[6], key));
    last = index + m[0].length;
  }
  if (last < text.length) out.push(...plain(text.slice(last), `${keyPrefix}-t${n}`));
  return out;
}

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'heading'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'code'; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i] ?? '')) code.push(lines[i++] ?? '');
      i++;
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', text: heading[1] ?? '' });
      i++;
      continue;
    }
    const listRe = BULLET.test(line) ? BULLET : ORDERED.test(line) ? ORDERED : null;
    if (listRe) {
      const items: string[] = [];
      while (i < lines.length && listRe.test(lines[i] ?? '')) {
        items.push(listRe.exec(lines[i] ?? '')?.[1] ?? '');
        i++;
      }
      blocks.push({ kind: listRe === BULLET ? 'ul' : 'ol', items });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !BULLET.test(lines[i] ?? '') &&
      !ORDERED.test(lines[i] ?? '') &&
      !HEADING.test(lines[i] ?? '') &&
      !/^\s*```/.test(lines[i] ?? '')
    ) {
      para.push(lines[i++] ?? '');
    }
    blocks.push({ kind: 'p', lines: para });
  }
  return blocks;
}

export function renderMarkdown(source: string, link?: TextLinker): ReactNode[] {
  return parseBlocks(source).map((block, b) => {
    const key = `b${b}`;
    switch (block.kind) {
      case 'heading':
        return (
          <p key={key}>
            <strong>{renderInline(block.text, key, link)}</strong>
          </p>
        );
      case 'ul':
      case 'ol': {
        const Tag = block.kind;
        return (
          <Tag key={key}>
            {block.items.map((item, k) => (
              <li key={k}>{renderInline(item, `${key}-${k}`, link)}</li>
            ))}
          </Tag>
        );
      }
      case 'code':
        return (
          <pre key={key}>
            <code>{block.text}</code>
          </pre>
        );
      case 'p':
        return (
          <p
            key={key}
            className={block.lines[0]?.trimStart().startsWith(CONCEPT_MARK) ? 'concept' : undefined}
          >
            {block.lines.flatMap((line, k) => [
              ...(k > 0 ? [<br key={`${key}-br${k}`} />] : []),
              ...renderInline(line, `${key}-${k}`, link),
            ])}
          </p>
        );
    }
  });
}
