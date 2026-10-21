import { expect, it } from 'vitest';
import { agencyConversationMessages, agencyConversationSchema, type AgencyConversation } from './agency-conversation';
const time = '2026-10-26T00:00:00Z';
const message = (id: string, body = id) => ({
  id,
  body,
  senderMembershipId: 'member',
  senderName: 'Member',
  clientMessageId: id,
  attachments: [],
  mentionedMembershipIds: [],
  createdAt: time,
  updatedAt: time,
});
const page = (items: ReturnType<typeof message>[]): AgencyConversation => ({
  organizationId: 'org',
  currentMembershipId: 'member',
  items,
  nextBeforeId: null,
  unreadCount: 0,
});
it('merges overlapping pages chronologically and keeps the newer edit', () => {
  const result = agencyConversationMessages([
    page([message('b', 'edited'), message('c')]),
    page([message('a'), message('b', 'old')]),
  ]);
  expect(result.map((item) => [item.id, item.body])).toEqual([
    ['a', 'a'],
    ['b', 'edited'],
    ['c', 'c'],
  ]);
});
it('requires explicit membership scope and safe unread count', () => {
  expect(agencyConversationSchema.safeParse({ ...page([]), currentMembershipId: '' }).success).toBe(false);
  expect(agencyConversationSchema.safeParse({ ...page([]), unreadCount: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(
    false,
  );
});
