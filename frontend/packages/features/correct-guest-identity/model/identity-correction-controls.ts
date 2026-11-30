import { documentTypeLabels, documentTypesFor, type PersonDraft } from '@repo/entities/checkin-group';

/** Headless, typed document controls; both apps compose their own overlay with the existing UI fields. */
export function identityCorrectionControls(draft: PersonDraft, change: (draft: PersonDraft) => void) {
  const text = (name: 'fullName' | 'documentNumber' | 'phone' | 'address', label: string, maxLength: number) => ({
    kind: 'text' as const,
    name,
    label,
    maxLength,
    value: draft[name],
    onChange: (value: string) => change({ ...draft, [name]: value }),
  });
  return [
    text('fullName', 'Họ tên', 120),
    {
      kind: 'date' as const,
      name: 'dateOfBirth' as const,
      label: 'Ngày sinh',
      value: draft.dateOfBirth,
      onChange: (value: string) => change({ ...draft, dateOfBirth: value }),
    },
    {
      kind: 'choice' as const,
      name: 'gender' as const,
      label: 'Giới tính',
      value: draft.gender ?? ('' as const),
      options: [
        { value: '' as const, label: 'Chọn giới tính' },
        { value: 'male' as const, label: 'Nam' },
        { value: 'female' as const, label: 'Nữ' },
        { value: 'other' as const, label: 'Khác' },
      ],
      onChange: (value: '' | 'male' | 'female' | 'other') => change({ ...draft, gender: value || null }),
    },
    {
      kind: 'country' as const,
      name: 'nationality' as const,
      label: 'Quốc tịch',
      value: draft.nationality,
      onChange: (value: string) =>
        change({
          ...draft,
          nationality: value,
          documentType: documentTypesFor(value).includes(draft.documentType)
            ? draft.documentType
            : documentTypesFor(value)[0]!,
        }),
    },
    {
      kind: 'choice' as const,
      name: 'documentType' as const,
      label: 'Loại giấy tờ',
      value: draft.documentType,
      options: documentTypesFor(draft.nationality).map((value) => ({ value, label: documentTypeLabels[value] })),
      onChange: (value: PersonDraft['documentType']) => change({ ...draft, documentType: value }),
    },
    text('documentNumber', 'Số giấy tờ', 32),
    text('phone', 'Điện thoại', 20),
    text('address', 'Địa chỉ', 300),
  ];
}
