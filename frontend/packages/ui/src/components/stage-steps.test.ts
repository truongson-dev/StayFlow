import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StageSteps, UIProvider } from '../index';

const render = (current: number) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(StageSteps, { labels: ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt'], current }),
    ),
  );

describe('StageSteps', () => {
  it('marks only the waiting step as current and keeps every label', () => {
    const markup = render(2);
    expect(markup.match(/aria-current="step"/g)).toHaveLength(1);
    expect(markup).toContain('Bước 2: Agency duyệt');
    for (const label of ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt']) expect(markup).toContain(label);
  });
  it('has no current step once every step is done', () => {
    expect(render(4)).not.toContain('aria-current');
  });
  it('outlines a step that is not reached yet and fills only the done ones', () => {
    const markup = render(2);
    // One tick for step 1; steps 2 (waiting) and 3 (ahead) show their number.
    expect(markup.match(/<svg/g)).toHaveLength(1);
    expect(markup.match(/>3</g)).toHaveLength(1);
  });
  it('gives every step an equal column when the labels go below the markers', () => {
    const below = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(StageSteps, {
          labels: ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt'],
          current: 2,
          labelPlacement: 'below',
        }),
      ),
    );
    expect(below.match(/role="listitem"/g)).toHaveLength(3);
    for (const label of ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt']) expect(below).toContain(label);
  });
});
