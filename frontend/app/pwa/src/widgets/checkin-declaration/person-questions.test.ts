import { describe, expect, it } from 'vitest';
import { personQuestions, personQuestionIssues, questionForIssues } from './person-questions';
import { emptyPersonDraft, validatePersonDraft, type PersonDraft } from '@repo/entities/checkin-group';

const today = '2026-10-13';
const adult: PersonDraft = {
  ...emptyPersonDraft(),
  fullName: 'Nguyễn An',
  dateOfBirth: '1990-01-01',
  documentNumber: '001190012345',
  address: '12 Nguyễn Huệ, Hà Nội',
};

describe('small declaration questions reuse the person contract', () => {
  it('lets a valid name advance while later required answers remain unfinished', () => {
    const draft = { ...emptyPersonDraft(), fullName: 'Nguyễn An' };
    expect(personQuestionIssues(draft, 'REPRESENTATIVE', today, 'name')).toEqual({});
    const remaining = validatePersonDraft(draft, 'REPRESENTATIVE', today);
    expect(remaining.dateOfBirth).toBe('required');
    expect(questionForIssues(remaining)).toBe('birth');
  });
  it('keeps mandatory address validation after the separate document question', () => {
    const draft = { ...adult, address: '' };
    expect(personQuestionIssues(draft, 'MEMBER', today, 'document')).toEqual({});
    expect(questionForIssues(validatePersonDraft(draft, 'MEMBER', today))).toBe('address');
  });
  it('honours optional documents for children and required documents from age fourteen', () => {
    const child = { ...adult, dateOfBirth: '2013-10-14', documentNumber: '' };
    expect(personQuestionIssues(child, 'MEMBER', today, 'document')).toEqual({});
    expect(personQuestionIssues({ ...child, dateOfBirth: '2012-10-13' }, 'MEMBER', today, 'document')).toEqual({
      documentNumber: 'required',
    });
  });
  it('only inserts a reason question for the existing other-purpose contract', () => {
    expect(personQuestions(adult)).not.toContain('reason');
    const draft = { ...adult, stayPurpose: 'other' as const, stayPurposeDetail: '' };
    expect(personQuestions(draft)).toContain('reason');
    const issue = personQuestionIssues(draft, 'MEMBER', today, 'reason');
    expect(issue.stayPurposeDetail).toBe('required');
    expect(questionForIssues(issue)).toBe('reason');
  });
  it('accepts untouched optional contact fields and routes an invalid hidden email to contact', () => {
    expect(personQuestionIssues(adult, 'REPRESENTATIVE', today, 'contact')).toEqual({});
    const draft = { ...adult, email: 'invalid' };
    expect(personQuestionIssues(draft, 'REPRESENTATIVE', today, 'address')).toEqual({});
    expect(personQuestionIssues(draft, 'REPRESENTATIVE', today, 'contact', 'email')).toEqual({ email: 'invalid' });
    expect(questionForIssues(validatePersonDraft(draft, 'REPRESENTATIVE', today))).toBe('contact');
  });
  it('preserves contract field limits for an optional member relation', () => {
    const draft = { ...adult, relation: 'a'.repeat(61) };
    expect(personQuestionIssues(draft, 'MEMBER', today, 'contact', 'relation')).toEqual({ relation: 'too-long' });
    expect(questionForIssues(validatePersonDraft(draft, 'MEMBER', today))).toBe('contact');
  });
});
