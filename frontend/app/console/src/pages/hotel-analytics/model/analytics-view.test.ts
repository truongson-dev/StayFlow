import { describe, expect, it } from 'vitest';
import type { AnalyticsFormat } from './analytics-copy';
import { bucketGroups, cashChartCopy, heatmapRows, sharePoints } from './analytics-view';

const format: AnalyticsFormat = {
  intl: 'vi',
  t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
  money: (amount) => `${amount} đ`,
  methods: { BANK_TRANSFER: 'Chuyển khoản' },
};
const names = { income: 'Tiền vào', expense: 'Tiền ra' };
const zone = 'Asia/Ho_Chi_Minh';

describe('analytics view', () => {
  it('turns shares into percent bars in the backend order, never recomputing a figure', () => {
    expect(
      sharePoints(
        'nationality',
        [
          { key: 'VN', count: 7, percent: 70, label: null },
          { key: 'OTHER', count: 3, percent: 30, label: null },
        ],
        format,
      ),
    ).toEqual([
      { key: 'VN', label: 'Việt Nam', value: 70 },
      { key: 'OTHER', label: 'Khác', value: 30 },
    ]);
  });

  it('labels an hourly bar with the hotel clock hour and names the hour it covers', () => {
    expect(
      bucketGroups(
        'HOUR',
        [{ from: '2026-11-01T11:00:00Z', until: '2026-11-01T12:00:00Z', income: 300, expense: 120 }],
        format,
        names,
        zone,
      ),
    ).toEqual([
      {
        key: '2026-11-01T11:00:00Z',
        label: '18:00',
        detail: '01/11 18:00 – 19:00: tiền vào 300 đ, tiền ra 120 đ',
        values: { income: 300, expense: 120 },
      },
    ]);
  });

  it('labels a daily bar with its hotel date, even when the instant is the evening before in UTC', () => {
    expect(
      bucketGroups(
        'DAY',
        [{ from: '2026-10-31T17:00:00Z', until: '2026-11-01T17:00:00Z', income: 5, expense: 0 }],
        format,
        names,
        zone,
      ).map((group) => [group.label, group.detail]),
    ).toEqual([['01/11', '01/11: tiền vào 5 đ, tiền ra 0 đ']]);
  });

  it('numbers the weeks and puts their first and last dates in the hover text', () => {
    expect(
      bucketGroups(
        'WEEK',
        [{ from: '2026-10-04T17:00:00Z', until: '2026-10-11T17:00:00Z', income: 300, expense: 120 }],
        format,
        names,
        zone,
      ),
    ).toEqual([
      {
        key: '2026-10-04T17:00:00Z',
        label: '1',
        detail: '05/10 – 11/10: tiền vào 300 đ, tiền ra 120 đ',
        values: { income: 300, expense: 120 },
      },
    ]);
  });

  it('calls the cash chart by what one bar stands for', () => {
    expect(cashChartCopy('HOUR', format.t)).toEqual({
      title: 'Tiền vào và tiền ra theo giờ',
      meta: 'Mỗi cột là một giờ',
    });
    expect(cashChartCopy('DAY', format.t).meta).toBe('Mỗi cột là một ngày');
    expect(cashChartCopy('WEEK', format.t).title).toBe('Tiền vào và tiền ra theo tuần');
  });

  it('labels each heatmap row with its month and year and keeps unknown cells empty', () => {
    expect(heatmapRows([{ month: '2026-10', cells: [10, null, 30, 40, 50, 60, 70] }], format)).toEqual([
      { key: '2026-10', label: 'Tháng 10/2026', cells: [10, null, 30, 40, 50, 60, 70] },
    ]);
  });
});
