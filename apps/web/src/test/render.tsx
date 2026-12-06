import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { i18n } from '../i18n';
import { GlossaryProvider } from '../learning';
import { createLearningStore } from '../learning/store';

/** In-memory progress store shared by the tests of a file (reset after each test, see setup.ts). */
export const testLearningStore = createLearningStore(null);

function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <ToastProvider>
          <GlossaryProvider store={testLearningStore}>{children}</GlossaryProvider>
        </ToastProvider>
      </MemoryRouter>
    </I18nextProvider>
  );
}

/** Render inside i18n + router + toast providers. */
export function renderApp(ui: ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: Providers, ...options });
}
