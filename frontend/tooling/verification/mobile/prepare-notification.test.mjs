import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  arrangeBareGuestTask,
  arrangeGuestTask,
  bareGuestRequest,
  guestRequest,
  sendFixtureReply,
} from './prepare-notification.mjs';
afterEach(() => vi.unstubAllGlobals());
const api = 'http://127.0.0.1:18781';
const mail = 'http://127.0.0.1:18782';
const arranged = { reservationId: 'stay-1', taskId: 'task-1', channelId: 'chat-1', guestToken: 'guest-token' };
function fixture({ sendStatus = 200, taskStatus = 200 } = {}) {
  const calls = [];
  let delivered = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url.startsWith(mail)) {
        // Each sign-in delivers one new code; older mail must never be read.
        const body = url.endsWith('/api/v1/messages')
          ? {
              messages: ['old', ...Array.from({ length: delivered }, (_, index) => `new-${index}`)].map((ID) => ({
                ID,
                To: [{ Address: 'yen.nguyen@annhien.diid.vn' }],
              })),
            }
          : { Text: 'Mã xác minh: 004217\nMã có hiệu lực trong 10 phút và chỉ sử dụng được một lần.' };
        if (url.endsWith('/message/old')) throw new Error('Stale mail must not be read');
        return new globalThis.Response(JSON.stringify(body));
      }
      const path = new URL(url).pathname;
      calls.push({ path, query: new URL(url).search, ...options });
      let status = 200;
      let body;
      if (path.endsWith('/otp/request')) {
        delivered += 1;
        body = { challengeId: 'fixture-challenge' };
      } else if (path.endsWith('/otp/verify')) body = { status: 'AUTHENTICATED', accessToken: 'fixture-token' };
      else if (path.endsWith('/work-shifts/current')) body = { shift: null };
      else if (path.endsWith('/work-shifts/current/start')) body = { shift: { id: 'shift' } };
      else if (path.endsWith('/work-shifts/current/stop')) body = { id: 'shift', endedAt: new Date().toISOString() };
      else if (path.endsWith('/reservations'))
        body = { reservation: { id: 'stay-1' }, guestCredential: { accessToken: 'guest-token' } };
      else if (path.endsWith('/guest-service-requests'))
        body = { processId: 'service-request', processVersion: 1, caseId: 'case-1' };
      else if (path.endsWith('/tasks')) {
        status = taskStatus;
        body = { id: 'task-1' };
      } else if (path.endsWith('/channels')) body = { items: [{ id: 'chat-1' }] };
      else if (path.endsWith('/messages')) {
        status = sendStatus;
        body = { id: 'fixture-message' };
      } else if (path.endsWith('/sign-out')) status = 204;
      else throw new Error('Unexpected API');
      return new globalThis.Response(status === 204 ? null : JSON.stringify(body), { status });
    }),
  );
  return calls;
}
const signIn = [
  '/api/authentication/otp/request',
  '/api/authentication/otp/verify',
  '/api/staff/accommodations/dev-hotel-b/work-shifts/current',
  '/api/staff/accommodations/dev-hotel-b/work-shifts/current/start',
];
describe('Android guest arrangement', () => {
  it('registers a stay as the desk, then files the towel request and finds its chat as the guest', async () => {
    const calls = fixture();
    expect(await arrangeGuestTask(api, 'vi', mail)).toEqual(arranged);
    expect(calls.map((call) => call.path)).toEqual([
      ...signIn,
      '/api/booking/accommodations/dev-hotel-b/reservations',
      '/api/analytic/accommodations/dev-hotel-b/guest-service-requests',
      '/api/task/accommodations/dev-hotel-b/tasks',
      '/api/communication/accommodations/dev-hotel-b/channels',
      '/api/staff/accommodations/dev-hotel-b/work-shifts/current/stop',
      '/api/authentication/sign-out',
    ]);
    const stay = JSON.parse(calls[4].body);
    expect(stay.roomId).toBe('dev-room-b-104');
    expect(Date.parse(stay.expiresAt)).toBeGreaterThan(Date.now());
    expect(calls[4].headers.Authorization).toBe('Bearer fixture-token');
    expect(JSON.parse(calls[6].body)).toEqual({
      category: 'supplies',
      content: guestRequest,
      caseId: 'case-1',
    });
    expect(calls.slice(5, 8).every((call) => call.headers.Authorization === 'Bearer guest-token')).toBe(true);
    expect(calls[7].query).toBe('?taskId=task-1');
  });
  it('signs the desk in by email OTP and signs out even when the guest request fails', async () => {
    const calls = fixture({ taskStatus: 403 });
    await expect(arrangeGuestTask(api, 'vi', mail)).rejects.toThrow('returned 403');
    const request = JSON.parse(calls[0].body);
    expect(request).toEqual({ type: 'STAFF', email: 'yen.nguyen@annhien.diid.vn', password: expect.any(String) });
    expect(JSON.parse(calls[1].body)).toEqual({ challengeId: 'fixture-challenge', code: '004217' });
    expect(calls[0].headers['Accept-Language']).toBe('vi');
    expect(calls.at(-1).path).toBe('/api/authentication/sign-out');
  });
  it("sends a Vietnamese reply into the request's chat as its guest, without another staff sign-in", async () => {
    const locale = 'vi';
    const calls = fixture();
    expect(await sendFixtureReply(api, locale, mail, arranged)).toBe('fixture-message');
    expect(calls.map((call) => call.path)).toEqual([
      '/api/communication/accommodations/dev-hotel-b/channels/chat-1/messages',
    ]);
    expect(JSON.parse(calls[0].body).body).toBe(`Guest reply ${locale}`);
    expect(calls[0].headers.Authorization).toBe('Bearer guest-token');
  });
  it('fails when the reply is rejected', async () => {
    fixture({ sendStatus: 403 });
    await expect(sendFixtureReply(api, 'vi', mail, arranged)).rejects.toThrow('returned 403');
  });
  it('files a second request as the same guest without any staff sign-in', async () => {
    const calls = fixture();
    expect(await arrangeBareGuestTask(api, 'vi', mail, arranged)).toBe('task-1');
    expect(calls.map((call) => call.path)).toEqual([
      '/api/analytic/accommodations/dev-hotel-b/guest-service-requests',
      '/api/task/accommodations/dev-hotel-b/tasks',
    ]);
    expect(calls.every((call) => call.headers.Authorization === 'Bearer guest-token')).toBe(true);
    expect(JSON.parse(calls[1].body)).toEqual({
      category: 'supplies',
      content: bareGuestRequest,
      caseId: 'case-1',
    });
    expect(bareGuestRequest).not.toBe(guestRequest);
  });
  it('fails when the second request is rejected', async () => {
    fixture({ taskStatus: 403 });
    await expect(arrangeBareGuestTask(api, 'vi', mail, arranged)).rejects.toThrow('returned 403');
  });
  it('rejects a nonfixture origin or mail sink without making a request', async () => {
    const calls = fixture();
    await expect(sendFixtureReply('https://example.test', 'vi', mail, arranged)).rejects.toThrow(
      'Local mobile fixture required',
    );
    await expect(arrangeGuestTask(api, 'vi', 'https://mail.example.test')).rejects.toThrow(
      'Local mobile fixture required',
    );
    await expect(arrangeBareGuestTask('https://example.test', 'vi', mail, arranged)).rejects.toThrow(
      'Local mobile fixture required',
    );
    expect(calls).toHaveLength(0);
  });
});
