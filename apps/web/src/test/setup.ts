import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { testLearningStore } from './render';

afterEach(() => {
  cleanup();
  testLearningStore.reset();
});
