import { describe, expect, it, vi } from 'vitest';
import { navigateNotification, scopedNotificationTarget } from './notification-navigation';

const payload = {
  kind: 'CHANNEL_MESSAGE',
  accommodationId: 'hotel',
  channelId: 'channel',
  messageId: 'message',
  notificationId: 'notification',
  staffId: 'staff',
};
const bottleneck = {
  kind: 'PROCESS_BOTTLENECK',
  accommodationId: 'hotel',
  processId: 'process',
  notificationId: 'notification',
  ownerId: 'owner',
};
describe('notification navigation ownership', () => {
  it('rejects unknown targets, other staff and accommodation', () => {
    expect(scopedNotificationTarget(payload, 'other', 'staff')).toBeNull();
    expect(scopedNotificationTarget(payload, 'hotel', 'other')).toBeNull();
    expect(scopedNotificationTarget({ ...payload, kind: 'arbitrary' }, 'hotel', 'staff')).toBeNull();
  });
  it('routes an Owner bottleneck push to its process and rejects another recipient', () => {
    expect(scopedNotificationTarget(bottleneck, 'hotel', 'owner')).toEqual({
      kind: 'process',
      accommodationId: 'hotel',
      notificationId: 'notification',
      recipientId: 'owner',
      processId: 'process',
    });
    expect(scopedNotificationTarget(bottleneck, 'hotel', 'staff')).toBeNull();
    expect(scopedNotificationTarget({ ...bottleneck, staffId: 'owner' }, 'hotel', 'owner')).toBeNull();
    expect(scopedNotificationTarget({ ...bottleneck, requestId: 'task' }, 'hotel', 'owner')).toBeNull();
  });
  it('verifies record ownership before opening the exact channel and message', async () => {
    const target = scopedNotificationTarget(payload, 'hotel', 'staff')!;
    const read = vi.fn().mockResolvedValue(undefined);
    const open = vi.fn().mockResolvedValue(undefined);
    await navigateNotification(target, { current: () => true, markRead: read, open });
    expect(read).toHaveBeenCalledWith('notification');
    expect(open).toHaveBeenCalledWith(target);
    expect(read.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0]!);
  });
  it('blocks a cold payload without ownership record and a denied notification', async () => {
    const open = vi.fn();
    const markRead = vi.fn().mockRejectedValue(new Error('Not found'));
    const target = scopedNotificationTarget(payload, 'hotel', 'staff')!;
    await navigateNotification({ ...target, notificationId: undefined }, { current: () => true, markRead, open });
    expect(markRead).not.toHaveBeenCalled();
    await expect(navigateNotification(target, { current: () => true, markRead, open })).rejects.toThrow('Not found');
    expect(open).not.toHaveBeenCalled();
  });
  it('accepts a sourceless checkout request push for its own recipient and marks it read', async () => {
    const checkout = {
      kind: 'CHECKOUT_REQUESTED',
      accommodationId: 'hotel',
      notificationId: 'notification',
      staffId: 'staff',
    };
    const target = scopedNotificationTarget(checkout, 'hotel', 'staff');
    expect(target).toEqual({
      kind: 'checkout',
      accommodationId: 'hotel',
      notificationId: 'notification',
      recipientId: 'staff',
    });
    expect(scopedNotificationTarget(checkout, 'hotel', 'other')).toBeNull();
    const read = vi.fn().mockResolvedValue(undefined);
    const open = vi.fn().mockResolvedValue(undefined);
    await navigateNotification(target!, { current: () => true, markRead: read, open });
    expect(read).toHaveBeenCalledExactlyOnceWith('notification');
  });
  it('accepts a sourceless payable reminder push for its own recipient: the phone only marks it read', async () => {
    const reminder = { kind: 'DEBT_DUE', accommodationId: 'hotel', notificationId: 'notification', ownerId: 'owner' };
    const target = scopedNotificationTarget(reminder, 'hotel', 'owner');
    expect(target).toEqual({
      kind: 'debt',
      accommodationId: 'hotel',
      notificationId: 'notification',
      recipientId: 'owner',
    });
    expect(scopedNotificationTarget(reminder, 'hotel', 'other')).toBeNull();
    const read = vi.fn().mockResolvedValue(undefined);
    await navigateNotification(target!, { current: () => true, markRead: read, open: vi.fn() });
    expect(read).toHaveBeenCalledExactlyOnceWith('notification');
  });
  it('does not navigate after account switch while marking read', async () => {
    let current = true;
    const open = vi.fn();
    await navigateNotification(scopedNotificationTarget(payload, 'hotel', 'staff')!, {
      current: () => current,
      markRead: async () => {
        current = false;
      },
      open,
    });
    expect(open).not.toHaveBeenCalled();
  });
});
