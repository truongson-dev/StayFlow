import { describe, expect, it } from 'vitest';
import { personInitials } from './person-name';

describe('personInitials', () => {
  it('takes the last two words and keeps their accents, however the name was stored', () => {
    expect(personInitials('Nguyễn Thị Ánh')).toBe('TÁ');
    expect(personInitials('Nguyễn Thị Ánh'.normalize('NFD'))).toBe('TÁ');
    expect(personInitials('  lan  ')).toBe('L');
    expect(personInitials('')).toBe('');
  });
});
