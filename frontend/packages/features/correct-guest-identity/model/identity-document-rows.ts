import type { Identity } from '@repo/entities/guest';
import { documentTypeLabels } from '@repo/entities/checkin-group';
import { countryName, formatBusinessDate } from '@repo/shared/lib';

/** Values are private render data only. Translate code labels, never the guest's own text. */
export function identityDocumentRows(identity: Identity, locale: string) {
  const person = identity.person;
  if (!person || identity.purged) return [];
  const type = Object.entries(documentTypeLabels).find(([code]) => code === person.documentType)?.[1];
  return [
    { label: 'Họ tên', value: person.fullName },
    { label: 'Ngày sinh', value: person.dateOfBirth ? formatBusinessDate(person.dateOfBirth, locale) : null },
    {
      label: 'Giới tính',
      value:
        identity.gender === 'male'
          ? 'Nam'
          : identity.gender === 'female'
            ? 'Nữ'
            : identity.gender === 'other'
              ? 'Khác'
              : null,
      translate: true,
    },
    { label: 'Quốc tịch', value: countryName(identity.nationality, locale) },
    { label: 'Loại giấy tờ', value: type ?? person.documentType, translate: !!type },
    { label: 'Số giấy tờ', value: person.documentNumber },
    { label: 'Điện thoại', value: person.phone },
    { label: 'Địa chỉ', value: person.address },
  ];
}
