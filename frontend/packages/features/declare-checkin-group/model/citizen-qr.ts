import { type PersonDraft } from '@repo/entities/checkin-group';

export type CitizenQrPerson = Pick<
  PersonDraft,
  'fullName' | 'dateOfBirth' | 'gender' | 'nationality' | 'documentType' | 'documentNumber' | 'address'
>;

// Recognition remains permissive. Validation belongs to the editable declaration.
const compact = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const normalizeName = (value: unknown) => compact(value).toUpperCase();

function dateToken(value: unknown): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(compact(value))) return compact(value);
  const raw = compact(value).replace(/[^0-9]/g, '');
  if (raw.length === 8) return `${raw.slice(4, 8)}-${raw.slice(2, 4)}-${raw.slice(0, 2)}`;
  return '';
}

function person(id: string, name: string, dob = '', gender = '', address = ''): CitizenQrPerson {
  const sex = compact(gender).toLowerCase();
  return {
    documentType: 'cccd',
    documentNumber: id,
    fullName: name,
    dateOfBirth: dateToken(dob) || null,
    gender: ['nam', 'male', 'm'].includes(sex) ? 'male' : ['nu', 'nữ', 'female', 'f'].includes(sex) ? 'female' : null,
    nationality: 'VN',
    address: compact(address),
  };
}

/** Legacy parser -> StayFlow model: blank dates/unknown sex become null; country becomes VN.
 * Legacy firstName, legacyDocumentNumber, relation and sourceMethod are not StayFlow scan fields.
 * ISO civil dates remain intact; CCCD day-first dates are converted before editable review.
 */
export function parseCitizenQr(raw: string): CitizenQrPerson | null {
  const value = compact(raw);
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      const object = parsed as Record<string, unknown>;
      const read = (...keys: string[]) => keys.map((key) => compact(object[key])).find(Boolean) ?? '';
      const id = read('id', 'documentNumber', 'document_number', 'cccd');
      const name = normalizeName(read('fullName', 'full_name', 'name'));
      if (id && name)
        return person(
          id,
          name,
          read('dateOfBirth', 'date_of_birth', 'dob', 'birthDate'),
          read('gender', 'sex'),
          read('address', 'placeOfResidence', 'place_of_residence'),
        );
    }
  } catch {
    // Legacy tries pipe parsing after JSON, regardless of the first character.
  }
  const tokens = value.split('|').map(compact);
  if (tokens.length < 4) return null;
  const [id = '', , nameToken = '', dob = '', gender = ''] = tokens;
  const name = normalizeName(nameToken);
  if (!id || !name) return null;
  const tail = tokens.slice(5);
  const issued = tail.findIndex((token) => Boolean(dateToken(token)));
  const address = (issued === -1 ? tail : tail.slice(0, issued)).filter(Boolean).join(', ');
  return person(id, name, dob, gender, address);
}
