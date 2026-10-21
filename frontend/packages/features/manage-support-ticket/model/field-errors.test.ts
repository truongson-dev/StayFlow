import { expect, it } from 'vitest';
import { supportTicketFieldErrors } from './field-errors';

it('asks for the content of a new ticket until it has some', () => {
  expect(supportTicketFieldErrors('   ')).toEqual({ content: { key: 'Nhập nội dung cần hỗ trợ.' } });
  expect(supportTicketFieldErrors('Máy in hỏng')).toEqual({});
});
