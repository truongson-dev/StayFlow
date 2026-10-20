import { z } from 'zod';
// communication/adapter/inbound/web/response/RuntimeResponses.kt
export const voiceSessionSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  staffId: z.string().nullable(),
  ownerId: z.string().nullable().optional(),
  joinedAt: z.iso.datetime(),
  leftAt: z.iso.datetime().nullable(),
  lastSeenAt: z.iso.datetime(),
});
export type VoiceSession = z.infer<typeof voiceSessionSchema>;
export const voiceParticipantsSchema = z
  .object({
    count: z.number().int().nonnegative(),
    participants: z.array(
      z.object({
        staffId: z.string().min(1).nullable(),
        ownerId: z.string().min(1).nullable().optional(),
        name: z.string().min(1),
      }),
    ),
  })
  .refine((value) => value.count === value.participants.length, 'Participant count must match the roster');
export type VoiceParticipants = z.infer<typeof voiceParticipantsSchema>;
export interface VoiceHistoryInput {
  before?: string;
  limit?: number;
}
