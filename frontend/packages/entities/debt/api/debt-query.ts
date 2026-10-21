import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import { debtPageSchema, debtSummarySchema, type Debt, type DebtFilter } from '../model/debt.schema';

export const debtPath = (accommodationId: string, debtId?: string) =>
  `/api/finance/accommodations/${encodeURIComponent(accommodationId)}/debts${debtId ? `/${encodeURIComponent(debtId)}` : ''}`;

export function createDebtApi(client: HttpClient) {
  return {
    list: (id: string, input: DebtFilter & { page?: number; size?: number }, signal?: AbortSignal) =>
      client.request(debtPath(id), debtPageSchema, { query: { ...input }, signal }),
    summary: (id: string, signal?: AbortSignal) =>
      client.request(`${debtPath(id)}/summary`, debtSummarySchema, { signal }),
  };
}

export interface DebtDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export const debtKeys = {
  scope: (scope: string, id: string) => ['debt', scope, id] as const,
  list: (scope: string, id: string, filter: DebtFilter = {}) => ['debt', scope, id, 'list', { ...filter }] as const,
  summary: (scope: string, id: string) => ['debt', scope, id, 'summary'] as const,
};

export function debtCollectionQueryOptions(d: DebtDependencies, filter: DebtFilter = {}) {
  return queryOptions({
    queryKey: debtKeys.list(d.sessionScope, d.accommodationId, filter),
    queryFn: async ({ signal }) => {
      const debts = new Map<string, Debt>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createDebtApi(d.client).list(d.accommodationId, { ...filter, page, size: 100 }, signal),
        );
        for (const debt of result.items) debts.set(debt.id, debt);
        if (!result.hasNext) return [...debts.values()];
      }
    },
  });
}

export function debtSummaryQueryOptions(d: DebtDependencies) {
  return queryOptions({
    queryKey: debtKeys.summary(d.sessionScope, d.accommodationId),
    queryFn: async ({ signal }) => unwrapApiResult(await createDebtApi(d.client).summary(d.accommodationId, signal)),
  });
}
