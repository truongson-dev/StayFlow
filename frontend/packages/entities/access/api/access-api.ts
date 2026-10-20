import { z } from 'zod';
import type { HttpClient } from '@repo/shared/api';
import {
  myAccessSchema,
  permissionSchema,
  roleTemplateSchema,
  staffAccessSchema,
  accessChangePageSchema,
  accessHistoryFilterSchema,
  type AccessHistoryFilter,
} from '../model/access.schema';

const base = '/api/authorization';
const accommodation = (id: string) => `${base}/accommodations/${encodeURIComponent(id)}`;
export function createAccessApi(client: HttpClient) {
  return {
    getMyAccess: (accommodationId: string, signal?: AbortSignal) =>
      client.request(`${accommodation(accommodationId)}/me`, myAccessSchema, { signal }),
    getPermissions: (signal?: AbortSignal) =>
      client.request(`${base}/permissions`, z.array(permissionSchema), { signal }),
    getRoleTemplates: (signal?: AbortSignal) =>
      client.request(`${base}/role-templates`, z.array(roleTemplateSchema), { signal }),
    getStaffAccess: (accommodationId: string, staffId: string, signal?: AbortSignal) =>
      client.request(`${accommodation(accommodationId)}/staff/${encodeURIComponent(staffId)}`, staffAccessSchema, {
        signal,
      }),
    getChanges: (accommodationId: string, filters: AccessHistoryFilter = {}, signal?: AbortSignal) =>
      client.request(`${accommodation(accommodationId)}/changes`, accessChangePageSchema, {
        query: accessHistoryFilterSchema.parse(filters),
        signal,
      }),
  };
}
