import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { z } from 'zod';
import {
  TRIAL_REQUEST_CANCEL_NOTE_MAX,
  trialRequestCancelReasonSchema,
  trialRequestKeys,
  trialRequestPath,
  trialRequestSchema,
  type TrialRequestCancelReason,
} from '@repo/entities/trial-request';
/** Cancelling names a reason; OTHER also needs a description. */
export const trialCancelBodySchema = z
  .object({
    status: z.literal('CANCELLED'),
    cancelReason: trialRequestCancelReasonSchema,
    cancelNote: z.string().trim().min(1).max(TRIAL_REQUEST_CANCEL_NOTE_MAX).nullable(),
  })
  .refine((body) => body.cancelReason !== 'OTHER' || body.cancelNote !== null, { path: ['cancelNote'] });
/** Completing carries neither a reason nor a description. */
const statusBodySchema = z.union([z.object({ status: z.literal('COMPLETED') }).strict(), trialCancelBodySchema]);
export type TrialRequestAction =
  | { kind: 'claim'; id: string }
  | { kind: 'status'; id: string; status: 'COMPLETED' }
  | {
      kind: 'status';
      id: string;
      status: 'CANCELLED';
      cancelReason: TrialRequestCancelReason;
      cancelNote: string | null;
    }
  | { kind: 'release'; id: string };

/** Backend owns permissions, first-claim-wins locking and the lifecycle; this only shapes requests. */
export function manageTrialRequestMutationOptions({
  client,
  queryClient,
  sessionScope,
  getScope,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (action: TrialRequestAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      try {
        return unwrapApiResult(
          await (action.kind === 'claim'
            ? client.request(trialRequestPath(action.id) + '/claim', trialRequestSchema, { method: 'POST' })
            : action.kind === 'status'
              ? client.request(trialRequestPath(action.id) + '/status', trialRequestSchema, {
                  method: 'PUT',
                  json: statusBodySchema.parse(
                    action.status === 'COMPLETED'
                      ? { status: action.status }
                      : { status: action.status, cancelReason: action.cancelReason, cancelNote: action.cancelNote },
                  ),
                })
              : client.request(trialRequestPath(action.id) + '/release', trialRequestSchema, { method: 'PUT' })),
        );
      } finally {
        // A lost claim race answers 409; the list must refresh either way so the row leaves the loser's pool.
        if (getScope() === sessionScope) {
          await queryClient.invalidateQueries({ queryKey: trialRequestKeys.all(sessionScope) });
        }
      }
    },
  });
}
