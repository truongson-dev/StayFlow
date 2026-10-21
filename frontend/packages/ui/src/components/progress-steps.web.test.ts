import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Clock } from '../icons';
import { ProgressSteps } from './progress-steps.web';

beforeAll(() => vi.stubGlobal('React', React));
afterAll(() => vi.unstubAllGlobals());
vi.mock('tamagui', () => {
  const box = ({
    children,
    role,
    'aria-current': current,
    'aria-label': label,
  }: {
    children: React.ReactNode;
    role?: string;
    'aria-current'?: string;
    'aria-label'?: string;
  }) => createElement('div', { role, 'aria-current': current, 'aria-label': label }, children);
  return { Text: box, XStack: box, YStack: box };
});
vi.mock('../icons', () => ({ Clock: () => null }));
vi.mock('./activity-indicator.web', () => ({
  ActivityIndicator: ({ children }: { children: React.ReactNode }) =>
    createElement('span', { 'data-active-motion': true }, children),
}));
it('announces and animates only the current workflow milestone', () => {
  const html = renderToStaticMarkup(
    createElement(ProgressSteps, {
      label: 'Progress',
      steps: [
        { id: 'sent', label: 'Sent', icon: Clock, tone: 'done' },
        { id: 'processing', label: 'Processing', icon: Clock, tone: 'current' },
        { id: 'complete', label: 'Complete', icon: Clock, tone: 'upcoming' },
      ],
    }),
  );
  expect(html.match(/aria-current="step"/g)).toHaveLength(1);
  expect(html.match(/data-active-motion/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Progress"');
});
it('keeps a terminal current milestone static', () => {
  const html = renderToStaticMarkup(
    createElement(ProgressSteps, {
      label: 'Progress',
      steps: [{ id: 'complete', label: 'Complete', icon: Clock, tone: 'current', animate: false }],
    }),
  );
  expect(html).toContain('aria-current="step"');
  expect(html).not.toContain('data-active-motion');
});
