import {
  validatePersonDraft,
  type PersonDraft,
  type PersonRole,
  type PersonDraftIssues,
  type PersonDraftField,
} from '@repo/entities/checkin-group';

/** Wizard stages reuse the full domain validation; the UI only chooses when to reveal each issue. */
export function personStageIssues(
  draft: PersonDraft,
  role: PersonRole,
  today: string,
  stage: 'identity' | 'contact',
): PersonDraftIssues {
  const all = validatePersonDraft(draft, role, today);
  const identity = new Set<PersonDraftField>(['fullName', 'dateOfBirth', 'gender', 'nationality', 'documentNumber']);
  return Object.fromEntries(
    Object.entries(all).filter(([field]) => identity.has(field as PersonDraftField) === (stage === 'identity')),
  );
}
