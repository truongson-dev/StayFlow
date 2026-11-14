import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Staff } from '@repo/entities/staff';
import type { HttpClient } from '@repo/shared/api';

const hooks = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));
const queryState = vi.hoisted(() => ({
  index: 0,
  activities: [
    {
      id: 'activity-1',
      accommodationId: 'hotel',
      staffId: 'staff-1',
      workShiftId: null,
      action: 'updated',
      targetType: 'staff',
      targetId: 'staff-1',
      details: {},
      occurredAt: '2026-11-15T02:30:00Z',
    },
  ],
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [
      hooks.values[index],
      (value: unknown) => {
        hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => {
    const index = queryState.index++;
    return index === 0
      ? {
          data: { permissionCodes: ['staff.read', 'task.read'] },
          isPending: false,
          isError: false,
        }
      : {
          data: { items: queryState.activities },
          isPending: false,
          isError: false,
          refetch: vi.fn(),
        };
  },
  useMutation: () => ({
    isPending: false,
    isError: false,
    isSuccess: false,
    reset: vi.fn(),
    mutate: vi.fn(),
  }),
}));
vi.mock('@di/ui/option-dialog.native', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Button',
      'Calendar',
      'Card',
      'ChevronRight',
      'FormSection',
      'History',
      'InteractionRow',
      'LoadFailedState',
      'LoadingSkeleton',
      'Mail',
      'Phone',
      'ShieldCheck',
      'Stack',
      'StatusPill',
      'Text',
      'ToastNotice',
      'XStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@repo/entities/staff', () => ({
  staffActivitiesQueryOptions: vi.fn(() => ({})),
  staffActivityLabel: vi.fn(() => 'Đã cập nhật nhân viên'),
}));
vi.mock('@repo/entities/access', () => ({ staffAccessQueryOptions: vi.fn(() => ({})) }));
vi.mock('@repo/shared/lib', () => ({
  formatPhone: (value: string) => value,
  personInitials: () => 'NA',
}));
vi.mock('../../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  isDevelopmentPreviewId: () => false,
  mobileListCardFrame: { borderRadius: 16 },
  useMobileIconFrame: () => ({ darkFrame: {} }),
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) =>
      key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
    message: (value: unknown) => String(value),
    errorText: () => 'error',
    formatDate: () => '15/11/2026',
    formatClock: () => '09:30',
  }),
}));
vi.mock('../../../widgets/mobile-empty-card', () => ({ MobileEmptyCard: 'MobileEmptyCard' }));

import { StaffDetailPage } from './staff-detail-page';

type Node = {
  type?: unknown;
  props?: Record<string, unknown> & { children?: unknown };
};

function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  const node = value as Node;
  return [node, ...nodes(node.props?.children)];
}

const staff: Staff = {
  id: 'staff-1',
  accommodationId: 'hotel',
  email: 'an@example.test',
  name: 'Nguyễn An',
  phone: '0900000000',
  active: true,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};
const dependencies = {
  client: {} as HttpClient,
  sessionScope: 'session',
  accommodationId: 'hotel',
};

function render(overrides: Partial<Parameters<typeof StaffDetailPage>[0]> = {}) {
  hooks.index = 0;
  queryState.index = 0;
  return nodes(
    StaffDetailPage({
      dependencies,
      staff,
      onAccess: vi.fn(),
      onActivities: vi.fn(),
      onStatus: vi.fn(),
      ...overrides,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooks.values = [];
  hooks.index = 0;
  queryState.index = 0;
});

it('uses the shared card hierarchy for the staff profile and related information', () => {
  const tree = render();

  expect(tree.filter((node) => node.type === 'Card')).toHaveLength(4);
  expect(tree.find((node) => node.type === 'StatusPill')?.props?.tone).toBe('success');
  expect(tree.find((node) => node.props?.width === 56 && node.props?.height === 56)).toBeDefined();
  expect(tree.find((node) => node.type === 'InteractionRow')?.props?.borderRadius).toBe(16);
  expect(tree.find((node) => node.type === 'ChevronRight')?.props?.size).toBe(18);
});

it('shows the shared empty card when no recent activity exists', () => {
  queryState.activities = [];

  expect(render().some((node) => node.type === 'MobileEmptyCard')).toBe(true);
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
