import { expect, it, vi } from 'vitest';
vi.mock('react-native', () => ({ AppState: {} }));
import {
  isWorkspaceDutyVerified,
  isOperationalWorkspaceQuery,
  workspaceDutyAdmission,
  workspaceAuthorityAvailable,
  workspaceRequestAllowed,
} from './use-workspace-duty';

const verified = { isSuccess: true, onDuty: true, rejected: false, readStartedAt: 200, requiredReadStartedAt: 200 };
it('does not reuse an active cached shift after resume or a request started before resume', () => {
  expect(isWorkspaceDutyVerified({ ...verified, readStartedAt: 199 })).toBe(false);
  expect(isWorkspaceDutyVerified({ ...verified, readStartedAt: undefined })).toBe(false);
  expect(isWorkspaceDutyVerified(verified)).toBe(true);
});
it('keeps operations closed on missing, ended, failed or server-rejected duty', () => {
  expect(isWorkspaceDutyVerified({ ...verified, onDuty: false })).toBe(false);
  expect(isWorkspaceDutyVerified({ ...verified, isSuccess: false })).toBe(false);
  expect(isWorkspaceDutyVerified({ ...verified, rejected: true })).toBe(false);
});
it('requires another fresh read on each subsequent foreground visit', () => {
  expect(isWorkspaceDutyVerified({ ...verified, requiredReadStartedAt: 300 })).toBe(false);
  expect(isWorkspaceDutyVerified({ ...verified, requiredReadStartedAt: 300, readStartedAt: 301 })).toBe(true);
});

it('cancels business reads while preserving only admission queries and other sessions', async () => {
  const { QueryClient } = await import('@tanstack/react-query');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const aborted: string[] = [];
  const pending = ['task', 'notification', 'conversation'].map((domain) =>
    client
      .fetchQuery({
        queryKey: [domain, 'scope', 'hotel'],
        queryFn: ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted.push(domain);
              reject(new Error('cancelled'));
            });
          }),
      })
      .catch(() => undefined),
  );
  await client.cancelQueries({ predicate: (query) => isOperationalWorkspaceQuery(query.queryKey, 'scope', 'hotel') });
  await Promise.all(pending);
  expect(aborted.sort()).toEqual(['conversation', 'notification', 'task']);
  for (const key of [
    ['session', 'scope'],
    ['access', 'scope', 'hotel', 'me'],
    ['staff', 'scope', 'hotel', 'my-work-shift'],
    ['task', 'another', 'hotel'],
    ['task', 'scope', 'other-hotel'],
  ]) {
    expect(isOperationalWorkspaceQuery(key, 'scope', 'hotel')).toBe(false);
  }
  expect(isOperationalWorkspaceQuery(['access', 'scope', 'hotel', 'staff'], 'scope', 'hotel')).toBe(true);
  client.clear();
});

const established = {
  ready: false,
  established: true,
  endingShift: false,
  authorityAvailable: true,
  rejected: false,
  serverOffDuty: false,
};
it('keeps established screens mounted during pending or failed checks without authorizing writes', () => {
  expect(workspaceDutyAdmission(established)).toEqual({ mounted: true, checking: true });
  expect(workspaceRequestAllowed('GET', false, true)).toBe(true);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
    expect(workspaceRequestAllowed(method, false, true)).toBe(false);
  }
  expect(workspaceDutyAdmission({ ...established, ready: true })).toEqual({ mounted: true, checking: false });
});
it('never admits operational reads before this session established its workspace', () => {
  expect(workspaceDutyAdmission({ ...established, established: false })).toEqual({ mounted: false, checking: false });
  expect(workspaceRequestAllowed('GET', false, false)).toBe(false);
});
it.each([{ rejected: true }, { serverOffDuty: true }, { endingShift: true }, { authorityAvailable: false }])(
  'closes established workspace when its authority ends: %j',
  (closed) => {
    expect(workspaceDutyAdmission({ ...established, ...closed })).toEqual({ mounted: false, checking: false });
  },
);

it('retains held authority on failed background reads but respects explicit denials and missing data', async () => {
  const { ApiRequestError } = await import('@repo/shared/api');
  const data = { id: 'staff' };
  expect(
    workspaceAuthorityAvailable({ data, error: new ApiRequestError({ kind: 'network', message: 'Offline' }) }),
  ).toBe(true);
  expect(
    workspaceAuthorityAvailable({
      data,
      error: new ApiRequestError({ kind: 'http', status: 503, message: 'Unavailable' }),
    }),
  ).toBe(true);
  for (const status of [401, 403, 404]) {
    expect(
      workspaceAuthorityAvailable({ data, error: new ApiRequestError({ kind: 'http', status, message: 'Denied' }) }),
    ).toBe(false);
  }
  expect(workspaceAuthorityAvailable({ data: undefined, error: null })).toBe(false);
});
