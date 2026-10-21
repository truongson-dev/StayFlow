import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { voiceSessionsPath, voiceSessionSchema } from '@repo/entities/voice-session';
import { VOICE_MEDIA_FAILURES } from '@repo/shared/platform';
export const voiceJoinSchema = z.object({
  session: voiceSessionSchema,
  serverUrl: z.url(),
  roomName: z.string(),
  participantIdentity: z.string(),
  accessToken: z.string().min(1),
  tokenExpiresAt: z.iso.datetime(),
  heartbeatIntervalSeconds: z.number().int().safe().positive(),
  leaseSeconds: z.number().int().safe().positive(),
  backgroundPttSupported: z.boolean().optional().default(false),
  backgroundPttExpiresAt: z.iso.datetime().nullish().default(null),
});
/**
 * Why a client gives up on a join, sent with the leave so the backend records it (`VoiceEndReason` there).
 * Absent means a normal leave; the server-only reasons are not accepted.
 */
export const VOICE_LEAVE_REASONS = [...VOICE_MEDIA_FAILURES, 'LEASE_INVALID', 'CLIENT_ERROR'] as const;
export type VoiceLeaveReason = (typeof VOICE_LEAVE_REASONS)[number];
export function createVoiceParticipationActions(client: HttpClient, accommodationId: string, channelId: string) {
  const path = voiceSessionsPath(accommodationId, channelId);
  const command = async (sessionId: string, action: 'heartbeat' | 'leave', signal?: AbortSignal, query = '') =>
    unwrapApiResult(
      await client.request(`${path}/${encodeURIComponent(sessionId)}/${action}${query}`, voiceSessionSchema, {
        method: 'POST',
        signal,
      }),
    );
  const channelPath = path.slice(0, -'/sessions'.length);
  return {
    async registerBackground(input: { deviceId: string; channelUuid: string; token: string }, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(
          `${channelPath}/ptt/devices/${encodeURIComponent(input.deviceId)}`,
          z.object({ channelUuid: z.string(), expiresAt: z.iso.datetime() }),
          {
            method: 'PUT',
            json: { channelUuid: input.channelUuid, token: input.token },
            signal,
          },
        ),
      );
    },
    async acknowledgeBackground(deviceId: string, wakeId: string, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(
          `${channelPath}/ptt/devices/${encodeURIComponent(deviceId)}/ready?wakeId=${encodeURIComponent(wakeId)}`,
          z.unknown(),
          { method: 'POST', signal },
        ),
      );
    },
    async revokeBackground(deviceId: string, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${channelPath}/ptt/devices/${encodeURIComponent(deviceId)}`, z.unknown(), {
          method: 'DELETE',
          signal,
        }),
      );
    },
    async signalTransmission(sessionId: string, transmitting: boolean, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(
          `${path}/${encodeURIComponent(sessionId)}/transmission?transmitting=${transmitting}`,
          z.unknown(),
          { method: 'POST', signal },
        ),
      );
    },
    async join(signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(path, voiceJoinSchema, { method: 'POST', cache: 'no-store', signal }),
      );
    },
    heartbeat: (sessionId: string, signal?: AbortSignal) => command(sessionId, 'heartbeat', signal),
    // A query, not a body: Expo's fetch sends a stray byte with a bodiless POST that has an optional body.
    leave: (sessionId: string, signal?: AbortSignal, reason?: VoiceLeaveReason) =>
      command(sessionId, 'leave', signal, reason ? `?reason=${reason}` : ''),
  };
}
