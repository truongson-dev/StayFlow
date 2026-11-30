import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { createChannelSchema, type CreateChannelInput } from './channel-input';

/** Channel editor fields that can be refused, in visual order; the display order is a bounded stepper. */
export const channelFieldOrder = ['name', 'description'] as const;
export type ChannelField = (typeof channelFieldOrder)[number];

export const channelFieldCopy: FieldErrorCopy<ChannelField> = {
  name: (issue) => (issue.code === 'too_big' ? { key: 'Tên kênh tối đa 200 ký tự.' } : { key: 'Nhập tên kênh.' }),
  description: { key: 'Mô tả tối đa 2000 ký tự.' },
};

/** Problems of the channel as it is sent (name trimmed, empty description as null). */
export function channelFieldErrors(payload: CreateChannelInput): FieldErrors<ChannelField> {
  return zodFieldErrors(createChannelSchema.safeParse(payload).error, channelFieldOrder, channelFieldCopy);
}
