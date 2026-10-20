import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  adminAccessKeys,
  adminAccessPath,
  adminAccountAccessSchema,
  adminTemplateSchema,
} from '@repo/entities/admin-access';
export const adminTemplateInputSchema = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(2000).nullable(),
  active: z.boolean(),
  permissionCodes: z.array(z.string().min(1)).max(100),
  expectedRevision: z.number().int().nonnegative().nullable(),
});
const changeSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  permissionCodes: z.array(z.string().min(1)).min(1).max(100),
});
export type AdminAccessAction =
  | {
      kind: 'grant' | 'revoke' | 'replace';
      accountId: string;
      expectedRevision: number;
      permissionCodes: string[];
    }
  | {
      kind: 'apply';
      accountId: string;
      expectedRevision: number;
      templateCode: string;
    }
  | { kind: 'template'; input: z.infer<typeof adminTemplateInputSchema> };
export function manageAdminAccessMutationOptions(d: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (action: AdminAccessAction) => {
      const guard = () => {
        if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      };
      guard();
      try {
        if (action.kind === 'template') {
          const { code, ...json } = adminTemplateInputSchema.parse(action.input);
          const result = unwrapApiResult(
            await d.client.request(adminAccessPath + '/templates/' + encodeURIComponent(code), adminTemplateSchema, {
              method: 'PUT',
              json,
            }),
          );
          guard();
          return result;
        } else {
          const path =
            adminAccessPath +
            '/accounts/' +
            encodeURIComponent(action.accountId) +
            (action.kind === 'apply'
              ? '/template'
              : action.kind === 'replace'
                ? '/permissions'
                : '/permissions/' + action.kind);
          const json =
            action.kind === 'apply'
              ? {
                  expectedRevision: z.number().int().nonnegative().parse(action.expectedRevision),
                  templateCode: z.string().min(1).parse(action.templateCode),
                }
              : (action.kind === 'replace'
                  ? changeSchema.extend({
                      permissionCodes: z.array(z.string().min(1)).max(100),
                    })
                  : changeSchema
                ).parse(action);
          const result = unwrapApiResult(
            await d.client.request(path, adminAccountAccessSchema, {
              method: action.kind === 'replace' ? 'PUT' : 'POST',
              json,
            }),
          );
          guard();
          return result;
        }
      } finally {
        if (d.getScope() === d.sessionScope)
          await d.queryClient.invalidateQueries({
            queryKey: adminAccessKeys.all(d.sessionScope),
          });
      }
    },
  });
}
