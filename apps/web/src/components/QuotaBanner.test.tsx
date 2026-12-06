import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/render';
import { QuotaBanner } from './QuotaBanner';

describe('QuotaBanner', () => {
  it('renders nothing while the companion is available', () => {
    const { container } = renderApp(<QuotaBanner paused={false} resumeAt={null} />);
    expect(container.querySelector('.quota-banner')).toBeNull();
  });

  it('shows a friendly message with the resume time', () => {
    const resume = new Date();
    resume.setHours(16, 30, 0, 0);
    const { container } = renderApp(<QuotaBanner paused resumeAt={resume.toISOString()} queued />);
    const banner = container.querySelector('.quota-banner');
    expect(banner).toHaveTextContent('Le compagnon se repose');
    expect(banner).toHaveTextContent('16 h 30');
    expect(banner).toHaveTextContent('continuer à jouer');
  });

  it('falls back to a message without time', () => {
    const { container } = renderApp(<QuotaBanner paused resumeAt={null} />);
    expect(container.querySelector('.quota-banner')).toHaveTextContent('se repose un moment');
  });
});
