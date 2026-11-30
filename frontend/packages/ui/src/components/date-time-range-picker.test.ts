import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DateTimeRangePicker, UIProvider } from '../index';

const render = (props: Partial<Parameters<typeof DateTimeRangePicker>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(DateTimeRangePicker, {
        label: 'Khoảng thời gian',
        text: '01/11/2026 00:00 → 10/11/2026 23:59',
        value: { start: '2026-11-01', startTime: '00:00', end: '2026-11-10', endTime: '23:59' },
        onApply: () => undefined,
        ...props,
      }),
    ),
  );

describe('DateTimeRangePicker', () => {
  it('shows the range the caller worded on one named trigger and keeps the popover closed', () => {
    const markup = render();
    expect(markup).toContain('01/11/2026 00:00 → 10/11/2026 23:59');
    expect(markup).toContain('aria-label="Khoảng thời gian: 01/11/2026 00:00 → 10/11/2026 23:59"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain('Áp dụng');
  });

  it('marks the trigger invalid only when the caller says the range was refused', () => {
    expect(render()).not.toContain('aria-invalid');
    expect(render({ invalid: true })).toContain('aria-invalid="true"');
  });
});
