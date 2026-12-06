// WCAG AA (GB-001): the description of a choice card must reach 4.5:1 on every background a card
// can have (normal, hovered, selected) and the placeholder text of fields on white.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, 'styles', 'app.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`token --${name} not found`);
  return match[1]!;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Declarations of the first rule that has exactly this selector. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`rule ${selector} not found`);
  return match[1]!;
}

describe('card readability', () => {
  const explain = rule('.choice__explain');

  it('writes descriptions at 16 px or more', () => {
    const size = /font-size:\s*([\d.]+)rem/.exec(explain);
    expect(Number(size?.[1])).toBeGreaterThanOrEqual(1);
  });

  it('keeps descriptions at 4.5:1 or better on every card background', () => {
    const color = /color:\s*var\(--([\w-]+)\)/.exec(explain)?.[1];
    expect(color).toBeDefined();
    const ink = token(color!);
    const backgrounds = [
      '#ffffff',
      token('paper-2'), // hovered card
      /#d9fbee/i.exec(rule('.choice.is-selected'))![0], // selected card
    ];
    for (const bg of backgrounds) expect(contrast(ink, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('draws placeholders darker than 4.5:1 on white', () => {
    const color = /color:\s*(#[0-9a-fA-F]{6})/.exec(rule('::placeholder'))![1]!;
    expect(contrast(color, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('gives the card preview a dark background and at least 160 px of height', () => {
    const art = rule('.choice__art');
    expect(art).toMatch(/min-height:\s*160px/);
    expect(art).toMatch(/aspect-ratio:\s*16\s*\/\s*9/);
    expect(art).toMatch(/background:\s*var\(--screen\)/);
  });
});
