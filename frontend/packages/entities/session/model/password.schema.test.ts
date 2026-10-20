import { describe, expect, it } from 'vitest';
import { newPasswordSchema } from './password.schema';

describe('new account password policy', () => {
  it.each(['phòng1', 'abc123', 'ABC123', 'a12345', 'abc12!', 'a'.repeat(127) + '1'])(
    'accepts six or more characters with letters and digits: %s',
    (value) => {
      expect(newPasswordSchema.safeParse(value).success).toBe(true);
    },
  );
  it.each(['', 'ab123', 'abcdef', '123456', '      ', 'abc!!!', '123!!!', 'a'.repeat(128) + '1'])(
    'rejects invalid composition or length: %s',
    (value) => {
      expect(newPasswordSchema.safeParse(value).success).toBe(false);
    },
  );
});
