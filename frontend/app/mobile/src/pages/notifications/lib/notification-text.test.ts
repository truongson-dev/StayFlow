import { expect, it } from 'vitest';
import { createI18n, translate, type Locale, type Message } from '@repo/shared/i18n';
import { notificationText } from './notification-text';

// The entries of the mobile catalogs; their coverage and slot parity are checked by the catalog test.
const i18n = createI18n({
  mobile: {
    en: { 'Có công việc mới': 'Task available', 'P.{0} · {1}': 'Room {0} · {1}' },
    ko: { 'Có công việc mới': '새 업무', 'P.{0} · {1}': '{0}호 · {1}' },
  },
});
const text = (params: Record<string, string> | null, locale: Locale) =>
  notificationText(
    { kind: 'TASK_AVAILABLE', params, title: 'Task available', body: 'Dọn phòng sau khi khách trả phòng.' },
    (message: Message) => translate(i18n, 'mobile', message.key, message.values ?? [], locale),
  );

it('tells apart the same task of two rooms by the room number, in every language', () => {
  const content = { content: 'Dọn phòng sau khi khách trả phòng.' };
  expect(text({ ...content, roomCode: '107' }, 'vi')).toEqual({
    title: 'Có công việc mới',
    body: 'P.107 · Dọn phòng sau khi khách trả phòng.',
  });
  expect(text({ ...content, roomCode: '208' }, 'vi').body).toBe('P.208 · Dọn phòng sau khi khách trả phòng.');
  expect(text({ ...content, roomCode: '107' }, 'en').body).toBe('Room 107 · Dọn phòng sau khi khách trả phòng.');
  expect(text({ ...content, roomCode: '107' }, 'ko').body).toBe('107호 · Dọn phòng sau khi khách trả phòng.');
});

it('keeps notifications written before the room number readable', () => {
  expect(text({ content: 'Dọn phòng sau khi khách trả phòng.' }, 'vi').body).toBe('Dọn phòng sau khi khách trả phòng.');
  expect(text(null, 'en')).toEqual({ title: 'Task available', body: 'Dọn phòng sau khi khách trả phòng.' });
});
