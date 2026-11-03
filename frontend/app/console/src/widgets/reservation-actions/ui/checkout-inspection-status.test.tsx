import * as React from 'react';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ assigned: true, name: 'Lan', canReadStaff: true, error: false }));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: (options: { enabled?: boolean }) =>
    'enabled' in options
      ? { data: state.name ? { name: state.name } : undefined, isError: state.error }
      : {
          data: {
            ownerStaffId: state.assigned ? 'holder' : null,
            status: state.assigned ? 'claimed' : 'broadcasted',
            createdAt: '2026-10-30T00:00:00Z',
          },
        },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(['Clock', 'Check', 'LoadFailedState', 'Text', 'YStack'].map((name) => [name, name])),
);
vi.mock('@di/ui/operations-empty.web', () => ({ OperationsEmptyIllustration: 'Illustration' }));
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string, name?: string) => key.replace('{0}', name ?? ''), intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', () => ({ formatDateTime: () => '30/10/2026' }));
import { CheckoutInspectionStatus } from './checkout-inspection-status';
const deps = {
  client: createHttpClient({ baseUrl: 'http://localhost' }),
  queryClient: new QueryClient(),
  sessionScope: 'session',
  accommodationId: 'hotel',
};
const render = () =>
  JSON.stringify(
    CheckoutInspectionStatus({
      deps,
      taskId: 'inspection',
      timeZone: 'Asia/Ho_Chi_Minh',
      canReadStaff: state.canReadStaff,
    }),
  );
beforeEach(() => {
  Object.assign(state, { assigned: true, name: 'Lan', canReadStaff: true, error: false });
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());
it('names the inspector without assuming their department', () => {
  expect(render()).toContain('Đang kiểm tra phòng · Lan');
  expect(render()).toContain('Lan đã nhận việc');
});
it.each(['permission', 'loading', 'error'])('uses anonymous assigned wording for %s', (reason) => {
  if (reason === 'permission') state.canReadStaff = false;
  if (reason === 'loading') state.name = '';
  if (reason === 'error') state.error = true;
  const result = render();
  expect(result).toContain('Đang kiểm tra phòng');
  expect(result).toContain('Đã có người nhận việc');
  expect(result).not.toContain('Lan');
});
it('waits for either on-duty department', () => {
  state.assigned = false;
  const result = render();
  expect(result).toContain('Đang chờ nhận kiểm phòng');
  expect(result).toContain('Chờ nhân viên nhận việc');
  expect(result).toContain('Buồng phòng hoặc lễ tân trong ca sẽ nhận yêu cầu.');
});
