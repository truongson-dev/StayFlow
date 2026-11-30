import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createProofWorkflow, createScopedOperation } from '@repo/shared/lib';
import {
  connectionTestSchema,
  einvoiceKeys,
  einvoiceProviderPath,
  einvoiceProviderSchema,
} from '@repo/entities/einvoice';

// Source: backend einvoice EinvoiceProviderController, ProviderConfigRequest and ProviderSettings limits.
export const einvoiceProviderOtpSchema = z.string().regex(/^[0-9]{6}$/, 'OTP must contain six digits');
const secret = (max: number) => z.string().trim().max(max);
/** Credentials are all-or-none; leaving all three blank keeps the stored secret. */
export const einvoiceProviderInputSchema = z
  .strictObject({
    endpoint: z.url({ protocol: /^https?$/ }).max(500),
    enabled: z.boolean(),
    taxCode: z.string().trim().min(1).max(20),
    username: z.string().trim().min(1).max(120),
    clientId: secret(200).optional(),
    clientSecret: secret(500).optional(),
    password: secret(200).optional(),
  })
  .transform(({ clientId, clientSecret, password, ...rest }) =>
    clientId || clientSecret || password ? { ...rest, clientId, clientSecret, password } : rest,
  )
  .refine((input) => !('clientId' in input) || (!!input.clientId && !!input.clientSecret && !!input.password), {
    path: ['clientId'],
    message: 'MISA credentials are all or none',
  });
export type EinvoiceProviderInput = z.input<typeof einvoiceProviderInputSchema>;
type ProviderCommand = { kind: 'save'; payload: z.output<typeof einvoiceProviderInputSchema> };

export interface ConfigureEinvoiceProviderDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

const challengeSchema = z.object({ challengeId: z.string().min(1) });

/**
 * MISA connection (`einvoice.provider.manage`): saving and testing each need a one-time code bound to the exact
 * body. One pending command per feature instance; a new request supersedes the previous proof.
 */
export function createConfigureEinvoiceProviderFeature(d: ConfigureEinvoiceProviderDependencies) {
  const path = einvoiceProviderPath(d.accommodationId);
  const workflow = createProofWorkflow({
    getScope: () => (d.getScope() === d.sessionScope ? d.sessionScope : null),
    request: async (command: ProviderCommand, signal) =>
      unwrapApiResult(
        await d.client.request(`${path}/challenge`, challengeSchema, { method: 'POST', json: command.payload, signal }),
      ),
    submit: async (command, { challengeId }, code, signal) => ({
      kind: 'save' as const,
      provider: unwrapApiResult(
        await d.client.request(path, einvoiceProviderSchema, {
          method: 'PUT',
          json: { ...command.payload, challengeId, code },
          signal,
        }),
      ),
    }),
  });
  const test = createScopedOperation({
    getScope: () => (d.getScope() === d.sessionScope ? d.sessionScope : null),
    execute: async (_: void, signal) =>
      unwrapApiResult(
        await d.client.request(`${path}/connection-test`, connectionTestSchema, { method: 'POST', signal }),
      ),
  });
  return {
    reset: () => {
      workflow.reset();
      test.reset();
    },
    hasProof: workflow.hasProof,
    requestSaveMutationOptions: mutationOptions({
      retry: false,
      gcTime: 0,
      mutationFn: async (input: EinvoiceProviderInput) => {
        workflow.reset();
        return workflow.request({ kind: 'save', payload: einvoiceProviderInputSchema.parse(input) });
      },
    }),
    testMutationOptions: mutationOptions({ retry: false, gcTime: 0, mutationFn: () => test.execute() }),
    confirmMutationOptions: mutationOptions({
      retry: false,
      gcTime: 0,
      mutationFn: async (code: string) => {
        einvoiceProviderOtpSchema.parse(code);
        const outcome = await workflow.submit(code);
        if (outcome.kind === 'save') {
          await d.queryClient.invalidateQueries({ queryKey: einvoiceKeys.provider(d.sessionScope, d.accommodationId) });
        }
        return outcome;
      },
    }),
  };
}
export type ConfigureEinvoiceProviderFeature = ReturnType<typeof createConfigureEinvoiceProviderFeature>;
