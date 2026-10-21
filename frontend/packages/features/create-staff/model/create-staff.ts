import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { staffKeys } from '@repo/entities/staff';
import { accessKeys } from '@repo/entities/access';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createProofWorkflow } from '@repo/shared/lib';
import {
  createStaffInputSchema,
  createdStaffSchema,
  staffVerificationCodeSchema,
  type CreateStaffInput,
} from './create-staff.schema';

export interface CreateStaffDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getSessionScope: () => string | null;
}
/** Password/proof remain transient closure state; call reset on draft edits and dispose. */
export function createCreateStaffFeature(deps: CreateStaffDependencies) {
  const path = `/api/staff/accommodations/${encodeURIComponent(deps.accommodationId)}/staff`;
  const check = () => {
    if (deps.getSessionScope() !== deps.sessionScope) throw new Error('Session changed');
  };
  const invalidate = () =>
    Promise.all([
      deps.queryClient.invalidateQueries({ queryKey: staffKeys.lists(deps.sessionScope, deps.accommodationId) }),
      deps.queryClient.invalidateQueries({ queryKey: accessKeys.history(deps.sessionScope, deps.accommodationId) }),
    ]);
  const proof = createProofWorkflow({
    getScope: () => (deps.getSessionScope() === deps.sessionScope ? deps.sessionScope : null),
    request: async (input: CreateStaffInput, signal) =>
      unwrapApiResult(
        await deps.client.request(`${path}/challenge`, z.object({ challengeId: z.string().min(1) }), {
          method: 'POST',
          json: input,
          signal,
        }),
      ),
    submit: async (input, challenge, code, signal) =>
      unwrapApiResult(
        await deps.client.request(path, createdStaffSchema, {
          method: 'POST',
          json: { ...input, challengeId: challenge.challengeId, code },
          signal,
        }),
      ),
  });
  return {
    reset: proof.reset,
    hasProof: proof.hasProof,
    requestChallenge: (raw: CreateStaffInput) => {
      proof.reset();
      check();
      const input = createStaffInputSchema.parse(raw);
      if (input.roleCode !== 'manager') throw new Error('Only manager creation requires verification');
      return proof.request(input);
    },
    createMutationOptions: mutationOptions({
      retry: false,
      gcTime: 0,
      mutationFn: async (raw: CreateStaffInput) => {
        proof.reset();
        check();
        const input = createStaffInputSchema.parse(raw);
        if (input.roleCode === 'manager') throw new Error('Request a manager challenge and confirm it');
        const result = unwrapApiResult(
          await deps.client.request(path, createdStaffSchema, { method: 'POST', json: input }),
        );
        check();
        await invalidate();
        return result;
      },
    }),
    confirmMutationOptions: mutationOptions({
      retry: false,
      gcTime: 0,
      mutationFn: async (code: string) => {
        const result = await proof.submit(staffVerificationCodeSchema.parse(code));
        check();
        await invalidate();
        return result;
      },
    }),
  };
}
