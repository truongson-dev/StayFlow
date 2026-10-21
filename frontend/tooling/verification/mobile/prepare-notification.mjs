// Arranges the guest side of the Android journey through the real API: a stay with its towel request, then one
// incoming chat reply from that guest. Seeded operational rows are never borrowed; the Android actor stays UI-only.
import { randomUUID } from 'node:crypto';
const sender = 'yen.nguyen@annhien.diid.vn';
// A READY room the dev seed gives no stay; hotel B keeps an external PMS, so the desk registers the stay itself.
const room = 'dev-room-b-104';
// The Maestro flows tap this exact text; no seeded task may share it.
export const guestRequest = 'Cho mình xin thêm hai khăn tắm nhé.';
// The second request of the same stay; the flow that completes it with no photo and no note taps this text.
export const bareGuestRequest = 'Cho mình xin thêm một chai nước suối nhé.';
function fixtureApi(baseUrl, locale, mailUrl) {
  if (baseUrl !== 'http://127.0.0.1:18781' || locale !== 'vi' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(mailUrl ?? ''))
    throw new Error('Local mobile fixture required');
  async function call(method, path, body, token) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': locale,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: globalThis.AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Fixture API ${path} returned ${response.status}`);
    return response.status === 204 ? undefined : response.json();
  }
  const post = (path, body, token) => call('POST', path, body, token);
  const get = (path, token) => call('GET', path, undefined, token);
  async function senderMail() {
    const response = await fetch(`${mailUrl}/api/v1/messages`, { signal: globalThis.AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Mail sink unavailable');
    const { messages } = await response.json();
    return messages.filter((message) => message.To.some((to) => to.Address === sender)).map((message) => message.ID);
  }
  /** Reads only the code that arrived after the request; codes are never logged. */
  async function senderCode(before) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const id = (await senderMail()).find((value) => !before.includes(value));
      if (id) {
        const detail = await fetch(`${mailUrl}/api/v1/message/${encodeURIComponent(id)}`, {
          signal: globalThis.AbortSignal.timeout(15000),
        });
        const code = (await detail.json()).Text?.match(/^Mã xác minh: ([0-9]{6})\r?$/m)?.[1];
        if (code) return code;
      }
      await new Promise((done) => setTimeout(done, 100));
    }
    throw new Error('No six-digit sign-in code delivered to the fixture mail sink');
  }
  /** Staff sign in with password, then the emailed code, then a work shift; the session always ends. */
  async function asSender(work) {
    const before = await senderMail();
    const { challengeId } = await post('/api/authentication/otp/request', {
      type: 'STAFF',
      email: sender,
      password: 'DevStaff-2026!',
    });
    if (!challengeId) throw new Error('Unexpected fixture OTP request contract');
    const session = await post('/api/authentication/otp/verify', { challengeId, code: await senderCode(before) });
    if (!session.accessToken) throw new Error('Fixture sender has no session');
    try {
      const duty = await get('/api/staff/accommodations/dev-hotel-b/work-shifts/current', session.accessToken);
      await post(
        '/api/staff/accommodations/dev-hotel-b/work-shifts/current/start',
        duty.shift ? { resume: true } : { durationHours: 4 },
        session.accessToken,
      );
      return await work(session.accessToken);
    } finally {
      try {
        await post('/api/staff/accommodations/dev-hotel-b/work-shifts/current/stop', undefined, session.accessToken);
      } finally {
        await post('/api/authentication/sign-out', undefined, session.accessToken);
      }
    }
  }
  return { post, get, asSender };
}

/**
 * The desk registers a stay; its guest opens a request case and asks for towels. Returns the task, its chat and the
 * guest's credential, kept in memory only, so the later reply needs no second staff sign-in inside the OTP cooldown.
 */
export async function arrangeGuestTask(baseUrl, locale, mailUrl) {
  const { post, get, asSender } = fixtureApi(baseUrl, locale, mailUrl);
  return asSender(async (staffToken) => {
    const { reservation, guestCredential } = await post(
      '/api/booking/accommodations/dev-hotel-b/reservations',
      { roomId: room, expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
      staffToken,
    );
    if (!reservation?.id || !guestCredential?.accessToken) throw new Error('Guest stay was not registered');
    const guest = guestCredential.accessToken;
    const requestCase = await post('/api/analytic/accommodations/dev-hotel-b/guest-service-requests', undefined, guest);
    const task = await post(
      '/api/task/accommodations/dev-hotel-b/tasks',
      { category: 'supplies', content: guestRequest, caseId: requestCase?.caseId },
      guest,
    );
    if (!task?.id) throw new Error('Guest request was not created');
    const channels = await get(
      `/api/communication/accommodations/dev-hotel-b/channels?taskId=${encodeURIComponent(task.id)}`,
      guest,
    );
    const channelId = channels?.items?.[0]?.id;
    if (!channelId) throw new Error('Guest request has no chat');
    return { reservationId: reservation.id, taskId: task.id, channelId, guestToken: guest };
  });
}

/**
 * A second request (bottled water) from the guest of [arranged]'s stay, filed with that guest's credential alone, so the
 * Android actor can complete one task with evidence (the first) and one without any (this one).
 */
export async function arrangeBareGuestTask(baseUrl, locale, mailUrl, arranged) {
  const { post } = fixtureApi(baseUrl, locale, mailUrl);
  const requestCase = await post(
    '/api/analytic/accommodations/dev-hotel-b/guest-service-requests',
    undefined,
    arranged.guestToken,
  );
  const task = await post(
    '/api/task/accommodations/dev-hotel-b/tasks',
    { category: 'supplies', content: bareGuestRequest, caseId: requestCase?.caseId },
    arranged.guestToken,
  );
  if (!task?.id) throw new Error('Second guest request was not created');
  return task.id;
}

/** One incoming chat event from the guest of [arranged]'s stay, sent with that guest's credential. */
export async function sendFixtureReply(baseUrl, locale, mailUrl, arranged) {
  const { post } = fixtureApi(baseUrl, locale, mailUrl);
  const message = await post(
    `/api/communication/accommodations/dev-hotel-b/channels/${encodeURIComponent(arranged.channelId)}/messages`,
    { clientMessageId: randomUUID(), body: `Guest reply ${locale}` },
    arranged.guestToken,
  );
  if (!message?.id) throw new Error('Fixture reply was not created');
  return message.id;
}
