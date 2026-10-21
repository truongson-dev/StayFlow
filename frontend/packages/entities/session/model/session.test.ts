import { describe, expect, it } from 'vitest';
import {
  authenticatedSessionSchema,
  createdAccountLoginSchema,
  createSessionStore,
  identitySchema,
  sessionKeys,
} from '../index';

const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'test-access',
  refreshToken: null,
  expiresAt: '2026-09-08T23:00:00Z',
  tokenType: 'Bearer',
};

describe('session entity', () => {
  it('accepts guests without refresh credentials and nullable identity metadata', () => {
    expect(authenticatedSessionSchema.parse(tokens).refreshToken).toBeNull();
    expect(
      identitySchema.parse({
        type: 'GUEST',
        id: 'reservation-id',
        accommodationId: null,
        email: null,
        name: null,
        roleCodes: [],
        permissionCodes: [],
        accommodationName: null,
        roomCode: null,
      }).email,
    ).toBeNull();
  });
  it('reads whether a created account joined an email that already signs in, and tolerates servers without it', () => {
    expect(createdAccountLoginSchema.parse({ usesExistingLogin: true }).usesExistingLogin).toBe(true);
    expect(createdAccountLoginSchema.parse({ usesExistingLogin: false }).usesExistingLogin).toBe(false);
    expect(createdAccountLoginSchema.parse({}).usesExistingLogin).toBeUndefined();
    expect(createdAccountLoginSchema.safeParse({ usesExistingLogin: 'yes' }).success).toBe(false);
  });
  it('carries the Staff caller own name from /me and requires the field', () => {
    const staff = {
      type: 'STAFF',
      id: 'staff-1',
      accommodationId: 'hotel-1',
      email: 'accountant@example.test',
      name: 'Nguyễn Thu Hà',
      roleCodes: ['accountant'],
      permissionCodes: ['finance.cash.read'],
      accommodationName: null,
      roomCode: null,
    };
    expect(identitySchema.parse(staff).name).toBe('Nguyễn Thu Hà');
    expect(identitySchema.safeParse({ ...staff, name: undefined }).success).toBe(false);
  });
  it('carries the caller own phone from /me when the server sends it', () => {
    const owner = {
      type: 'OWNER',
      id: 'owner-1',
      accommodationId: null,
      email: 'owner@example.test',
      name: 'Trần Minh',
      roleCodes: [],
      permissionCodes: [],
      accommodationName: null,
      roomCode: null,
    };
    expect(identitySchema.parse({ ...owner, phone: '0909000111' }).phone).toBe('0909000111');
    expect(identitySchema.parse({ ...owner, phone: null }).phone).toBeNull();
    expect(identitySchema.parse(owner).phone).toBeUndefined();
    expect(identitySchema.safeParse({ ...owner, phone: 909000111 }).success).toBe(false);
  });
  it('carries the guest own hotel name and room code from /me and requires both fields', () => {
    const guest = {
      type: 'GUEST',
      id: 'reservation-id',
      accommodationId: 'hotel-1',
      email: null,
      name: null,
      roleCodes: [],
      permissionCodes: [],
      accommodationName: 'Khách sạn Hoa Sen',
      roomCode: '304',
    };
    expect(identitySchema.parse(guest)).toMatchObject({ accommodationName: 'Khách sạn Hoa Sen', roomCode: '304' });
    expect(identitySchema.safeParse({ ...guest, accommodationName: undefined }).success).toBe(false);
    expect(identitySchema.parse({ ...guest, nativePms: false }).nativePms).toBe(false);
    expect(identitySchema.safeParse({ ...guest, nativePms: 'external' }).success).toBe(false);
    expect(identitySchema.safeParse({ ...guest, roomCode: undefined }).success).toBe(false);
  });
  it('rejects incomplete tokens and malformed timestamps', () => {
    expect(authenticatedSessionSchema.safeParse({ ...tokens, accessToken: '' }).success).toBe(false);
    expect(authenticatedSessionSchema.safeParse({ ...tokens, expiresAt: 'tomorrow' }).success).toBe(false);
    expect(authenticatedSessionSchema.safeParse({ ...tokens, serverTime: undefined }).success).toBe(false);
    expect(authenticatedSessionSchema.safeParse({ ...tokens, serverTime: 'tomorrow' }).success).toBe(false);
    expect(authenticatedSessionSchema.safeParse({ ...tokens, status: 'WORK_SHIFT_REQUIRED' }).success).toBe(false);
  });
  it('isolates stores and never stores identity responses as a second server cache', () => {
    const first = createSessionStore();
    const second = createSessionStore();
    first.getState().establish(tokens);
    expect(second.getState().session).toBeNull();
    expect(first.getState().scopeId).toBe(1);
    expect(first.getState()).not.toHaveProperty('identity');
  });
  it('rotates credentials without changing cache scope; clear rejects stale refresh', () => {
    const store = createSessionStore();
    store.getState().establish(tokens);
    const revision = store.getState().revision;
    expect(store.getState().rotate(revision, { ...tokens, accessToken: 'rotated' })).toBe(true);
    expect(store.getState().scopeId).toBe(1);
    expect(store.getState().rotate(revision, tokens)).toBe(false);
    const currentRevision = store.getState().revision;
    store.getState().clear();
    expect(store.getState().rotate(currentRevision, tokens)).toBe(false);
    expect(store.getState().session).toBeNull();
    expect(store.getState().scopeId).toBe(2);
  });
  it('partitions identity keys by non-secret session scope', () => {
    expect(sessionKeys.identity('session:1')).not.toEqual(sessionKeys.identity('session:2'));
  });
});
