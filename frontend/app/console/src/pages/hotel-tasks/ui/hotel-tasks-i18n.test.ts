import { expect, it } from 'vitest';
import { taskStatusLabels } from '@repo/entities/task';
import { translate } from '@repo/shared/i18n';
import { consoleI18n, consoleNamespace } from '../../../shared/i18n';

const taskPageCopy = [
  'Đã kết thúc',
  'Không có công việc đang mở.',
  'Chưa có công việc đã hoàn thành hoặc bị hủy.',
  'Chưa có công việc nào.',
  'Không tìm thấy công việc phù hợp với bộ lọc.',
  'Bỏ lọc ngày',
] as const;

it('translates every task status instead of falling back to Vietnamese', async () => {
  const i18n = consoleI18n.cloneInstance();
  for (const language of ['en', 'ko']) {
    await i18n.changeLanguage(language);
    for (const label of Object.values(taskStatusLabels)) {
      expect(translate(i18n, consoleNamespace, label.key), `${language}: ${label.key}`).not.toBe(label.key);
    }
  }
});

it('translates task tabs and every empty state', async () => {
  const i18n = consoleI18n.cloneInstance();
  for (const language of ['en', 'ko']) {
    await i18n.changeLanguage(language);
    for (const key of taskPageCopy) {
      expect(translate(i18n, consoleNamespace, key), `${language}: ${key}`).not.toBe(key);
    }
  }
});
