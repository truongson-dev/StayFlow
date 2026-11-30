import {
  validatePersonDraft,
  type PersonDraft,
  type PersonDraftField,
  type PersonDraftIssues,
  type PersonRole,
} from '@repo/entities/checkin-group';
export type PersonQuestion = 'name' | 'birth' | 'profile' | 'document' | 'reason' | 'address' | 'contact';
export type OptionalPersonField = 'phone' | 'email' | 'relation';
export function personQuestions(draft: PersonDraft): PersonQuestion[] {
  return [
    'name',
    'birth',
    'profile',
    'document',
    ...(draft.stayPurpose === 'other' ? ['reason' as const] : []),
    'address',
  ];
}
export function questionFields(
  question: PersonQuestion,
  optional: OptionalPersonField = 'phone',
): readonly PersonDraftField[] {
  switch (question) {
    case 'name':
      return ['fullName'];
    case 'birth':
      return ['dateOfBirth'];
    case 'profile':
      return ['nationality', 'gender'];
    case 'document':
      return ['documentNumber'];
    case 'reason':
      return ['stayPurposeDetail'];
    case 'address':
      return ['address'];
    case 'contact':
      return [optional];
  }
}
export function personQuestionIssues(
  draft: PersonDraft,
  role: PersonRole,
  today: string,
  question: PersonQuestion,
  optional: OptionalPersonField = 'phone',
): PersonDraftIssues {
  const fields = questionFields(question, optional);
  return Object.fromEntries(
    Object.entries(validatePersonDraft(draft, role, today)).filter(([field]) =>
      fields.includes(field as PersonDraftField),
    ),
  );
}
export function questionForIssues(issues: PersonDraftIssues): PersonQuestion {
  if (issues.fullName) return 'name';
  if (issues.dateOfBirth) return 'birth';
  if (issues.nationality || issues.gender) return 'profile';
  if (issues.documentNumber) return 'document';
  if (issues.stayPurposeDetail) return 'reason';
  if (issues.address) return 'address';
  return 'contact';
}
