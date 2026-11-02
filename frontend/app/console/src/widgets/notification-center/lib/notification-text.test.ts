import { expect, it } from 'vitest';
import { translate, type Message } from '@repo/shared/i18n';
import { consoleI18n, consoleNamespace } from '../../../shared/i18n';
import { adminNotificationText, notificationText } from './notification-text';

it('renders bottleneck items in the active language and keeps old rows readable', async () => {
  const i18n = consoleI18n.cloneInstance();
  await i18n.changeLanguage('en');
  const message = (value: Message) => translate(i18n, consoleNamespace, value.key, value.values);
  const stored = { kind: 'PROCESS_BOTTLENECK' as const, title: 'Điểm nghẽn quy trình', body: 'Dọn phòng: 2 bước chậm' };
  expect(
    notificationText(
      { ...stored, params: { processName: 'Dọn phòng', attentionCount: 2, status: 'ATTENTION' } },
      message,
    ),
  ).toEqual({ title: 'Process bottleneck', body: 'Dọn phòng: 2 slow steps' });
  expect(notificationText({ ...stored, params: null }, message)).toEqual({
    title: 'Process bottleneck',
    body: 'Dọn phòng: 2 bước chậm',
  });
});

it('renders a new Agency ticket for Admin in the active language and keeps old rows readable', async () => {
  const i18n = consoleI18n.cloneInstance();
  await i18n.changeLanguage('en');
  const message = (value: Message) => translate(i18n, consoleNamespace, value.key, value.values);
  const stored = { kind: 'SUPPORT_TICKET_OPENED' as const, title: 'New support ticket from Acme', body: 'Need help' };
  expect(
    adminNotificationText({ ...stored, params: { agencyName: 'Acme', contentPreview: 'Need help' } }, message),
  ).toEqual({ title: 'New support ticket from Acme', body: 'Need help' });
  expect(adminNotificationText({ ...stored, params: null }, message)).toEqual({
    title: stored.title,
    body: stored.body,
  });
});

it('renders an Owner ticket notice in the active language', async () => {
  const i18n = consoleI18n.cloneInstance();
  await i18n.changeLanguage('en');
  const message = (value: Message) => translate(i18n, consoleNamespace, value.key, value.values);
  const stored = {
    kind: 'SUPPORT_TICKET_REPLIED' as const,
    title: 'Support replied on TK26-0007',
    body: 'Send a photo',
  };
  const params = { ticketCode: 'TK26-0007', contentPreview: 'Send a photo' };
  expect(notificationText({ ...stored, params: { ...params, handlerName: 'Agency A' } }, message)).toEqual({
    title: 'Agency A replied on ticket TK26-0007',
    body: 'Send a photo',
  });
  expect(notificationText({ ...stored, params }, message).title).toBe('Admin replied on ticket TK26-0007');
  expect(
    notificationText(
      {
        kind: 'SUPPORT_TICKET_STATUS_CHANGED',
        title: 'x',
        body: 'x',
        params: { ticketCode: 'TK26-0007', status: 'ACCEPTED' },
      },
      message,
    ),
  ).toEqual({ title: 'Ticket TK26-0007 status updated', body: 'In progress' });
});

it('renders forwarded plan requests in Console and keeps stored text when details are missing', async () => {
  const i18n = consoleI18n.cloneInstance();
  await i18n.changeLanguage('en');
  const message = (value: Message) => translate(i18n, consoleNamespace, value.key, value.values);
  const stored = { kind: 'SUBSCRIPTION_REQUEST_FORWARDED' as const, title: 'Stored title', body: 'Stored body' };
  const params = { agencyName: 'Agency One', propertyNames: 'Hotel A · Hotel B', planName: 'Business', months: 3 };
  expect(adminNotificationText({ ...stored, params }, message)).toEqual({
    title: 'Agency One forwarded a StayFlow plan request',
    body: 'Hotel A · Hotel B · Business · 3 months. Awaiting Admin review and activation.',
  });
  for (const invalid of [null, { ...params, agencyName: ' ' }, { ...params, months: 0 }]) {
    expect(adminNotificationText({ ...stored, params: invalid }, message)).toEqual({
      title: stored.title,
      body: stored.body,
    });
  }
});
