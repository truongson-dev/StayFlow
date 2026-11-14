import { describe, expect, it } from 'vitest';
import { notificationSchema } from '@repo/entities/notification';
import { developmentNotifications } from './notification-preview';

describe('development notification preview', () => {
  it('provides valid read and unread examples', () => {
    const items = developmentNotifications(new Date('2026-11-16T08:00:00Z'));

    expect(items.map((item) => notificationSchema.parse(item))).toHaveLength(5);
    expect(items.filter((item) => !item.readAt)).toHaveLength(3);
  });
});
