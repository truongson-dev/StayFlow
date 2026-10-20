import { expect, it } from 'vitest';
import { voiceSessionSchema, voiceParticipantsSchema } from './voice-session';
it('preserves owner identity alongside staff participants and through a voice join response', () => {
  const roster = voiceParticipantsSchema.parse({
    count: 2,
    participants: [
      { staffId: 'staff', name: 'Manager' },
      { staffId: null, ownerId: 'owner', name: 'Owner' },
    ],
  });
  expect(roster.participants[1]).toEqual({ staffId: null, ownerId: 'owner', name: 'Owner' });
  const session = voiceSessionSchema.parse({
    id: 'voice',
    channelId: 'channel',
    staffId: null,
    ownerId: 'owner',
    joinedAt: '2026-10-19T00:00:00Z',
    lastSeenAt: '2026-10-19T00:00:00Z',
    leftAt: null,
  });
  expect(session.ownerId).toBe('owner');
  expect(session.staffId).toBeNull();
});
