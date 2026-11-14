import { describe, expect, it } from 'vitest';
import {
  activeRailAction,
  hidesHeading,
  isCheckoutInspection,
  opensAsPopup,
  returnToArrivalGroup,
  routeSectionKey,
  routeSectionStyle,
  worksWithoutHotelContext,
} from './operations-route';

describe('extension operations routes', () => {
  it('opens create, checkout and detail actions from a task as dialogs', () => {
    expect(opensAsPopup({ name: 'dispatch' }, { name: 'create-task' })).toBe(true);
    expect(opensAsPopup({ name: 'dispatch' }, { name: 'checkout', id: 'b' })).toBe(true);
    expect(opensAsPopup({ name: 'dispatch' }, { name: 'managed-checkout', id: 'r' })).toBe(true);
    expect(opensAsPopup({ name: 'task', id: 't' }, { name: 'task', id: 'u' })).toBe(true);
    expect(opensAsPopup({ name: 'dispatch' }, { name: 'task', id: 't' })).toBe(false);
  });

  it('receives guests over the stay list only, not over one stay', () => {
    expect(opensAsPopup({ name: 'reservation' }, { name: 'booking' })).toBe(true);
    expect(opensAsPopup({ name: 'reservation' }, { name: 'manual-check-in', id: 'b', bookingRoomId: 'r' })).toBe(true);
    expect(opensAsPopup({ name: 'reservation', id: 's' }, { name: 'booking' })).toBe(false);
  });

  it('returns every declared arrival to its group without dismissing the group popup', () => {
    expect(
      returnToArrivalGroup([
        { name: 'reservation' },
        { name: 'booking' },
        { name: 'check-in', id: 'booking', bookingRoomId: 'room' },
      ]),
    ).toEqual([{ name: 'reservation' }, { name: 'booking' }]);
    expect(
      returnToArrivalGroup([{ name: 'booking' }, { name: 'check-in', id: 'booking', bookingRoomId: 'room' }]),
    ).toEqual([{ name: 'booking' }]);
    expect(returnToArrivalGroup([{ name: 'reservation' }, { name: 'booking' }, { name: 'walk-in' }])).toEqual([
      { name: 'reservation' },
      { name: 'booking' },
    ]);
  });

  it('treats a task opened from a checkout progress as its inspection', () => {
    expect(isCheckoutInspection({ name: 'task', id: 't' }, { name: 'managed-checkout', id: 'r' })).toBe(true);
    expect(isCheckoutInspection({ name: 'task', id: 't' }, { name: 'dispatch' })).toBe(false);
    expect(isCheckoutInspection({ name: 'task', id: 't' }, undefined)).toBe(false);
  });

  it('marks the rail action, including editing one’s own profile', () => {
    expect(activeRailAction({ name: 'staff-profile', id: 'me' }, 'me')).toBe('profile');
    expect(activeRailAction({ name: 'staff-profile', id: 'other' }, 'me')).toBeUndefined();
    expect(activeRailAction({ name: 'settings' }, 'me')).toBe('settings');
  });

  it('keeps settings and profile usable before the hotel context is read', () => {
    expect(worksWithoutHotelContext({ name: 'profile' })).toBe(true);
    expect(worksWithoutHotelContext({ name: 'reservation' })).toBe(false);
    expect(hidesHeading({ name: 'profile' })).toBe(true);
    expect(hidesHeading({ name: 'task', id: 't' })).toBe(false);
  });

  it('keys and sizes the screen section by route', () => {
    expect(routeSectionKey({ name: 'walk-in', roomId: 'r' })).toBe('walk-in::r');
    expect(routeSectionKey({ name: 'task', id: 't' })).toBe('task:t:');
    expect(routeSectionStyle({ name: 'support-detail', id: 's' })).toMatchObject({
      flexGrow: 1,
      flexShrink: 1,
      minHeight: 0,
      overflow: 'hidden',
    });
    expect(routeSectionStyle({ name: 'booking' })).toMatchObject({
      flexGrow: undefined,
      flexShrink: undefined,
      minHeight: undefined,
    });
  });
});
