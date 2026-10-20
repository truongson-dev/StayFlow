import { z } from 'zod';
import type { Message } from '@repo/shared/i18n';

/** How a group pays. Source: backend `guest/domain/model` `GroupPaymentMode`, the same three as billing's `PaymentMode`. */
export const groupPaymentModeSchema = z.enum(['SHARED_ALL', 'SEPARATE', 'SHARED_STAY']);
export type GroupPaymentMode = z.infer<typeof groupPaymentModeSchema>;

/** The one name of each way of paying, with who pays what in plain words. */
export const groupPaymentModeCopy: Readonly<Record<GroupPaymentMode, { name: Message; description: Message }>> = {
  SHARED_ALL: {
    name: { key: 'Trả chung - toàn phần' },
    description: { key: 'Một người trả toàn bộ tiền phòng và dịch vụ của cả đoàn.' },
  },
  SEPARATE: {
    name: { key: 'Trả riêng' },
    description: { key: 'Mỗi phòng tự trả tiền phòng và dịch vụ của phòng mình.' },
  },
  SHARED_STAY: {
    name: { key: 'Trả chung - lưu trú' },
    description: { key: 'Đoàn trả tiền phòng. Mỗi phòng tự trả dịch vụ phát sinh.' },
  },
};

/** The ways of paying in the order they are offered, in the caller's language. */
export const groupPaymentModeOptions = (translate: (message: Message) => string) =>
  groupPaymentModeSchema.options.map((value) => ({
    value,
    title: translate(groupPaymentModeCopy[value].name),
    description: translate(groupPaymentModeCopy[value].description),
  }));
