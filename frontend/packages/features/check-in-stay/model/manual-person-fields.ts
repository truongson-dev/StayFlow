import {
  currentStayPurposes,
  documentTypeLabels,
  stayPurposeLabels,
  documentTypesFor,
} from '@repo/entities/checkin-group';
import { ageOn, birthDateBounds, documentRequiredAt, withNationality, type ManualPerson } from '../manual-person';
import { manualEntryField, type ManualEntry } from './manual-people-errors';
import type { PersonField } from './person-field-errors';

/** Headless controls for one occupant; platform UI chooses layout and translates the option labels. */
export function manualPersonFields(entry: ManualEntry, today: string, onChange: (person: ManualPerson) => void) {
  const { key, person } = entry;
  const control = <Field extends PersonField>(field: Field) => ({
    name: manualEntryField(key, field),
    value: person[field],
    onChange: (value: ManualPerson[Field]) => onChange({ ...person, [field]: value }),
  });
  return {
    fullName: control('fullName'),
    dateOfBirth: { ...control('dateOfBirth'), ...birthDateBounds(today) },
    gender: {
      ...control('gender'),
      options: [
        { value: '' as const, label: 'Chọn giới tính' },
        { value: 'male' as const, label: 'Nam' },
        { value: 'female' as const, label: 'Nữ' },
        { value: 'other' as const, label: 'Khác' },
      ],
    },
    nationality: { ...control('nationality'), onChange: (value: string) => onChange(withNationality(person, value)) },
    documentType: {
      ...control('documentType'),
      options: documentTypesFor(person.nationality).map((value) => ({ value, label: documentTypeLabels[value] })),
    },
    documentNumber: { ...control('documentNumber'), required: documentRequiredAt(ageOn(person.dateOfBirth, today)) },
    address: control('address'),
    phone: control('phone'),
    stayPurpose: {
      ...control('stayPurpose'),
      options: [
        { value: '' as const, label: 'Chọn lý do lưu trú' },
        ...currentStayPurposes.map((value) => ({ value, label: stayPurposeLabels[value] })),
      ],
    },
    stayPurposeDetail: person.stayPurpose === 'other' ? control('stayPurposeDetail') : null,
  };
}
