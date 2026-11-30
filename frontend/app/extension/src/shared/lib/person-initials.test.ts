import { expect, it } from 'vitest';
import { personInitials } from './person-initials';

it('reads the same initials from the staff name wherever the avatar shows (R5-22)', () => {
  expect(personInitials('Trần Mai Dung', 'receptionist@example.test')).toBe('MD');
  expect(personInitials('  ánh  ')).toBe('Á');
  expect(personInitials(null, 'receptionist@example.test')).toBe('RE');
  expect(personInitials(null, null)).toBe('');
});
