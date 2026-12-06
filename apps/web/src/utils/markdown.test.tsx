import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

function html(source: string): string {
  const { container } = render(<div>{renderMarkdown(source)}</div>);
  return container.innerHTML;
}

describe('renderMarkdown', () => {
  it('renders bold, italics and inline code', () => {
    expect(html('**Comment on joue :** un *peu* de `code`')).toBe(
      '<div><p><strong>Comment on joue :</strong> un <em>peu</em> de <code>code</code></p></div>',
    );
  });

  it('renders bullet and numbered lists', () => {
    expect(html('- un\n- deux\n\n1. a\n2. b')).toBe(
      '<div><ul><li>un</li><li>deux</li></ul><ol><li>a</li><li>b</li></ol></div>',
    );
  });

  it('never creates elements from raw HTML', () => {
    const out = html('<img src=x onerror=alert(1)> <script>alert(1)</script>');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<script');
    expect(out).toContain('&lt;img');
  });

  it('shows links as plain text, without anchors', () => {
    const out = html('[clique](javascript:alert(1))');
    expect(out).not.toContain('<a');
    expect(out).not.toContain('javascript');
    expect(out).toContain('clique');
  });

  it('keeps snake_case words intact', () => {
    expect(html('my_var_name')).toBe('<div><p>my_var_name</p></div>');
  });

  it('passes plain text through a linker, also inside bold and code, but not code blocks', () => {
    const { container } = render(
      <div>
        {renderMarkdown('Le **bug** et `bug` ici\n\n```\nbug\n```', (text, key) => [
          <mark key={key}>{text.toUpperCase()}</mark>,
        ])}
      </div>,
    );
    expect(container.querySelector('strong mark')?.textContent).toBe('BUG');
    expect(container.querySelector('code mark')?.textContent).toBe('BUG');
    expect(container.querySelector('pre code')?.innerHTML).toBe('bug');
  });

  it('marks the paragraph that starts with the light bulb as a concept', () => {
    expect(html('Salut\n\n💡 Une idée')).toContain('<p class="concept">💡 Une idée</p>');
  });
});
