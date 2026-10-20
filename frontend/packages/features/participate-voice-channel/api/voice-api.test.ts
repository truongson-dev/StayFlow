import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { VOICE_LEAVE_REASONS, createVoiceParticipationActions } from './voice-api';

const endReasonSource = fileURLToPath(
  new URL(
    '../../../../../backend/src/main/kotlin/com/diid/stayflow/communication/domain/model/VoiceEndReason.kt',
    import.meta.url,
  ),
);

describe('voice leave reason', () => {
  it('lists exactly the reasons the backend accepts from a client besides a normal leave', () => {
    const accepted = [...readFileSync(endReasonSource, 'utf8').matchAll(/^\s*([A-Z_]+)\(true\),$/gm)]
      .map((match) => match[1]!)
      .filter((reason) => reason !== 'LEFT');
    expect([...VOICE_LEAVE_REASONS].sort()).toEqual(accepted.sort());
  });

  it('sends the reason in the query, never a body, and nothing for a normal leave', async () => {
    const session = {
      id: 's',
      channelId: 'ch',
      staffId: 'staff',
      joinedAt: '2026-01-01T00:00:00Z',
      leftAt: '2026-01-01T00:00:05Z',
      lastSeenAt: '2026-01-01T00:00:00Z',
    };
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(session));
    const actions = createVoiceParticipationActions(
      createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      'a',
      'ch',
    );
    await actions.leave('s');
    await actions.leave('s', undefined, 'CONNECT_FAILED');
    const [normal, reported] = fetcher.mock.calls;
    expect(String(normal![0])).toMatch(/\/sessions\/s\/leave$/);
    expect(String(reported![0])).toMatch(/\/sessions\/s\/leave\?reason=CONNECT_FAILED$/);
    expect(reported![1]?.body ?? null).toBeNull();
  });
});
