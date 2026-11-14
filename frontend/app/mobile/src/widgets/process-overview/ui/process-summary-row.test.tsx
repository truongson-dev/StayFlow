import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', () => ({
  Card: 'Card',
  ChevronRight: 'ChevronRight',
  Stack: 'Stack',
  Text: 'Text',
  XStack: 'XStack',
}));
vi.mock('@repo/entities/process-map', () => ({
  processStatusLabel: () => 'Chưa có kết quả',
  processSummaryActivity: () => null,
  processSummaryInsight: () => 'Phân tích chưa phản hồi',
}));
vi.mock('../../../shared/lib', () => ({
  mobileListCardFrame: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '$operationsBorderThemed',
    backgroundColor: '$surfaceWhiteThemed',
    shadowOffset: { width: 0, height: 3 },
    '$theme-dark': { shadowOpacity: 0, elevation: 0 },
  },
  useMobileText: () => ({
    message: (value: string) => value,
    t: (value: string) => value,
  }),
}));
vi.mock('../lib/process-status', () => ({
  summaryColors: () => ['$operationsInactiveSurfaceThemed', '$mobileTextSecondary'],
}));

import { ProcessSummaryRow } from './process-summary-row';

const process = {
  processId: 'process-check-in',
  processVersion: 2,
  name: 'Nhận phòng',
  status: null,
} as Parameters<typeof ProcessSummaryRow>[0]['process'];

it('wraps a standalone process in the shared raised mobile card frame', () => {
  const card = ProcessSummaryRow({ process, framed: true, onOpen: vi.fn() }) as ReactElement<{
    borderRadius: number;
    backgroundColor: string;
    shadowOffset: { width: number; height: number };
    overflow: string;
    '$theme-dark': { shadowOpacity: number; elevation: number };
  }>;

  expect(card.type).toBe('Card');
  expect(card.props).toMatchObject({
    borderRadius: 16,
    backgroundColor: '$surfaceWhiteThemed',
    shadowOffset: { width: 0, height: 3 },
    overflow: 'visible',
    '$theme-dark': { shadowOpacity: 0, elevation: 0 },
  });
});

it('keeps rows inside an existing shared surface unframed', () => {
  const row = ProcessSummaryRow({ process, onOpen: vi.fn() }) as ReactElement;

  expect(row.type).toBe('XStack');
});
