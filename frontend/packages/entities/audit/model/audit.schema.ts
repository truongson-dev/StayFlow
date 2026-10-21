import { z } from 'zod';

// Source: audit/adapter/inbound/web/response/AuditResponses.kt.
export const auditEventSchema = z.object({
  id: z.string().min(1),
  actionCode: z.string().min(1),
  actorType: z.enum(['OWNER', 'STAFF', 'GUEST', 'SYSTEM']),
  actorId: z.string().nullable(),
  actorName: z.string().nullable(),
  targetType: z.string(),
  targetId: z.string(),
  occurredAt: z.iso.datetime({ offset: true }),
  recordedAt: z.iso.datetime({ offset: true }),
  changes: z.record(z.string(), z.unknown()),
  details: z.record(z.string(), z.unknown()),
  links: z.array(z.object({ entityType: z.string(), entityId: z.string(), entityLabel: z.string().nullable() })),
  reason: z.string().nullable(),
  correlationId: z.string().nullable(),
});
export const auditPageSchema = z.object({
  items: z.array(auditEventSchema),
  nextBeforeTime: z.iso.datetime({ offset: true }).nullable(),
  nextBeforeId: z.string().nullable(),
});
export const auditCatalogSchema = z.object({
  actions: z.array(z.string()),
  actors: z.array(
    z.object({
      actorType: z.enum(['OWNER', 'STAFF', 'GUEST', 'SYSTEM']),
      actorId: z.string().nullable(),
      actorName: z.string().nullable(),
    }),
  ),
  rooms: z.array(z.object({ entityId: z.string(), entityLabel: z.string().nullable() })),
  actorsTruncated: z.boolean(),
  roomsTruncated: z.boolean(),
  firstRecordedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type AuditFilters = {
  from: string;
  to: string;
  actions?: readonly string[];
  actorType?: string;
  actorId?: string;
  entityType?: string;
  entityId?: string;
  search?: string;
  searchActions?: readonly string[];
};
