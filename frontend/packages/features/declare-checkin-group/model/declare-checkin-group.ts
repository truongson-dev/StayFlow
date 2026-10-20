import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  checkinGroupPath,
  createdCheckinGroupSchema,
  groupPaymentModeSchema,
  otaSourceSchema,
  roomPreferenceSchema,
  stayPurposeSchema,
  stayPurposeDetailIssue,
  personPayload,
  type PersonDraft,
} from '@repo/entities/checkin-group';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface CreateCheckinGroupInput {
  checkInDate: string;
  checkOutDate: string;
  purpose: z.infer<typeof stayPurposeSchema>;
  purposeDetail?: string;
  roomPreference?: z.infer<typeof roomPreferenceSchema>;
  preferredRoomTypeId?: string;
  otaSource?: z.infer<typeof otaSourceSchema> | null;
  /** Sent only with two or more guests: the backend refuses it for one, and a companion may be removed after choosing. */
  paymentMode?: z.infer<typeof groupPaymentModeSchema>;
  representative: PersonDraft;
  members?: readonly PersonDraft[];
}

const createBodySchema = z
  .object({
    checkInDate: z.iso.date(),
    checkOutDate: z.iso.date(),
    purpose: stayPurposeSchema,
    purposeDetail: z.string().trim().min(1).max(500).optional(),
    roomPreference: roomPreferenceSchema.optional(),
    preferredRoomTypeId: z.string().min(1).optional(),
    otaSource: otaSourceSchema.nullish().transform((value) => value ?? null),
    paymentMode: groupPaymentModeSchema.optional(),
  })
  .refine((body) => stayPurposeDetailIssue(body.purpose, body.purposeDetail) === null, {
    path: ['purposeDetail'],
    message: 'A detailed reason is required for other purpose',
  });

/** Public creation needs no token; the client must not carry one from an earlier group. */
export interface CreateCheckinGroupDependencies {
  client: HttpClient;
  accommodationId: string;
  newRequestKey?: () => string;
}

/** Token-scoped writes; the runtime's client adds `X-Group-Token`, `scope` names that token generation. */
export interface DeclareCheckinGroupDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  scope: string;
  accommodationId: string;
}

/** The response carries the one-time `groupToken`; hand it to the runtime, never to query data. */
export function createCheckinGroupMutationOptions({
  client,
  accommodationId,
  newRequestKey,
}: CreateCheckinGroupDependencies) {
  let previous: { signature: string; key: string } | undefined;
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: CreateCheckinGroupInput) => {
      const { paymentMode, ...trip } = createBodySchema.parse(input);
      const members = (input.members ?? []).map(personPayload);
      const body = {
        ...trip,
        ...(paymentMode && members.length ? { paymentMode } : {}),
        representative: personPayload(input.representative),
        members,
      };
      const signature = JSON.stringify(body);
      if (newRequestKey && (!previous || previous.signature !== signature))
        previous = { signature, key: newRequestKey() };
      return unwrapApiResult(
        await client.request(checkinGroupPath(accommodationId), createdCheckinGroupSchema, {
          method: 'POST',
          json: body,
          ...(previous ? { headers: { 'Idempotency-Key': previous.key } } : {}),
          omitAuthorization: true,
          cache: 'no-store',
        }),
      );
    },
  });
}

/** Recheck persisted wizard dates after options refresh or the hotel's day changes. */
export function isDeclarationStayValid(
  stay: { start: string; end: string } | null,
  today: string,
  maxCheckInDate: string,
): boolean {
  return Boolean(
    stay &&
    z.iso.date().safeParse(stay.start).success &&
    z.iso.date().safeParse(stay.end).success &&
    stay.start >= today &&
    stay.start <= maxCheckInDate &&
    stay.end > stay.start,
  );
}
