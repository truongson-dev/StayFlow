import { ApiRequestError, apiErrorCode } from '@repo/shared/api';

/**
 * The guest total (VAT included) when completing a guest's cash order delivery needs the housekeeper to say whether
 * the guest paid them; any other failure is `null`.
 */
export function cashAnswerTotal(error: unknown): number | null {
  if (apiErrorCode(error) !== 'INVENTORY_ORDER_CASH_ANSWER_REQUIRED') return null;
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return null;
  const total = error.error.params?.total;
  return typeof total === 'number' && total > 0 ? total : null;
}
