import { describe, expect, it } from 'vitest';
import { activeMention, matchingMentions, retainedMentions, splitMentionText } from './message-composer-mentions';
const people = [
  { id: 'mai', label: 'Lê Ngọc Mai' },
  { id: 'an', label: 'Đặng An' },
];
describe('inline chat mentions', () => {
  it('finds the trigger at the cursor without treating email addresses as mentions', () => {
    expect(activeMention('Hỏi @Mai sau đó', 8)).toEqual({ start: 4, end: 8, query: 'Mai' });
    expect(activeMention('mail@example.test', 17)).toBeNull();
    expect(activeMention('@Mai\nHello', 10)).toBeNull();
  });
  it('searches Vietnamese names without accents', () => {
    expect(matchingMentions(people, 'le ngoc')).toEqual([people[0]]);
    expect(matchingMentions(people, 'dang')).toEqual([people[1]]);
  });
  it('keeps mention replacement inside a shortened draft when a previous caret is stale', () => {
    const value = '@le ngoc';
    const trigger = activeMention(value, '@Nguyễn Hương '.length)!;
    expect(trigger).toEqual({ start: 0, end: value.length, query: 'le ngoc' });
    expect(value.slice(0, trigger.start) + '@Lê Ngọc Mai ' + value.slice(trigger.end)).toBe('@Lê Ngọc Mai ');
    expect(activeMention(value, -1)).toBeNull();
  });
  it('drops a deleted or partially edited mention and never invents a recipient from typed text', () => {
    expect(retainedMentions('@Lê Ngọc Mai, xin chào', ['mai'], people)).toEqual(['mai']);
    expect(retainedMentions('@Lê Ngọc Mai123', ['mai'], people)).toEqual([]);
    expect(retainedMentions('Hello', ['mai'], people)).toEqual([]);
    expect(retainedMentions('@Lê Ngọc Mai', [], people)).toEqual([]);
  });
  it('highlights complete selected names while preserving all text and excluding emails or partial matches', () => {
    const body = '@Đặng An, hỏi @Lê Ngọc Mai. mail@Đặng An và @Đặng An123\n@Đặng An';
    const parts = splitMentionText(body, ['Đặng An', 'Lê Ngọc Mai']);
    expect(parts.map((part) => part.text).join('')).toBe(body);
    expect(parts.filter((part) => part.mention).map((part) => part.text)).toEqual([
      '@Đặng An',
      '@Lê Ngọc Mai',
      '@Đặng An',
    ]);
    expect(splitMentionText(body, [])).toEqual([{ text: body, mention: false }]);
  });
  it('prefers the full disambiguated name and treats name punctuation literally', () => {
    expect(splitMentionText('@An (an+1@example.test)!', ['An', 'An (an+1@example.test)'])).toEqual([
      { text: '@An (an+1@example.test)', mention: true },
      { text: '!', mention: false },
    ]);
  });
});
