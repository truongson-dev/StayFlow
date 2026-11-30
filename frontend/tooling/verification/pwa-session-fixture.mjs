import assert from 'node:assert/strict';

export const guestSessionPath = '/api/authentication/guest-device-session';
export const guestCookieName = '__Host-stayflow-guest-fixture';
export const guestIdentity = {
  type: 'GUEST',
  id: 'stay',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Khách sạn Demo',
  roomCode: '304',
};

/** HTTP cookie exchange: deliberately never injects browser storage or bypasses HttpOnly. */
export async function installGuestSessionFixture(
  page,
  { identity = guestIdentity, onEstablish = () => {}, state = {} } = {},
) {
  await page.route(`**${guestSessionPath}`, async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    assert.equal(headers['x-stayflow-guest'], '1');
    if (request.method() === 'POST') {
      assert.equal(/^Bearer .+/.test(headers.authorization ?? ''), true, 'QR establishment supplies a bearer');
      state.established = (state.established ?? 0) + 1;
      await onEstablish();
      return route.fulfill({
        json: identity,
        headers: {
          'set-cookie': `${guestCookieName}=synthetic-device; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=34560000`,
        },
      });
    }
    assert.equal(Boolean(headers.authorization), false, 'restoration/logout never sends the QR bearer');
    if (request.method() === 'DELETE') {
      state.deleted = (state.deleted ?? 0) + 1;
      if (state.logoutOffline) return route.abort('failed');
      return route.fulfill({
        status: 204,
        headers: { 'set-cookie': `${guestCookieName}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` },
      });
    }
    assert.equal(request.method(), 'GET');
    state.restored = (state.restored ?? 0) + 1;
    if (state.offline) return route.abort('failed');
    if (state.ended || !headers.cookie?.includes(`${guestCookieName}=synthetic-device`))
      return route.fulfill({
        status: 401,
        json: { code: state.ended ? 'AUTHENTICATION_STAY_ENDED' : 'AUTHENTICATION_REQUIRED' },
      });
    return route.fulfill({ json: identity });
  });
}

export async function assertGuestCookieTransport(request, stayId = 'stay') {
  const headers = await request.allHeaders();
  assert.equal(Boolean(headers.authorization), false, 'service/media uses the cookie, never QR bearer');
  assert.equal(headers['x-stayflow-guest'], '1');
  assert.equal(headers['x-stayflow-guest-stay'], stayId);
  assert.ok(headers.cookie?.includes(`${guestCookieName}=synthetic-device`));
}
