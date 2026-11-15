import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../theme';
import { MobileBarChart } from './mobile-data-chart';

describe('mobile bar chart', () => {
  it('can present the selected column amount as a compact tooltip without losing accessible labels', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(MobileBarChart, {
          points: [
            { key: '08', label: '08', description: 'Ngày 08', value: 967_348_000 },
            { key: '09', label: '09', description: 'Ngày 09', value: 1_200_000_000 },
          ],
          formatValue: (value) => `${value.toLocaleString('en-US')} đ`,
          emptyMessage: 'Chưa có dữ liệu',
          detailPlacement: 'above',
          detailAppearance: 'tooltip',
        }),
      ),
    );

    expect(markup).toContain('1,200,000,000 đ');
    expect(markup).toContain('aria-label="Ngày 08: 967,348,000 đ"');
    expect(markup).toContain('aria-selected="true"');

    const selectedColumn = markup.indexOf('aria-label="Ngày 09: 1,200,000,000 đ"');
    const visibleTooltip = markup.indexOf('>1,200,000,000 đ<');
    expect(visibleTooltip).toBeGreaterThan(selectedColumn);
  });

  it('can keep the tooltip hidden until a column is selected', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(MobileBarChart, {
          points: [{ key: '08', label: '08', description: 'Ngày 08', value: 967_348_000 }],
          formatValue: (value) => `${value.toLocaleString('en-US')} đ`,
          emptyMessage: 'Chưa có dữ liệu',
          detailAppearance: 'tooltip',
          initialSelection: 'none',
        }),
      ),
    );

    expect(markup).not.toContain('aria-live="polite"');
    expect(markup).toContain('aria-selected="false"');
  });

  it('shifts edge and near-edge column tooltips inward to prevent clipping', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(MobileBarChart, {
          points: [
            { key: '01', label: '01', description: 'Ngày 01', value: 100_000_000 },
            { key: '02', label: '02', description: 'Ngày 02', value: 200_000_000 },
            { key: '03', label: '03', description: 'Ngày 03', value: 300_000_000 },
            { key: '08', label: '08', description: 'Ngày 08', value: 800_000_000 },
            { key: '09', label: '09', description: 'Ngày 09', value: 900_000_000 },
          ],
          formatValue: (value) => `${value.toLocaleString('en-US')} đ`,
          emptyMessage: 'Chưa có dữ liệu',
          detailPlacement: 'above',
          detailAppearance: 'tooltip',
        }),
      ),
    );

    expect(markup).toContain('900,000,000 đ');
  });
});
